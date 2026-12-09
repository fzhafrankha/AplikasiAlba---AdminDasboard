// @vitest-environment jsdom
import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { publicConfig } from "@/config/public";
import type { Permission } from "@/lib/permissions";

let granted: Permission[] = [];
vi.mock("@/lib/permissions", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/permissions")>()),
  useCan: (...perms: Permission[]) => perms.some((p) => granted.includes(p)),
}));

import { OverviewPage } from "./overview-page";
import { activitySchema, overviewSchema } from "./schemas";

// Shape of Overview / activity JSON as the Go handlers in internal/admin/admin.go emit it
// (decimals are strings, maps are objects, revenue is one entry per currency).
const BACKEND_OVERVIEW = {
  users_by_role: { admin: 5, traveller: 12, tour_guide: 3 },
  bookings_by_status: { pending: 4, paid: 7, completed: 2 },
  bookings_today: { pending: 1 },
  pending_guide_verifications: 2,
  payments_awaiting_verification: 1,
  refunds_to_transfer: 0,
  open_support_chats: 3,
  revenue_this_month: [
    { currency: "IDR", total_revenue: "2500000", paid: "2000000", pending: "500000", refunded: "0", total_commission: "250000", guide_payouts: "1750000" },
    { currency: "USD", total_revenue: "310.50", paid: "310.50", pending: "0", refunded: "0", total_commission: "31.05", guide_payouts: "279.45" },
  ],
};
const BACKEND_ACTIVITY = {
  window_hours: 24, new_users: 2, new_bookings: 0, payments_approved: 1, payments_submitted: 1,
  failed_logins: 0, refund_token_reuse: 0, ai_messages: 14, chat_messages: 9,
};

const fetchMock = vi.fn<typeof fetch>();
let overviewResponse: () => Response;
let activityResponse: () => Response;

function ok(data: unknown): () => Response {
  return () => Response.json({ success: true, data });
}
function fail(status: number, code: string): () => Response {
  return () => Response.json({ success: false, error: { code, message: "x", details: null } }, { status });
}

