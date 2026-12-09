// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { makeQueryClient } from "@/lib/query";
import type { Permission } from "@/lib/permissions";

let granted: Permission[] = [];
vi.mock("@/lib/permissions", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/permissions")>()),
  useCan: (...perms: Permission[]) => perms.some((p) => granted.includes(p)),
}));

let searchParams = new URLSearchParams();
vi.mock("next/navigation", () => ({ useSearchParams: () => searchParams }));

import { BookingDetailPage } from "./booking-detail";
import { BookingsPage } from "./bookings-page";
import { buildCancelBody, percentFor } from "./cancel";
import { parseBookingFilters } from "./filters";
import { bookingSchema } from "./schemas";
import { CANCELLED, CONFIRMED, type Json, PENDING, SETTINGS, USD_BIG } from "./test-fixtures";

type Call = { method: string; path: string; body: unknown };
let calls: Call[] = [];
let listRows: Json[];
let listResponse: (() => Response) | null;
let detail: Json;
let cancelResponse: (() => Response) | null;
let settingsResponse: (() => Response) | null;
const fetchMock = vi.fn<typeof fetch>();

function failure(status: number, code: string, message = "x"): Response {
  return Response.json({ success: false, error: { code, message, details: null } }, { status });
}

beforeEach(() => {
  granted = ["bookings.read", "bookings.cancel"];
  searchParams = new URLSearchParams();
  calls = [];
  listRows = [CONFIRMED, PENDING, CANCELLED];
  listResponse = null;
  detail = CONFIRMED;
  cancelResponse = null;
  settingsResponse = null;
  fetchMock.mockReset();
  fetchMock.mockImplementation((input, init) => {
    const path = String(input);
    const method = init?.method ?? "GET";
    const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : init?.body;
    calls.push({ method, path, body });
    if (method === "GET" && path.startsWith("/api/bff/admin/bookings")) {
      return Promise.resolve(
        listResponse?.() ?? Response.json({ success: true, data: listRows, meta: { page: 1, per_page: 20, total: listRows.length } }),
      );
    }
    if (method === "GET" && path === "/api/bff/admin/settings") {
      return Promise.resolve(settingsResponse?.() ?? Response.json({ success: true, data: SETTINGS }));
    }
    if (method === "GET" && /^\/api\/bff\/bookings\/[^/]+$/.test(path)) {
      return Promise.resolve(Response.json({ success: true, data: detail }));
    }
    if (method === "POST" && /^\/api\/bff\/bookings\/[^/]+\/cancel$/.test(path)) {
      return Promise.resolve(
        cancelResponse?.() ?? Response.json({ success: true, data: { ...detail, status: "cancelled", payment_status: "n/a" } }),
      );
    }
    return Promise.resolve(failure(404, "ROUTE_NOT_FOUND"));
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function wrap(client: QueryClient, ui: React.ReactNode): React.JSX.Element {
  return <QueryClientProvider client={client}>{ui}</QueryClientProvider>;
}
const retryless = (): QueryClient => new QueryClient({ defaultOptions: { queries: { retry: false } } });

function mountList(client: QueryClient = retryless()): void {
  render(wrap(client, <BookingsPage />));
}
function mountDetail(client: QueryClient = retryless()): QueryClient {
  render(wrap(client, <BookingDetailPage id={String(detail.id)} />));
  return client;
}

const listCalls = (): Call[] => calls.filter((c) => c.method === "GET" && c.path.startsWith("/api/bff/admin/bookings"));
const cancelCalls = (): Call[] => calls.filter((c) => c.method === "POST");
const pageText = (): string => document.body.textContent ?? "";
const fact = (label: string): string | undefined => screen.getByText(label, { selector: "dt" }).nextElementSibling?.textContent ?? undefined;

describe("bookingSchema", () => {
  it("accepts the backend shape, keeps decimals as strings and drops everything not displayed", () => {
    const parsed = bookingSchema.parse(CONFIRMED);
    expect(parsed.total_price).toBe("3000000");
    expect(parsed.traveller?.name).toBe("Budi Santoso");
    const dump = JSON.stringify(parsed);
    expect(dump).not.toContain("private bio");
    expect(dump).not.toContain("profile_photo_url");
  });
  it("accepts a booking without schedule or traveller and rejects a missing id", () => {
    expect(bookingSchema.safeParse({ ...CONFIRMED, schedule: undefined, traveller: undefined }).success).toBe(true);
    const { id: _id, ...rest } = CONFIRMED;
    void _id;
    expect(bookingSchema.safeParse(rest).success).toBe(false);
  });
});

describe("buildCancelBody", () => {
  const ok = (reason: string, refundPercent: string, allowOverride = true): unknown =>
    buildCancelBody({ reason, refundPercent, allowOverride });

  it("requires a reason of 3..255 characters after trimming", () => {
    expect(ok("", "")).toMatchObject({ ok: false });
    expect(ok("  ab  ", "")).toMatchObject({ ok: false });
    expect(ok("x".repeat(256), "")).toMatchObject({ ok: false });
    expect(ok("  abc  ", "")).toEqual({ ok: true, body: { reason: "abc" } });
    expect(ok("x".repeat(255), "")).toMatchObject({ ok: true });
  });
  it("omits refund_percent when the field is empty or blank, sends 0 as a real 0", () => {
    expect(ok("alasan", "")).toEqual({ ok: true, body: { reason: "alasan" } });
    expect(ok("alasan", "   ")).toEqual({ ok: true, body: { reason: "alasan" } });
    expect(ok("alasan", "0")).toEqual({ ok: true, body: { reason: "alasan", refund_percent: 0 } });
    expect(ok("alasan", "100")).toEqual({ ok: true, body: { reason: "alasan", refund_percent: 100 } });
  });
  it("rejects anything that is not an integer 0..100", () => {
    for (const bad of ["101", "-1", "1.5", "1e2", "abc", "50%", "0x10", "1000"]) {
      expect(ok("alasan", bad), bad).toMatchObject({ ok: false });
    }
  });
  it("never sends refund_percent when the booking has nothing to refund", () => {
    expect(ok("alasan", "50", false)).toEqual({ ok: true, body: { reason: "alasan" } });
  });
});

describe("percentFor (mirrors settings.RefundPolicy.PercentFor)", () => {
  const tiers = SETTINGS.refund_policy.tiers;
  const now = new Date("2026-12-01T00:00:00Z");
  const startsIn = (hours: number): string => new Date(now.getTime() + hours * 3_600_000).toISOString();
  it("picks the first tier (highest min_hours_before first) the lead time satisfies", () => {
    expect(percentFor(tiers, startsIn(200), now)).toBe(100);
    expect(percentFor(tiers, startsIn(168), now)).toBe(100);
    expect(percentFor(tiers, startsIn(100), now)).toBe(50);
    expect(percentFor(tiers, startsIn(10), now)).toBe(0);
    expect(percentFor(tiers, startsIn(-5), now)).toBe(0);
    expect(percentFor([{ min_hours_before: 24, percent: 80 }], startsIn(1), now)).toBe(0);
  });
});

describe("parseBookingFilters", () => {
  it("reads known values from the URL and drops invalid ones", () => {
    const f = parseBookingFilters(
      new URLSearchParams("status=paid&traveller_id=tttttttt-tttt-4ttt-8ttt-tttttttttttt&date_from=2026-12-01&date_to=nope&tourguide_id=x%20y"),
    );
    expect(f).toEqual({
      status: "paid",
      traveller_id: "tttttttt-tttt-4ttt-8ttt-tttttttttttt",
      tourguide_id: "",
      tour_schedule_id: "",
      date_from: "2026-12-01",
      date_to: "",
    });
    expect(parseBookingFilters(new URLSearchParams("status=hacked")).status).toBe("");
  });
});

describe("<BookingsPage>", () => {
  it("lists bookings with status, schedule, traveller and money, without private fields", async () => {
    mountList();
    const table = await screen.findByRole("table", { name: "Daftar pemesanan" });
    expect(within(table).getAllByText("Budi Santoso").length).toBeGreaterThan(0);
    expect(within(table).getAllByText("Tokyo Day Tour").length).toBeGreaterThan(0);
    expect(within(table).getByText("Dikonfirmasi")).toBeTruthy();
    expect(within(table).getByText("Menunggu pembayaran")).toBeTruthy();
    expect(within(table).getAllByText("Rp 3.000.000").length).toBe(3);
    expect(pageText()).not.toMatch(/passport|paspor|phone|telepon/i);
    const link = within(table).getByRole("link", { name: `Detail booking ${String(CONFIRMED.id)}` });
    expect(link.getAttribute("href")).toBe(`/bookings/${String(CONFIRMED.id)}`);
    expect(listCalls()).toHaveLength(1);
  });

  it("sends the initial filters from the URL to the backend", async () => {
    searchParams = new URLSearchParams("status=paid&traveller_id=t1&tourguide_id=g1&tour_schedule_id=s1&date_from=2026-12-01&date_to=2026-12-31");
    mountList();
    await screen.findByRole("table");
    const url = new URL(listCalls()[0]?.path ?? "", "http://x");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      status: "paid",
      traveller_id: "t1",
      tourguide_id: "g1",
      tour_schedule_id: "s1",
      date_from: "2026-12-01",
      date_to: "2026-12-31",
      page: "1",
      per_page: "20",
    });
    expect((screen.getByLabelText("Status") as HTMLSelectElement).value).toBe("paid");
  });

  it("applies the form filters and resets to page 1", async () => {
    const user = userEvent.setup();
    mountList();
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Status"), "cancelled");
    await user.type(screen.getByLabelText("ID traveller"), "  abc  ");
    await user.click(screen.getByRole("button", { name: "Terapkan" }));
    await waitFor(() => expect(listCalls()).toHaveLength(2));
    const url = new URL(listCalls()[1]?.path ?? "", "http://x");
    expect(url.searchParams.get("status")).toBe("cancelled");
    expect(url.searchParams.get("traveller_id")).toBe("abc");
    expect(url.searchParams.get("page")).toBe("1");
  });

  it("refuses an invalid id filter instead of silently dropping it", async () => {
    const user = userEvent.setup();
    mountList();
    await screen.findByRole("table");
    await user.type(screen.getByLabelText("ID traveller"), "a b;c");
    await user.click(screen.getByRole("button", { name: "Terapkan" }));
    expect((await screen.findByRole("alert")).textContent).toContain("ID traveller");
    expect(listCalls()).toHaveLength(1);
  });

  it("shows a 20-digit USD amount exactly (no float rounding)", async () => {
    listRows = [USD_BIG];
    mountList();
    const table = await screen.findByRole("table");
    expect(within(table).getAllByText("USD 12.345.678.901.234.567,89").length).toBeGreaterThan(0);
  });

  it("429 shows the error once without retrying; 503 keeps no table and offers a retry", async () => {
    listResponse = () => failure(429, "RATE_LIMITED");
    mountList(makeQueryClient());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/terlalu banyak/i);
    expect(listCalls()).toHaveLength(1);
    cleanup();

    calls = [];
    listResponse = () => failure(503, "BACKEND_UNAVAILABLE");
    mountList();
    expect((await screen.findByRole("alert")).textContent).toMatch(/tidak dapat dihubungi/i);
    expect(screen.queryByRole("table")).toBeNull();
    listResponse = null;
    await userEvent.setup().click(screen.getByRole("button", { name: "Coba lagi" }));
    expect(await screen.findByRole("table")).toBeTruthy();
    expect(listCalls()).toHaveLength(2);
  });

  it("keeps the rows on screen when a later refetch fails (data before error)", async () => {
    const client = retryless();
    mountList(client);
    await screen.findByRole("table");
    listResponse = () => failure(503, "BACKEND_UNAVAILABLE");
    await act(() => client.invalidateQueries());
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("table")).toBeTruthy();
    expect(screen.getAllByText("Budi Santoso").length).toBeGreaterThan(0);
  });
});

