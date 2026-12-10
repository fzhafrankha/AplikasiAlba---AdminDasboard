// @vitest-environment jsdom
import { Component, type ReactNode } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const replace = vi.fn();
const notFound = vi.fn<() => never>();
let pathname = "/overview";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  usePathname: () => pathname,
  notFound: () => notFound(),
}));

const logout = vi.fn<() => Promise<void>>();
vi.mock("@/lib/api", async (importActual) => ({ ...(await importActual<typeof import("@/lib/api")>()), logout: () => logout() }));

const stopRefresh = vi.fn();
const startSessionRefresh = vi.fn<() => () => void>();
vi.mock("@/lib/refresh", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/refresh")>()),
  startSessionRefresh: () => startSessionRefresh(),
}));

import DashboardLayout from "./layout";

const fetchMock = vi.fn<typeof fetch>();

const FINANCE = ["payments.read", "payments.write", "refunds.write", "payouts.write", "revenue.read", "bank_accounts.write"];
const CONTENT = ["catalog.write", "visa.read", "visa.write", "schedules.read"];

function session(name: string, roles: string[], permissions: string[]): Response {
  return Response.json({
    success: true,
    data: { user: { id: "u1", name, email: "a@trevora.test", role: "admin", admin_roles: roles, permissions } },
  });
}

// Stands in for Next's not-found boundary: notFound() throws, the boundary shows the 404.
class NotFoundBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }
  render(): ReactNode {
    return this.state.failed ? <p>404</p> : this.props.children;
  }
}

function mount(): ReturnType<typeof render> {
  return render(
    <NotFoundBoundary>
      <DashboardLayout>
        <p>isi halaman</p>
      </DashboardLayout>
    </NotFoundBoundary>,
  );
}

beforeEach(() => {
  pathname = "/overview";
  replace.mockReset();
  notFound.mockReset().mockImplementation(() => {
    throw new Error("NEXT_NOT_FOUND");
  });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  logout.mockReset().mockResolvedValue(undefined);
  stopRefresh.mockReset();
  startSessionRefresh.mockReset().mockReturnValue(stopRefresh);
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("dashboard layout session states", () => {
  it("shows a skeleton (and no page, no redirect) while the session loads", () => {
    fetchMock.mockReturnValue(new Promise(() => undefined));
    mount();
    expect(screen.getByRole("status", { name: "Memuat" })).toBeTruthy();
    expect(screen.queryByText("isi halaman")).toBeNull();
    expect(replace).not.toHaveBeenCalled();
  });

  it("redirects to /login when unauthenticated (401) and renders nothing of the area", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ success: false, error: { code: "UNAUTHENTICATED", message: "x", details: null } }, { status: 401 }),
    );
    mount();
    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/login"));
    expect(screen.queryByText("isi halaman")).toBeNull();
  });

  it("shows ErrorState with retry on a session error, without redirecting, and recovers on retry", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ success: false, error: { code: "BACKEND_UNAVAILABLE", message: "x", details: null } }, { status: 503 }),
    );
    mount();
    const alert = await screen.findByRole("alert");
    expect(alert).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
    expect(screen.queryByText("isi halaman")).toBeNull();

    fetchMock.mockResolvedValueOnce(session("Rina", ["finance"], FINANCE));
    await userEvent.click(within(alert).getByRole("button", { name: "Coba lagi" }));
    expect(await screen.findByText("isi halaman")).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });
});

