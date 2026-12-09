// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Minimal in-memory router: replace() rewrites the "URL" and re-renders subscribers, so the
// filters really round-trip through the search params.
const nav = vi.hoisted(() => {
  const state = { search: "" };
  const listeners = new Set<() => void>();
  return {
    state,
    listeners,
    replace: (url: string): void => {
      state.search = url.split("?")[1] ?? "";
      listeners.forEach((l) => l());
    },
  };
});
vi.mock("next/navigation", async () => {
  const React = await import("react");
  const subscribe = (cb: () => void): (() => void) => {
    nav.listeners.add(cb);
    return () => nav.listeners.delete(cb);
  };
  return {
    useSearchParams: () => new URLSearchParams(React.useSyncExternalStore(subscribe, () => nav.state.search)),
    usePathname: () => "/revenue",
    useRouter: () => ({ replace: nav.replace }),
  };
});

import { RevenuePage } from "./revenue-page";
import { defaultRange, readFilters, validateFilters } from "./filters";
import { REVENUE_ROW_LIMIT } from "./labels";
import { revenueSchema } from "./schemas";

// Shape of payment.Revenue as internal/payment/revenue.go marshals it (decimals are strings).
const BACKEND_REVENUE = {
  by_currency: [
    { currency: "IDR", total_revenue: "2500000", paid: "2000000", pending: "500000", refunded: "0", total_commission: "250000", guide_payouts: "1750000" },
    { currency: "USD", total_revenue: "310.50", paid: "300.50", pending: "20", refunded: "10", total_commission: "31.05", guide_payouts: "279.45" },
  ],
  by_tour: [
    { tour_schedule_id: "7d130b80-54c4-4398-bc78-ea6d1f84a851", title: "Tokyo City Tour", currency: "IDR", revenue: "2000000", commission: "250000" },
    { tour_schedule_id: "11111111-54c4-4398-bc78-ea6d1f84a851", title: "Bali Sunrise", currency: "USD", revenue: "300.50", commission: "31.05" },
  ],
  by_tour_guide: [
    { tourguide_id: "20f869be-4f2e-4b36-aed6-b35b59795a55", currency: "IDR", revenue: "2000000", payout: "1750000", commission: "250000" },
    { tourguide_id: "22222222-4f2e-4b36-aed6-b35b59795a55", currency: "USD", revenue: "300.50", payout: "279.45", commission: "31.05" },
  ],
};
const GUIDE_ID = "20f869be-4f2e-4b36-aed6-b35b59795a55";
const DEST_ID = "f1f238b7-2905-49c7-a51c-2ed46fccad38";

const fetchMock = vi.fn<typeof fetch>();
let revenueResponse: () => Response;

function ok(data: unknown): () => Response {
  return () => Response.json({ success: true, data });
}
function fail(status: number, code: string): () => Response {
  return () => Response.json({ success: false, error: { code, message: "x", details: null } }, { status });
}
function revenueCalls(): string[] {
  return fetchMock.mock.calls.map(([url]) => String(url)).filter((u) => u.startsWith("/api/bff/admin/revenue"));
}