beforeEach(() => {
  granted = [];
  overviewResponse = ok(BACKEND_OVERVIEW);
  activityResponse = ok(BACKEND_ACTIVITY);
  fetchMock.mockReset();
  fetchMock.mockImplementation((url) => {
    const path = String(url);
    if (path === "/api/bff/admin/overview") return Promise.resolve(overviewResponse());
    if (path === "/api/bff/admin/system/activity") return Promise.resolve(activityResponse());
    return Promise.resolve(fail(404, "ROUTE_NOT_FOUND")());
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mount(): ReturnType<typeof render> {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <OverviewPage />
    </QueryClientProvider>,
  );
}

function card(label: string): HTMLElement {
  return screen.getByText(label).parentElement as HTMLElement;
}

describe("schemas", () => {
  it("accept the real backend shape", () => {
    expect(overviewSchema.safeParse(BACKEND_OVERVIEW).success).toBe(true);
    expect(activitySchema.safeParse(BACKEND_ACTIVITY).success).toBe(true);
  });
  it("turn null maps and null revenue into empty ones", () => {
    const parsed = overviewSchema.parse({ ...BACKEND_OVERVIEW, bookings_today: null, revenue_this_month: null });
    expect(parsed.bookings_today).toEqual({});
    expect(parsed.revenue_this_month).toEqual([]);
  });
  it("reject a response with a missing field", () => {
    const rest: Record<string, unknown> = { ...BACKEND_OVERVIEW };
    delete rest.open_support_chats;
    expect(overviewSchema.safeParse(rest).success).toBe(false);
  });
});

describe("<OverviewPage>", () => {
  it("shows one revenue block per currency, never summed", async () => {
    mount();
    const idr = await screen.findByRole("region", { name: "Pendapatan IDR" });
    const usd = screen.getByRole("region", { name: "Pendapatan USD" });
    expect(within(idr).getByText("Rp 2.500.000")).toBeTruthy();
    expect(within(usd).getAllByText("USD 310,50")).toHaveLength(2); // total and paid
    expect(within(idr).queryByText("USD 310,50")).toBeNull();
    expect(screen.queryByText(/2\.810/)).toBeNull();
  });

  it("renders a count of 0 as 0", async () => {
    mount();
    await screen.findByText("Refund perlu ditransfer");
    expect(within(card("Refund perlu ditransfer")).getByText("0")).toBeTruthy();
  });

  it("links the queue cards to the right list pages when the admin may open them", async () => {
    granted = ["payments.read", "refunds.write", "guides.read", "support.chat"];
    mount();
    const link = (name: string): string | null => screen.getByRole("link", { name: new RegExp(name) }).getAttribute("href");
    await screen.findByText("Pembayaran menunggu verifikasi");
    expect(link("Pembayaran menunggu verifikasi")).toBe("/payments?status=submitted");
    expect(link("Refund perlu ditransfer")).toBe("/refunds?status=pending");
    expect(link("Verifikasi pemandu tertunda")).toBe("/guides?verification_status=pending");
    expect(link("Chat dukungan belum dibalas")).toBe("/support?unanswered=true");
  });

  it("renders cards without a link when the admin lacks the permission", async () => {
    granted = ["payments.read"];
    mount();
    await screen.findByText("Pembayaran menunggu verifikasi");
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(card("Refund perlu ditransfer").closest("a")).toBeNull();
    expect(within(card("Chat dukungan belum dibalas")).getByText("3")).toBeTruthy();
  });

  it("shows the 24h activity counts, including zeros", async () => {
    mount();
    await screen.findByText("Aktivitas 24 jam terakhir");
    const row = (label: string): HTMLElement => screen.getByText(label).parentElement as HTMLElement;
    expect(within(row("Pesan AI")).getByText("14")).toBeTruthy();
    expect(within(row("Booking baru")).getByText("0")).toBeTruthy();
  });

  it("shows an ErrorState with retry when the overview fails, and recovers", async () => {
    overviewResponse = fail(503, "BACKEND_UNAVAILABLE");
    const user = userEvent.setup();
    mount();
    const alerts = await screen.findAllByRole("alert");
    expect(alerts.length).toBeGreaterThan(0);
    overviewResponse = ok(BACKEND_OVERVIEW);
    await user.click(screen.getAllByRole("button", { name: "Coba lagi" })[0] as HTMLElement);
    await screen.findByText("Pembayaran menunggu verifikasi");
  });

  it("keeps the overview when only the activity call fails", async () => {
    activityResponse = fail(500, "INTERNAL_ERROR");
    mount();
    await screen.findByText("Pembayaran menunggu verifikasi");
    expect(await screen.findByRole("alert")).toBeTruthy();
  });

  it("shows loading text while fetching", () => {
    fetchMock.mockImplementation(() => new Promise<Response>(() => {}));
    mount();
    expect(screen.getByText("Memuat ringkasan…")).toBeTruthy();
  });

  it("reloads both endpoints with 'Muat ulang'", async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByText("Aktivitas 24 jam terakhir");
    const before = fetchMock.mock.calls.length;
    await user.click(screen.getByRole("button", { name: "Muat ulang" }));
    await waitFor(() => expect(fetchMock.mock.calls.length).toBe(before + 2));
  });

  it("keeps showing the last good data when a later refetch fails", async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByText("Pembayaran menunggu verifikasi");
    overviewResponse = fail(503, "BACKEND_UNAVAILABLE");
    activityResponse = fail(503, "BACKEND_UNAVAILABLE");
    await user.click(screen.getByRole("button", { name: "Muat ulang" }));
    // Banner above, stale data still there, for both the overview and the activity card.
    await waitFor(() => expect(screen.getAllByRole("alert")).toHaveLength(2));
    expect(within(card("Pembayaran menunggu verifikasi")).getByText("1")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Pendapatan IDR" })).toBeTruthy();
    expect(within(screen.getByText("Pesan AI").parentElement as HTMLElement).getByText("14")).toBeTruthy();
    // Recovery clears the banners.
    overviewResponse = ok(BACKEND_OVERVIEW);
    activityResponse = ok(BACKEND_ACTIVITY);
    await user.click(screen.getAllByRole("button", { name: "Coba lagi" })[0] as HTMLElement);
    await user.click(screen.getAllByRole("button", { name: "Coba lagi" })[0] as HTMLElement);
    await waitFor(() => expect(screen.queryAllByRole("alert")).toHaveLength(0));
  });

  it("scopes the 'Muat ulang' busy state to its own queries", async () => {
    mount();
    await screen.findByText("Aktivitas 24 jam terakhir");
    expect((screen.getByRole("button", { name: "Muat ulang" }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("polling", () => {
  const PATHS = ["/api/bff/admin/overview", "/api/bff/admin/system/activity"];
  const polled = (): number => fetchMock.mock.calls.filter(([url]) => PATHS.includes(String(url))).length;

  beforeEach(() => {
    // shouldAdvanceTime keeps Testing Library's waitFor working under fake timers.
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    focusManager.setFocused(undefined);
    vi.useRealTimers();
  });

  it("fires exactly one request pair per publicConfig.pollIntervalMs", async () => {
    mount();
    await screen.findByText("Aktivitas 24 jam terakhir");
    const before = polled();
    await vi.advanceTimersByTimeAsync(publicConfig.pollIntervalMs - 1000);
    expect(polled()).toBe(before);
    await vi.advanceTimersByTimeAsync(1000 + 500);
    expect(polled()).toBe(before + 2);
  });

  it("pauses while the tab is hidden", async () => {
    mount();
    await screen.findByText("Aktivitas 24 jam terakhir");
    const before = polled();
    focusManager.setFocused(false);
    await vi.advanceTimersByTimeAsync(publicConfig.pollIntervalMs * 2 + 500);
    expect(polled()).toBe(before);
  });
});