describe("<BookingDetailPage>", () => {
  it("shows the booking facts using only what the API returns", async () => {
    mountDetail();
    await screen.findByText("Jumlah peserta");
    expect(screen.getByRole("heading", { name: `Booking ${String(CONFIRMED.id)}` })).toBeTruthy();
    expect(fact("Status")).toBe("Dikonfirmasi");
    expect(fact("Status pembayaran")).toBe("Dibayar");
    expect(screen.getByText("Tokyo Day Tour")).toBeTruthy();
    expect(screen.getByText("Budi Santoso")).toBeTruthy();
    expect(screen.getByText("Kenji Guide")).toBeTruthy();
    expect(screen.getByText("Rp 3.000.000")).toBeTruthy();
    expect(screen.getByText("Rp 1.500.000")).toBeTruthy();
    expect(fact("Jumlah peserta")).toBe("2");
    expect(pageText()).not.toContain("private bio");
    expect(pageText()).not.toMatch(/passport|paspor|phone|telepon/i);
  });

  it("shows the cancellation facts of a cancelled booking and offers no cancel button", async () => {
    detail = CANCELLED;
    mountDetail();
    await screen.findByText("traveller minta batal");
    expect(screen.queryByRole("button", { name: "Batalkan booking" })).toBeNull();
  });

  it("shows a backend 404 as an error with no booking data", async () => {
    fetchMock.mockImplementationOnce(() => Promise.resolve(failure(404, "BOOKING_NOT_FOUND")));
    mountDetail();
    expect((await screen.findByRole("alert")).textContent).toContain("Booking tidak ditemukan");
  });
});

