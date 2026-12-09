// @vitest-environment jsdom
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Permission } from "@/lib/permissions";

let granted: Permission[] = [];
vi.mock("@/lib/permissions", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/permissions")>()),
  useCan: (...perms: Permission[]) => perms.some((p) => granted.includes(p)),
  useSession: () => ({ status: "ready", user: { id: SELF_ID, name: "x", email: "x", role: "admin", admin_roles: [], permissions: [] }, permissions: new Set(granted), adminRoles: [], error: null, reload: () => undefined }),
}));

let search = new URLSearchParams();
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push: replace }),
  usePathname: () => "/users",
  useSearchParams: () => search,
}));

import { SEARCH_DEBOUNCE_MS } from "./constants";
import { callsTo, fail, json, renderWithClient, routeFetch } from "./test-utils";
import { listBody, OTHER_ADMIN, SELF_ADMIN, SELF_ID, TRAVELLER } from "./test-fixtures";
import { UsersPage } from "./users-page";

function listRoute(items: unknown[] = [TRAVELLER, OTHER_ADMIN, SELF_ADMIN], total = items.length) {
  routeFetch((key) => (key.startsWith("GET /api/bff/admin/users?") ? json(listBody(items, total)) : undefined));
}

beforeEach(() => {
  granted = ["users.read"];
  search = new URLSearchParams();
  replace.mockReset();
  listRoute();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("UsersPage list", () => {
  it("renders users with role, sub-roles, status and a link to the detail page", async () => {
    renderWithClient(<UsersPage />);
    const row = (await screen.findByText("Sari Support")).closest("tr") as HTMLElement;
    expect(within(row).getByText("Support")).toBeTruthy();
    expect(within(row).getByText("Admin")).toBeTruthy();
    expect(within(row).getByRole("link", { name: "Sari Support" }).getAttribute("href")).toBe(`/users/${OTHER_ADMIN.id}`);
    const own = screen.getByText("Super Admin").closest("tr") as HTMLElement;
    expect(within(own).getByText("(Anda)")).toBeTruthy();
  });

  it("reads role/status/search/page from the URL and sends them to the backend", async () => {
    search = new URLSearchParams("role=admin&status=suspended&search=sari&page=3");
    renderWithClient(<UsersPage />);
    await screen.findByText("Sari Support");
    const url = callsTo("GET /api/bff/admin/users")[0] ?? "";
    expect(url).toContain("role=admin");
    expect(url).toContain("status=suspended");
    expect(url).toContain("search=sari");
    expect(url).toContain("page=3");
    expect((screen.getByLabelText("Role") as HTMLSelectElement).value).toBe("admin");
    expect((screen.getByLabelText("Status") as HTMLSelectElement).value).toBe("suspended");
    expect((screen.getByLabelText("Cari nama atau email") as HTMLInputElement).value).toBe("sari");
  });

  it("encodes the search term in the request", async () => {
    search = new URLSearchParams("search=a%26b%20c%3Dd");
    renderWithClient(<UsersPage />);
    await screen.findByText("Sari Support");
    const url = callsTo("GET /api/bff/admin/users")[0] ?? "";
    expect(url).toContain("search=a%26b+c%3Dd");
    expect(url).not.toContain("search=a&b");
  });

  it("debounces typing into the URL with SEARCH_DEBOUNCE_MS and resets the page", async () => {
    search = new URLSearchParams("page=2&role=admin");
    renderWithClient(<UsersPage />);
    await screen.findByText("Sari Support");
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const input = screen.getByLabelText("Cari nama atau email");
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).type(input, "sa&ri");
    expect(replace).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS);
    });
    expect(replace).toHaveBeenCalledTimes(1);
    const target = String(replace.mock.calls[0]?.[0]);
    expect(target.startsWith("/users?")).toBe(true);
    const params = new URLSearchParams(target.split("?")[1]);
    expect(params.get("search")).toBe("sa&ri");
    expect(params.get("role")).toBe("admin");
    expect(params.has("page")).toBe(false);
  });

  it("re-syncs the search box when the URL changes elsewhere, without pushing the stale term back", async () => {
    search = new URLSearchParams("search=x");
    const { rerenderPage } = renderWithClient(<UsersPage />);
    await screen.findByText("Sari Support");
    expect((screen.getByLabelText("Cari nama atau email") as HTMLInputElement).value).toBe("x");
    vi.useFakeTimers({ shouldAdvanceTime: true });
    search = new URLSearchParams(); // e.g. the sidebar link or browser back cleared the filter
    rerenderPage(<UsersPage />);
    expect((screen.getByLabelText("Cari nama atau email") as HTMLInputElement).value).toBe("");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS * 2);
    });
    expect(replace).not.toHaveBeenCalled();
  });

  it("keeps keystrokes typed before the URL echo of its own push arrives; still follows external changes", async () => {
    const { rerenderPage } = renderWithClient(<UsersPage />);
    await screen.findByText("Sari Support");
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const input = screen.getByLabelText("Cari nama atau email") as HTMLInputElement;
    await user.type(input, "abc");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS);
    });
    expect(String(replace.mock.calls[0]?.[0])).toContain("search=abc");
    await user.type(input, "d"); // typed before the router delivers the new params
    search = new URLSearchParams("search=abc"); // the echo of our own push
    rerenderPage(<UsersPage />);
    expect(input.value).toBe("abcd");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS);
    });
    expect(replace).toHaveBeenCalledTimes(2);
    expect(String(replace.mock.calls[1]?.[0])).toContain("search=abcd");
    search = new URLSearchParams("search=abcd");
    rerenderPage(<UsersPage />);
    expect(input.value).toBe("abcd");
    // A value nobody here pushed (sidebar link, back/forward) still overwrites the box.
    search = new URLSearchParams("search=zzz");
    rerenderPage(<UsersPage />);
    expect(input.value).toBe("zzz");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS * 2);
    });
    expect(replace).toHaveBeenCalledTimes(2);
  });

  it("changing the role filter updates the URL and drops the page", async () => {
    search = new URLSearchParams("page=2");
    renderWithClient(<UsersPage />);
    await screen.findByText("Sari Support");
    await userEvent.selectOptions(screen.getByLabelText("Role"), "tour_guide");
    const params = new URLSearchParams(String(replace.mock.calls[0]?.[0]).split("?")[1]);
    expect(params.get("role")).toBe("tour_guide");
    expect(params.has("page")).toBe(false);
  });

  it("paginates through the URL", async () => {
    listRoute([TRAVELLER], 45);
    renderWithClient(<UsersPage />);
    await screen.findByText("Tia Traveller");
    await userEvent.click(screen.getByRole("button", { name: "Berikutnya" }));
    expect(new URLSearchParams(String(replace.mock.calls[0]?.[0]).split("?")[1]).get("page")).toBe("2");
  });

  it("hides 'Tambah admin' and 'Tambah pengguna' for read-only admins", async () => {
    renderWithClient(<UsersPage />);
    await screen.findByText("Sari Support");
    expect(screen.queryByRole("button", { name: "Tambah admin" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Tambah pengguna" })).toBeNull();
  });

  it("ops (users.write, no admins.manage) sees 'Tambah pengguna' but never 'Tambah admin'", async () => {
    granted = ["users.read", "users.write"];
    renderWithClient(<UsersPage />);
    await screen.findByText("Sari Support");
    expect(screen.getByRole("button", { name: "Tambah pengguna" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tambah admin" })).toBeNull();
  });

  it("super admin sees 'Tambah admin'", async () => {
    granted = ["users.read", "users.write", "admins.manage"];
    renderWithClient(<UsersPage />);
    await screen.findByText("Sari Support");
    expect(screen.getByRole("button", { name: "Tambah admin" })).toBeTruthy();
  });

  it("shows ErrorState once on 429 without a retry loop", async () => {
    routeFetch(() => fail(429, "RATE_LIMITED"));
    renderWithClient(<UsersPage />);
    expect((await screen.findByRole("alert")).textContent).toContain("Terlalu banyak permintaan");
    await new Promise((r) => setTimeout(r, 50));
    expect(callsTo("GET /api/bff/admin/users").length).toBe(1);
  });

  it("shows ErrorState on 503 and recovers with 'Coba lagi' (one new request)", async () => {
    routeFetch(() => fail(503, "BACKEND_UNAVAILABLE"));
    renderWithClient(<UsersPage />);
    expect((await screen.findByRole("alert")).textContent).toContain("Server tidak dapat dihubungi");
    listRoute(); // resets the call log: from here on we count only the retry
    await userEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
    await screen.findByText("Sari Support");
    expect(callsTo("GET /api/bff/admin/users").length).toBe(1);
  });

  it("keeps stale rows plus a banner when a later fetch fails (data before error)", async () => {
    renderWithClient(<UsersPage />);
    await screen.findByText("Sari Support");
    routeFetch(() => fail(503, "BACKEND_UNAVAILABLE"));
    await userEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(screen.getByText("Sari Support")).toBeTruthy();
  });

  it("shows an empty message", async () => {
    listRoute([], 0);
    renderWithClient(<UsersPage />);
    expect(await screen.findByText("Tidak ada pengguna yang cocok.")).toBeTruthy();
  });
});
