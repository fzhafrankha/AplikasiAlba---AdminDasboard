// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let pathname = "/catalog";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => pathname,
  useSearchParams: () => new URLSearchParams(""),
  notFound: () => {
    throw new Error("not found");
  },
}));
vi.mock("@/lib/api", async (importActual) => ({ ...(await importActual<typeof import("@/lib/api")>()), logout: vi.fn() }));
vi.mock("@/lib/refresh", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/refresh")>()),
  startSessionRefresh: () => () => undefined,
}));

import DashboardLayout from "@/app/(dashboard)/layout";

import { VisaPage } from "../visa/visa-page";
import { CatalogPage } from "./catalog-page";
import { COUNTRIES } from "./test-fixtures";

// Permission sets copied from the backend role matrix (internal/platform/authn/permissions.go).
const CONTENT = ["catalog.write", "visa.read", "visa.write", "schedules.read"];
const FINANCE = ["payments.read", "payments.write", "refunds.write", "payouts.write", "revenue.read", "bank_accounts.write", "guides.read", "guides.commission", "bookings.read", "users.read", "schedules.read"];
const OPS = ["users.read", "users.write", "guides.read", "guides.verify", "schedules.read", "schedules.write", "bookings.read", "bookings.cancel", "documents.read", "documents.review", "broadcasts.write", "trips.read"];
const SUPPORT = ["support.chat", "users.read", "bookings.read", "payments.read", "documents.read", "documents.review", "guides.read", "schedules.read", "trips.read"];

const fetchMock = vi.fn<typeof fetch>();
function serve(permissions: string[]): void {
  fetchMock.mockImplementation((url) => {
    const path = String(url);
    if (path === "/api/bff/countries") return Promise.resolve(Response.json({ success: true, data: COUNTRIES }));
    if (path.startsWith("/api/bff/")) return Promise.resolve(Response.json({ success: true, data: [], meta: { page: 1, per_page: 20, total: 0 } }));
    return Promise.resolve(
      Response.json({ success: true, data: { user: { id: "u1", name: "Tes", email: "t@trevora.test", role: "admin", admin_roles: [], permissions } } }),
    );
  });
}
function mount(children: React.ReactNode): ReturnType<typeof render> {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <DashboardLayout>{children}</DashboardLayout>
    </QueryClientProvider>,
  );
}
const bffCalls = (): string[] => fetchMock.mock.calls.map(([url]) => String(url)).filter((url) => url.startsWith("/api/bff/"));

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("catalog and visa area gates", () => {
  it.each([
    ["ops", OPS],
    ["finance", FINANCE],
    ["support", SUPPORT],
  ])("%s is forbidden at /catalog and /catalog/anything and never calls the catalog API", async (_role, permissions) => {
    serve(permissions);
    for (const path of ["/catalog", "/catalog/countries/new"]) {
      pathname = path;
      const view = mount(<CatalogPage />);
      expect(await screen.findByText("Tidak punya akses")).toBeTruthy();
      view.unmount();
    }
    expect(bffCalls()).toEqual([]);
  });

  it.each([
    ["finance", FINANCE],
    ["ops", OPS],
    ["support", SUPPORT],
  ])("%s is forbidden at /visa and never calls the visa API", async (_role, permissions) => {
    serve(permissions);
    pathname = "/visa";
    mount(<VisaPage />);
    expect(await screen.findByText("Tidak punya akses")).toBeTruthy();
    expect(bffCalls()).toEqual([]);
  });

  it("content reaches both areas", async () => {
    serve(CONTENT);
    pathname = "/catalog";
    const view = mount(<CatalogPage />);
    expect(await screen.findByRole("table", { name: "Daftar negara" })).toBeTruthy();
    view.unmount();
    pathname = "/visa";
    mount(<VisaPage />);
    expect(await screen.findByRole("table", { name: "Daftar aturan visa" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tambah aturan visa" })).toBeTruthy();
  });

  it("a role with visa.read but without visa.write (synthetic set) sees the list without write actions", async () => {
    serve(["visa.read"]);
    pathname = "/visa";
    mount(<VisaPage />);
    expect(await screen.findByRole("table", { name: "Daftar aturan visa" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tambah aturan visa" })).toBeNull();
  });
});