describe("cancel booking", () => {
  async function openCancel(): Promise<{ user: ReturnType<typeof userEvent.setup>; dialog: HTMLElement }> {
    const user = userEvent.setup();
    mountDetail();
    await user.click(await screen.findByRole("button", { name: "Batalkan booking" }));
    return { user, dialog: await screen.findByRole("alertdialog") };
  }

  it("hides the cancel button without bookings.cancel (support and finance)", async () => {
    granted = ["bookings.read"];
    mountDetail();
    await screen.findByText("Jumlah peserta");
    expect(screen.queryByRole("button", { name: "Batalkan booking" })).toBeNull();
  });

  it("explains the consequence of cancelling a paid booking: 100% default, traveller policy only as reference", async () => {
    const { dialog } = await openCancel();
    expect(dialog.textContent).toContain("Refund default pembatalan oleh admin: 100%");
    expect(dialog.textContent).toContain("Rp 3.000.000");
    expect(dialog.textContent).toMatch(/refund berstatus menunggu/i);
    expect(dialog.textContent).toMatch(/rekening/i);
    await within(dialog).findByText(/Kebijakan refund untuk pembatalan oleh traveller/);
    expect(within(dialog).getByText(/168 jam atau lebih sebelum tour: 100%/)).toBeTruthy();
    expect(within(dialog).getByText(/72 jam atau lebih sebelum tour: 50%/)).toBeTruthy();
    expect(within(dialog).getByText(/Kurang dari 72 jam sebelum tour: 0%/)).toBeTruthy();
    expect(calls.filter((c) => c.path === "/api/bff/admin/settings")).toHaveLength(1);
    expect(cancelCalls()).toHaveLength(0);
  });

  it("still lets the admin cancel when the policy cannot be loaded", async () => {
    settingsResponse = () => failure(503, "BACKEND_UNAVAILABLE");
    const { user, dialog } = await openCancel();
    await within(dialog).findByText(/Kebijakan refund tidak dapat dimuat/);
    await user.type(within(dialog).getByLabelText("Alasan pembatalan"), "sengketa");
    await user.click(within(dialog).getByRole("button", { name: "Ya, batalkan booking" }));
    await waitFor(() => expect(cancelCalls()).toHaveLength(1));
  });

  it("for an unpaid booking: no refund, no override field, proofs are rejected", async () => {
    detail = PENDING;
    const { user, dialog } = await openCancel();
    expect(dialog.textContent).toMatch(/belum dibayar/i);
    expect(dialog.textContent).toMatch(/tidak ada refund/i);
    expect(within(dialog).queryByLabelText(/Persentase refund/)).toBeNull();
    await user.type(within(dialog).getByLabelText("Alasan pembatalan"), "traveller minta batal");
    await user.click(within(dialog).getByRole("button", { name: "Ya, batalkan booking" }));
    await waitFor(() => expect(cancelCalls()).toHaveLength(1));
    expect(cancelCalls()[0]?.body).toEqual({ reason: "traveller minta batal" });
    expect(cancelCalls()[0]?.path).toBe(`/api/bff/bookings/${String(PENDING.id)}/cancel`);
  });

  it("rejects a missing or too short reason before any request", async () => {
    const { user, dialog } = await openCancel();
    await user.click(within(dialog).getByRole("button", { name: "Ya, batalkan booking" }));
    expect((await within(dialog).findByRole("alert")).textContent).toMatch(/alasan/i);
    await user.type(within(dialog).getByLabelText("Alasan pembatalan"), "ab");
    await user.click(within(dialog).getByRole("button", { name: "Ya, batalkan booking" }));
    expect(within(dialog).getByRole("alert").textContent).toMatch(/3/);
    expect(cancelCalls()).toHaveLength(0);
  });

  it.each(["101", "-1", "1.5", "abc"])("rejects refund_percent %s before any request", async (bad) => {
    const { user, dialog } = await openCancel();
    await user.type(within(dialog).getByLabelText("Alasan pembatalan"), "sengketa");
    await user.type(within(dialog).getByLabelText(/Persentase refund/), bad);
    await user.click(within(dialog).getByRole("button", { name: "Ya, batalkan booking" }));
    expect((await within(dialog).findByRole("alert")).textContent).toMatch(/0.*100/);
    expect(cancelCalls()).toHaveLength(0);
  });

  it("an empty override omits the refund_percent key", async () => {
    const { user, dialog } = await openCancel();
    await user.type(within(dialog).getByLabelText("Alasan pembatalan"), "sengketa");
    await user.click(within(dialog).getByRole("button", { name: "Ya, batalkan booking" }));
    await waitFor(() => expect(cancelCalls()).toHaveLength(1));
    const body = cancelCalls()[0]?.body as Json;
    expect("refund_percent" in body).toBe(false);
    expect(body).toEqual({ reason: "sengketa" });
  });

  it("an override of 0 is a real 0% and is sent", async () => {
    const { user, dialog } = await openCancel();
    await user.type(within(dialog).getByLabelText("Alasan pembatalan"), "sengketa");
    await user.type(within(dialog).getByLabelText(/Persentase refund/), "0");
    expect(dialog.textContent).toMatch(/Refund yang dibuat: 0%/);
    await user.click(within(dialog).getByRole("button", { name: "Ya, batalkan booking" }));
    await waitFor(() => expect(cancelCalls()).toHaveLength(1));
    expect(cancelCalls()[0]?.body).toEqual({ reason: "sengketa", refund_percent: 0 });
  });

  it("double click on the confirm button sends exactly one POST, then refreshes the booking", async () => {
    const { user, dialog } = await openCancel();
    await user.type(within(dialog).getByLabelText("Alasan pembatalan"), "sengketa");
    await user.type(within(dialog).getByLabelText(/Persentase refund/), "50");
    await user.dblClick(within(dialog).getByRole("button", { name: "Ya, batalkan booking" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/dibatalkan/i));
    expect(cancelCalls()).toHaveLength(1);
    expect(cancelCalls()[0]?.body).toEqual({ reason: "sengketa", refund_percent: 50 });
    // invalidated: the detail was fetched again
    expect(calls.filter((c) => c.method === "GET" && /\/api\/bff\/bookings\/[^/]+$/.test(c.path)).length).toBeGreaterThanOrEqual(2);
  });

  it("after a successful cancel also invalidates payments, refunds and overview, but not on failure", async () => {
    const client = retryless();
    const keys = [["admin", "payments", "list", {}], ["admin", "refunds", { status: "pending", page: 1 }], ["admin", "overview"]] as const;
    const seed = (): void => keys.forEach((key) => client.setQueryData(key, { seeded: true }));
    const stale = (): boolean[] => keys.map((key) => client.getQueryState(key)?.isInvalidated ?? false);

    seed();
    cancelResponse = () => failure(422, "INVALID_BOOKING_STATUS");
    const user = userEvent.setup();
    mountDetail(client);
    await user.click(await screen.findByRole("button", { name: "Batalkan booking" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.type(within(dialog).getByLabelText("Alasan pembatalan"), "sengketa");
    await user.click(within(dialog).getByRole("button", { name: "Ya, batalkan booking" }));
    await within(dialog).findByRole("alert");
    expect(stale()).toEqual([false, false, false]);

    cancelResponse = null;
    await user.click(within(dialog).getByRole("button", { name: "Ya, batalkan booking" }));
    await waitFor(() => expect(stale()).toEqual([true, true, true]));
  });

  it("shows the backend reason when cancelling fails, and does not retry", async () => {
    cancelResponse = () => failure(422, "INVALID_BOOKING_STATUS");
    const { user, dialog } = await openCancel();
    await user.type(within(dialog).getByLabelText("Alasan pembatalan"), "sengketa");
    await user.click(within(dialog).getByRole("button", { name: "Ya, batalkan booking" }));
    expect((await within(dialog).findByRole("alert")).textContent).toContain("Status booking tidak memungkinkan aksi ini.");
    expect(cancelCalls()).toHaveLength(1);
  });

  it('"Batal" closes the panel without a request', async () => {
    const { user, dialog } = await openCancel();
    await user.click(within(dialog).getByRole("button", { name: "Batal" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(cancelCalls()).toHaveLength(0);
  });
});