describe("dashboard layout shell", () => {
  it("shows admin name, sub-roles and only the areas the admin may open, in labelled groups", async () => {
    fetchMock.mockResolvedValue(session("Rina Finance", ["finance"], FINANCE));
    pathname = "/payments";
    mount();
    expect(await screen.findByText("isi halaman")).toBeTruthy();

    expect(screen.getByText("Rina Finance")).toBeTruthy();
    expect(screen.getByText("finance")).toBeTruthy();

    const nav = screen.getByRole("navigation", { name: "Menu utama" });
    expect(within(nav).getByRole("link", { name: "Pembayaran" }).getAttribute("href")).toBe("/payments");
    expect(within(nav).getByRole("link", { name: "Pembayaran" }).getAttribute("aria-current")).toBe("page");
    expect(within(nav).getByRole("link", { name: "Pengembalian Dana" }).getAttribute("aria-current")).toBeNull();
    expect(within(nav).getByText("Keuangan")).toBeTruthy();
    expect(within(nav).queryByRole("link", { name: "Katalog" })).toBeNull();
    expect(within(nav).queryByRole("link", { name: "Visa" })).toBeNull();
    expect(within(nav).queryByRole("link", { name: "Broadcast" })).toBeNull();
  });

  it("the logout button calls logout()", async () => {
    fetchMock.mockResolvedValue(session("Rina", ["finance"], FINANCE));
    mount();
    await screen.findByText("isi halaman");
    await userEvent.click(screen.getByRole("button", { name: "Keluar" }));
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("starts the session refresh once on mount and stops it on unmount", async () => {
    fetchMock.mockResolvedValue(session("Rina", ["finance"], FINANCE));
    const { unmount } = mount();
    await screen.findByText("isi halaman");
    expect(startSessionRefresh).toHaveBeenCalledTimes(1);
    expect(stopRefresh).not.toHaveBeenCalled();
    unmount();
    expect(stopRefresh).toHaveBeenCalledTimes(1);
  });

  it("the narrow-screen menu button toggles the navigation", async () => {
    fetchMock.mockResolvedValue(session("Rina", ["finance"], FINANCE));
    mount();
    await screen.findByText("isi halaman");
    const toggle = screen.getByRole("button", { name: "Menu" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    await userEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    // No router in jsdom: stop the anchor's default navigation.
    document.addEventListener("click", (e) => e.preventDefault(), { once: true });
    await userEvent.click(screen.getByRole("link", { name: "Pembayaran" }));
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
  });
});

describe("dashboard layout permission gate", () => {
  it("renders the area for an admin who holds the permission", async () => {
    fetchMock.mockResolvedValue(session("Rina", ["finance"], FINANCE));
    pathname = "/payments";
    mount();
    expect(await screen.findByText("isi halaman")).toBeTruthy();
    expect(screen.queryByText("Tidak punya akses")).toBeNull();
  });

  it("shows Tidak punya akses (not the area) for a content admin opening /payments directly", async () => {
    fetchMock.mockResolvedValue(session("Cici", ["content"], CONTENT));
    pathname = "/payments";
    mount();
    expect(await screen.findByText("Tidak punya akses")).toBeTruthy();
    expect(screen.queryByText("isi halaman")).toBeNull();
  });

  it("gates sub-routes by the first path segment", async () => {
    fetchMock.mockResolvedValue(session("Cici", ["content"], CONTENT));
    pathname = "/payments/abc";
    mount();
    expect(await screen.findByText("Tidak punya akses")).toBeTruthy();
    expect(screen.queryByText("isi halaman")).toBeNull();
  });

  it("lets an area through when its permission is held, including sub-routes", async () => {
    fetchMock.mockResolvedValue(session("Cici", ["content"], CONTENT));
    pathname = "/catalog/countries/new";
    mount();
    expect(await screen.findByText("isi halaman")).toBeTruthy();
  });

  it("fails closed on a path that is not a registered area: notFound() runs and nothing renders", async () => {
    fetchMock.mockResolvedValue(session("Cici", ["content"], CONTENT));
    pathname = "/tidak-ada";
    mount();
    expect(await screen.findByText("404")).toBeTruthy();
    expect(notFound).toHaveBeenCalled();
    expect(screen.queryByText("isi halaman")).toBeNull();
  });

  it.each(["//payments", "/Payments", "/payments/", "/%70ayments"])("gates the obfuscated path %s like /payments", async (path) => {
    fetchMock.mockResolvedValue(session("Cici", ["content"], CONTENT));
    pathname = path;
    mount();
    expect(await screen.findByText("Tidak punya akses")).toBeTruthy();
    expect(screen.queryByText("isi halaman")).toBeNull();
  });

  it("denies (forbidden, not the area) a path whose first segment cannot be decoded", async () => {
    fetchMock.mockResolvedValue(session("Cici", ["content"], CONTENT));
    pathname = "/%E0%A4%A";
    mount();
    expect(await screen.findByText("Tidak punya akses")).toBeTruthy();
    expect(screen.queryByText("isi halaman")).toBeNull();
  });
});