beforeEach(() => {
  nav.state.search = "from=2026-12-01&to=2026-12-09";
  nav.listeners.clear();
  revenueResponse = ok(BACKEND_REVENUE);
  fetchMock.mockReset();
  fetchMock.mockImplementation(() => Promise.resolve(revenueResponse()));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function mount(): QueryClient {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RevenuePage />
    </QueryClientProvider>,
  );
  return client;
}

function setDates(from: string, to: string): void {
  fireEvent.change(screen.getByLabelText("Dari tanggal"), { target: { value: from } });
  fireEvent.change(screen.getByLabelText("Sampai tanggal"), { target: { value: to } });
}

describe("schema and filter helpers", () => {
  it("accepts the backend shape and defaults null arrays", () => {
    expect(revenueSchema.parse(BACKEND_REVENUE).by_currency).toHaveLength(2);
    const empty = revenueSchema.parse({ by_currency: null, by_tour: null, by_tour_guide: null });
    expect(empty).toEqual({ by_currency: [], by_tour: [], by_tour_guide: [] });
  });

  it("rejects a currency row with a missing field", () => {
    const broken: Record<string, string> = { ...BACKEND_REVENUE.by_currency[0]! };
    delete broken.paid;
    expect(revenueSchema.safeParse({ ...BACKEND_REVENUE, by_currency: [broken] }).success).toBe(false);
  });

  it("defaults to the first of the local month through local today", () => {
    expect(defaultRange(new Date(2026, 11, 9, 23, 59))).toEqual({ from: "2026-12-01", to: "2026-12-09" });
    expect(defaultRange(new Date(2027, 0, 1, 0, 1))).toEqual({ from: "2027-01-01", to: "2027-01-01" });
  });

  it("validates dates, range and UUIDs", () => {
    const base = { from: "2026-12-01", to: "2026-12-09", tourguideId: "", destinationId: "" };
    expect(validateFilters(base)).toEqual({});
    expect(validateFilters({ ...base, from: "2026-12-10" }).range).toBeDefined();
    expect(validateFilters({ ...base, from: "2026-02-30" }).from).toBeDefined();
    expect(validateFilters({ ...base, to: "" }).to).toBeDefined();
    expect(validateFilters({ ...base, tourguideId: "abc" }).tourguideId).toBeDefined();
    expect(validateFilters({ ...base, destinationId: DEST_ID, tourguideId: GUIDE_ID })).toEqual({});
  });

  it("reads absent params as the default range and present ones as given", () => {
    const now = new Date(2026, 11, 9);
    expect(readFilters(new URLSearchParams(), now)).toMatchObject({ from: "2026-12-01", to: "2026-12-09" });
    expect(readFilters(new URLSearchParams("from=2026-01-01&to=2026-01-31&tourguide_id=x"), now)).toEqual({
      from: "2026-01-01", to: "2026-01-31", tourguideId: "x", destinationId: "",
    });
  });
});

describe("RevenuePage", () => {
  it("renders one card per currency with all six figures and an explicit periode label", async () => {
    mount();
    const idr = await screen.findByRole("region", { name: "Pendapatan IDR" });
    const usd = screen.getByRole("region", { name: "Pendapatan USD" });
    expect(screen.getAllByRole("region", { name: /^Pendapatan [A-Z]{3}$/ })).toHaveLength(2);
    for (const card of [idr, usd]) {
      for (const label of ["Total pendapatan", "Dibayar", "Menunggu verifikasi", "Dikembalikan", "Komisi", "Payout pemandu"]) {
        expect(within(card.querySelector("dl") as HTMLElement).getByText(label)).toBeTruthy();
      }
    }
    expect(within(idr.querySelector("dl") as HTMLElement).getByText("Rp 2.000.000")).toBeTruthy();
    expect(within(usd.querySelector("dl") as HTMLElement).getByText("USD 300,50")).toBeTruthy();
    expect(screen.getByText(/^Periode:/).textContent).toMatch(/2026/);
    expect(screen.queryByText("Tertunda")).toBeNull();
  });

  it("never shows a combined total across currencies", async () => {
    mount();
    await screen.findByRole("region", { name: "Pendapatan IDR" });
    expect(screen.queryByText(/gabungan|semua mata uang|grand total|total keseluruhan/i)).toBeNull();
    // exactly one "Total pendapatan" per currency, and no footer/total rows in any table
    expect(screen.getAllByText("Total pendapatan")).toHaveLength(2);
    expect(document.querySelector("tfoot")).toBeNull();
    // 2.500.000 + 310,50 as a naive cross-currency sum must not appear
    expect(document.body.textContent).not.toMatch(/2\.500\.310|2500310/);
  });

  it("groups the by_tour and by_tour_guide tables per currency", async () => {
    mount();
    const idr = await screen.findByRole("region", { name: "Pendapatan IDR" });
    const usd = screen.getByRole("region", { name: "Pendapatan USD" });
    expect(within(idr).getByText("Tokyo City Tour")).toBeTruthy();
    expect(within(idr).queryByText("Bali Sunrise")).toBeNull();
    expect(within(idr).getByText(GUIDE_ID)).toBeTruthy();
    expect(within(usd).getByText("Bali Sunrise")).toBeTruthy();
    expect(within(usd).queryByText("Tokyo City Tour")).toBeNull();
    expect(within(usd).queryByText(GUIDE_ID)).toBeNull();
    expect(within(idr).getByRole("table", { name: /^per tour \(IDR\)/i })).toBeTruthy();
    expect(within(idr).getByRole("table", { name: /^per tour guide \(IDR\)/i })).toBeTruthy();
  });

  it("renders huge, precise amounts exactly", async () => {
    revenueResponse = ok({
      by_currency: [{ ...BACKEND_REVENUE.by_currency[1]!, total_revenue: "1000000000000.50", paid: "999999999999999.99" }],
      by_tour: [], by_tour_guide: [],
    });
    mount();
    const usd = await screen.findByRole("region", { name: "Pendapatan USD" });
    expect(within(usd).getByText("USD 1.000.000.000.000,50")).toBeTruthy();
    expect(within(usd).getByText("USD 999.999.999.999.999,99")).toBeTruthy();
  });

  it("shows an empty state when there is no revenue", async () => {
    revenueResponse = ok({ by_currency: [], by_tour: [], by_tour_guide: [] });
    mount();
    expect(await screen.findByText("Belum ada pembayaran pada periode ini.")).toBeTruthy();
    expect(screen.queryByRole("region", { name: /^Pendapatan [A-Z]{3}$/ })).toBeNull();
  });

  it("calls the endpoint with the URL filters, no polling", async () => {
    nav.state.search = `from=2026-11-01&to=2026-11-30&tourguide_id=${GUIDE_ID}&destination_id=${DEST_ID}`;
    const client = mount();
    await screen.findByRole("region", { name: "Pendapatan IDR" });
    expect(revenueCalls()).toEqual([
      `/api/bff/admin/revenue?from=2026-11-01&to=2026-11-30&tourguide_id=${GUIDE_ID}&destination_id=${DEST_ID}`,
    ]);
    expect((screen.getByLabelText("Dari tanggal") as HTMLInputElement).value).toBe("2026-11-01");
    expect((screen.getByLabelText("ID tour guide") as HTMLInputElement).value).toBe(GUIDE_ID);
    expect((screen.getByLabelText("ID destinasi") as HTMLInputElement).value).toBe(DEST_ID);
    const query = client.getQueryCache().getAll()[0]!;
    expect(query.queryKey.slice(0, 2)).toEqual(["admin", "revenue"]);
    expect((query.options as { refetchInterval?: unknown }).refetchInterval).toBeUndefined();
  });

  it("uses the default range (month start to today) when the URL has no dates", async () => {
    nav.state.search = "";
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 9, 10, 0) });
    mount();
    await screen.findByRole("region", { name: "Pendapatan IDR" });
    expect(revenueCalls()).toEqual(["/api/bff/admin/revenue?from=2026-12-01&to=2026-12-09"]);
  });

  it("round-trips applied filters through the URL", async () => {
    mount();
    await screen.findByRole("region", { name: "Pendapatan IDR" });
    setDates("2026-10-01", "2026-10-31");
    fireEvent.change(screen.getByLabelText("ID tour guide"), { target: { value: GUIDE_ID } });
    fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));
    await waitFor(() => expect(revenueCalls()).toHaveLength(2));
    expect(nav.state.search).toBe(`from=2026-10-01&to=2026-10-31&tourguide_id=${GUIDE_ID}`);
    expect(revenueCalls()[1]).toBe(`/api/bff/admin/revenue?from=2026-10-01&to=2026-10-31&tourguide_id=${GUIDE_ID}`);
    expect((screen.getByLabelText("Dari tanggal") as HTMLInputElement).value).toBe("2026-10-01");
  });

  it("rejects from > to before any request (URL and form)", async () => {
    nav.state.search = "from=2026-12-10&to=2026-12-01";
    mount();
    expect((await screen.findAllByRole("alert"))[0]?.textContent).toMatch(/tanggal mulai/i);
    expect(revenueCalls()).toHaveLength(0);

    setDates("2026-12-01", "2026-12-09");
    fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));
    await screen.findByRole("region", { name: "Pendapatan IDR" });
    expect(revenueCalls()).toHaveLength(1);

    setDates("2026-12-20", "2026-12-09");
    fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));
    expect((await screen.findAllByRole("alert"))[0]?.textContent).toMatch(/tanggal mulai/i);
    expect(revenueCalls()).toHaveLength(1);
    expect(nav.state.search).toBe("from=2026-12-01&to=2026-12-09");
  });

  it("rejects a malformed UUID before any request", async () => {
    nav.state.search = "from=2026-12-01&to=2026-12-09&tourguide_id=bukan-uuid";
    mount();
    expect(await screen.findByText(/harus berupa UUID/)).toBeTruthy();
    expect(revenueCalls()).toHaveLength(0);
  });

  it.each([
    [429, "RATE_LIMITED", /terlalu banyak permintaan/i],
    [503, "BACKEND_UNAVAILABLE", /tidak dapat dihubungi/i],
  ])("shows an error state for %i without a retry loop", async (status, code, message) => {
    revenueResponse = fail(status, code);
    mount();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(message);
    await new Promise((r) => setTimeout(r, 50));
    expect(revenueCalls()).toHaveLength(1);
  });

  it("keeps the last good data under a banner when a manual reload fails", async () => {
    mount();
    await screen.findByRole("region", { name: "Pendapatan IDR" });
    revenueResponse = fail(503, "BACKEND_UNAVAILABLE");
    fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Pendapatan IDR" })).toBeTruthy();
    revenueResponse = ok(BACKEND_REVENUE);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
    });
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(revenueCalls()).toHaveLength(3);
  });

  describe("global row limit", () => {
    const manyTours = (n: number): typeof BACKEND_REVENUE.by_tour =>
      Array.from({ length: n }, (_, i) => ({
        tour_schedule_id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
        title: `Tour ${i}`, currency: "IDR", revenue: String(1000000 - i), commission: "1",
      }));
    const TRUNCATED = /Menampilkan 50 teratas/;
    const NOT_CLAIMING = "Tidak ada baris untuk mata uang ini dalam 50 teratas; daftar dipotong oleh sistem.";

    it("shows the notice in every section and a non-claiming empty text when the global limit is hit", async () => {
      revenueResponse = ok({ ...BACKEND_REVENUE, by_tour: manyTours(REVENUE_ROW_LIMIT), by_tour_guide: [] });
      mount();
      const usd = await screen.findByRole("region", { name: "Pendapatan USD" });
      const idr = screen.getByRole("region", { name: "Pendapatan IDR" });
      for (const section of [usd, idr]) {
        const tourTable = within(section).getByRole("table", { name: /^per tour \(/i });
        expect(within(tourTable.parentElement?.parentElement as HTMLElement).getByText(TRUNCATED)).toBeTruthy();
      }
      expect(within(usd).getByText(NOT_CLAIMING)).toBeTruthy();
      // by_tour_guide is below the limit: its own empty text stays normal
      expect(within(usd).getAllByText("Belum ada data.")).toHaveLength(1);
      expect(within(usd).getAllByText(TRUNCATED)).toHaveLength(1);
    });

    it("shows no notice and the normal empty text below the limit", async () => {
      revenueResponse = ok({ ...BACKEND_REVENUE, by_tour: manyTours(REVENUE_ROW_LIMIT - 1), by_tour_guide: [] });
      mount();
      const usd = await screen.findByRole("region", { name: "Pendapatan USD" });
      expect(screen.queryByText(TRUNCATED)).toBeNull();
      expect(within(usd).queryByText(NOT_CLAIMING)).toBeNull();
      expect(within(usd).getAllByText("Belum ada data.")).toHaveLength(2);
    });
  });
});
