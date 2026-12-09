// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

import { PayoutsPage } from "./payouts-page";
import { availableBalanceSchema, availableBalancesSchema, payoutSchema } from "./schemas";

const GUIDE_1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const GUIDE_2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

// payment.AvailableBalance: {tourguide_id, guide_name, currency, amount (decimal string), earnings_count}
const BALANCE_IDR = { tourguide_id: GUIDE_1, guide_name: "Andi Guide", currency: "IDR", amount: "1500000", earnings_count: 3 };
const BALANCE_USD = { tourguide_id: GUIDE_1, guide_name: "Andi Guide", currency: "USD", amount: "200.50", earnings_count: 1 };
const BALANCE_OTHER = { tourguide_id: GUIDE_2, guide_name: "", currency: "IDR", amount: "75000", earnings_count: 2 };

// payment.Payout (decimals as strings, nullable pointers)
function backendPayout(over: Record<string, unknown>): Record<string, unknown> {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    tourguide_id: GUIDE_1,
    amount: "1500000",
    currency: "IDR",
    status: "pending",
    reference: null,
    note: null,
    created_by: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    paid_at: null,
    created_at: "2026-12-01T03:00:00Z",
    updated_at: "2026-12-01T03:00:00Z",
    ...over,
  };
}
const PAYOUT_PENDING = backendPayout({});
const PAYOUT_PAID = backendPayout({
  id: "22222222-2222-4222-8222-222222222222",
  status: "paid",
  reference: "TRF-7",
  note: "bulan ini",
  paid_at: "2026-12-02T03:00:00Z",
});
const PENDING_ID = String(PAYOUT_PENDING.id);

type Call = { method: string; path: string; body: unknown };
let calls: Call[] = [];
let balances: Record<string, unknown>[];
let payouts: Record<string, unknown>[];
let listResponse: (() => Response) | null;
let mutationResponse: (() => Response) | null;
const fetchMock = vi.fn<typeof fetch>();

function failure(status: number, code: string): Response {
  return Response.json({ success: false, error: { code, message: "raw backend text", details: null } }, { status });
}

beforeEach(() => {
  granted = ["payouts.write"];
  searchParams = new URLSearchParams();
  calls = [];
  balances = [BALANCE_IDR, BALANCE_USD, BALANCE_OTHER];
  payouts = [PAYOUT_PENDING, PAYOUT_PAID];
  listResponse = null;
  mutationResponse = null;
  fetchMock.mockReset();
  fetchMock.mockImplementation((input, init) => {
    const path = String(input);
    const method = init?.method ?? "GET";
    const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : init?.body;
    calls.push({ method, path, body });
    if (method === "GET" && path === "/api/bff/admin/payouts/available") {
      return Promise.resolve(Response.json({ success: true, data: balances }));
    }
    if (method === "GET" && path.startsWith("/api/bff/admin/payouts")) {
      return Promise.resolve(
        listResponse?.() ??
          Response.json({ success: true, data: payouts, meta: { page: 1, per_page: 20, total: payouts.length } }),
      );
    }
    if (method === "POST" && path === "/api/bff/admin/payouts") {
      return Promise.resolve(mutationResponse?.() ?? Response.json({ success: true, data: PAYOUT_PENDING }, { status: 201 }));
    }
    if (method === "POST" && /\/admin\/payouts\/[^/]+\/mark-paid$/.test(path)) {
      return Promise.resolve(mutationResponse?.() ?? Response.json({ success: true, data: PAYOUT_PAID }));
    }
    if (method === "POST" && /\/admin\/payouts\/[^/]+\/cancel$/.test(path)) {
      return Promise.resolve(mutationResponse?.() ?? Response.json({ success: true, data: { cancelled: true } }));
    }
    return Promise.resolve(failure(404, "ROUTE_NOT_FOUND"));
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mount(client = new QueryClient({ defaultOptions: { queries: { retry: false } } })): void {
  render(
    <QueryClientProvider client={client}>
      <PayoutsPage />
    </QueryClientProvider>,
  );
}

const listCalls = (): Call[] =>
  calls.filter((c) => c.method === "GET" && c.path.startsWith("/api/bff/admin/payouts") && !c.path.endsWith("/available"));
const availableCalls = (): Call[] => calls.filter((c) => c.path === "/api/bff/admin/payouts/available");
const posts = (suffix: string): Call[] => calls.filter((c) => c.method === "POST" && c.path.endsWith(suffix));

describe("schemas", () => {
  it("accept the backend shapes", () => {
    expect(availableBalanceSchema.safeParse(BALANCE_USD).success).toBe(true);
    expect(payoutSchema.safeParse(PAYOUT_PAID).success).toBe(true);
    expect(payoutSchema.safeParse(PAYOUT_PENDING).success).toBe(true);
  });
  it("treat a null (Go nil slice) or missing available list as empty", () => {
    expect(availableBalancesSchema.parse(null)).toEqual([]);
    expect(availableBalancesSchema.parse(undefined)).toEqual([]);
    expect(availableBalancesSchema.parse([BALANCE_IDR])).toHaveLength(1);
    expect(availableBalancesSchema.safeParse("x").success).toBe(false);
  });
  it("reject a payout with a missing field", () => {
    const { amount: _amount, ...rest } = PAYOUT_PENDING;
    void _amount;
    expect(payoutSchema.safeParse(rest).success).toBe(false);
  });
});

describe("available balances", () => {
  it("shows one row per guide per currency and never a combined total", async () => {
    mount();
    const table = await screen.findByRole("table", { name: "Saldo tersedia" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(3);
    expect(within(table).getByText("Rp 1.500.000")).toBeTruthy();
    expect(within(table).getByText("USD 200,50")).toBeTruthy();
    expect(within(table).getByText("Rp 75.000")).toBeTruthy();
    expect(within(rows[0] as HTMLElement).getByText("3")).toBeTruthy(); // earnings_count
    expect(screen.queryByText(/total/i)).toBeNull();
    expect(document.body.textContent).not.toContain("1.575.000"); // IDR rows are per guide
    expect(document.body.textContent).not.toMatch(/1\.?700|1\.?775/);
  });

  it("shows an empty message when there is no balance", async () => {
    balances = [];
    mount();
    expect(await screen.findByText("Tidak ada saldo yang tersedia.")).toBeTruthy();
  });

  it("shows the empty state when the backend answers data:null (no balance left)", async () => {
    fetchMock.mockImplementation((input, init) => {
      const path = String(input);
      const method = init?.method ?? "GET";
      calls.push({ method, path, body: undefined });
      if (path === "/api/bff/admin/payouts/available") return Promise.resolve(Response.json({ success: true, data: null }));
      return Promise.resolve(
        Response.json({ success: true, data: payouts, meta: { page: 1, per_page: 20, total: payouts.length } }),
      );
    });
    mount();
    expect(await screen.findByText("Tidak ada saldo yang tersedia.")).toBeTruthy();
    expect(screen.queryByText(/tidak sesuai format/)).toBeNull();
  });

  it("falls back to a short id when the guide has no name", async () => {
    mount();
    await screen.findByRole("table", { name: "Saldo tersedia" });
    expect(screen.getAllByText("Andi Guide", { selector: "td" })).toHaveLength(2);
    expect(screen.getByText(GUIDE_2.slice(0, 8))).toBeTruthy();
  });
});

describe("create payout", () => {
  async function openCreate(user: ReturnType<typeof userEvent.setup>, name: string): Promise<void> {
    await user.click(await screen.findByRole("button", { name }));
  }

  it("double click on confirm sends exactly one POST for that guide and currency", async () => {
    const user = userEvent.setup();
    mount();
    await openCreate(user, "Buat payout Andi Guide USD");
    expect(posts("/admin/payouts")).toHaveLength(0); // asks for confirmation first
    expect(screen.getByText(/semua saldo tersedia/i)).toBeTruthy();
    await user.dblClick(screen.getByRole("button", { name: "Ya, buat payout" }));
    await screen.findByText("Payout berhasil dibuat.");
    expect(posts("/admin/payouts")).toHaveLength(1);
    expect(posts("/admin/payouts")[0]?.body).toEqual({ tourguide_id: GUIDE_1, currency: "USD" });
    await waitFor(() => expect(availableCalls().length).toBeGreaterThanOrEqual(2)); // balances reloaded
    expect(listCalls().length).toBeGreaterThanOrEqual(2);
  });

  it("sends the optional note", async () => {
    const user = userEvent.setup();
    mount();
    await openCreate(user, "Buat payout Andi Guide IDR");
    await user.type(screen.getByLabelText("Catatan (opsional)"), "Desember");
    await user.click(screen.getByRole("button", { name: "Ya, buat payout" }));
    await screen.findByText("Payout berhasil dibuat.");
    expect(posts("/admin/payouts")[0]?.body).toEqual({ tourguide_id: GUIDE_1, currency: "IDR", note: "Desember" });
  });

  it("cancelling the confirmation sends nothing", async () => {
    const user = userEvent.setup();
    mount();
    await openCreate(user, "Buat payout Andi Guide IDR");
    await user.click(screen.getByRole("button", { name: "Batal" }));
    expect(posts("/admin/payouts")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Ya, buat payout" })).toBeNull();
  });

  it("maps NO_AVAILABLE_EARNINGS to its message", async () => {
    mutationResponse = () => failure(422, "NO_AVAILABLE_EARNINGS");
    const user = userEvent.setup();
    mount();
    await openCreate(user, "Buat payout Andi Guide IDR");
    await user.click(screen.getByRole("button", { name: "Ya, buat payout" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Tidak ada saldo yang tersedia untuk dibayarkan.");
  });

  it("is not offered without payouts.write", async () => {
    granted = [];
    mount();
    await screen.findByRole("table", { name: "Saldo tersedia" });
    expect(screen.queryByRole("button", { name: /Buat payout/ })).toBeNull();
  });
});

describe("payout list", () => {
  it("reads status and tourguide_id from the URL", async () => {
    searchParams = new URLSearchParams(`status=pending&tourguide_id=${GUIDE_1}`);
    mount();
    await screen.findByRole("table", { name: "Daftar payout" });
    const path = listCalls()[0]?.path ?? "";
    expect(path).toContain("status=pending");
    expect(path).toContain(`tourguide_id=${GUIDE_1}`);
  });

  it("does not send an invalid tourguide_id or unknown status", async () => {
    searchParams = new URLSearchParams("status=bogus&tourguide_id=not-a-uuid");
    mount();
    await screen.findByRole("table", { name: "Daftar payout" });
    const path = listCalls()[0]?.path ?? "";
    expect(path).not.toContain("tourguide_id");
    expect(path).not.toContain("status=");
    expect(screen.getByText(/ID guide tidak valid/)).toBeTruthy();
  });

  it("renders payouts with Money and offers actions only for pending ones", async () => {
    mount();
    const table = await screen.findByRole("table", { name: "Daftar payout" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(2);
    expect(within(table).getByText("TRF-7")).toBeTruthy();
    expect(within(rows[0] as HTMLElement).getByRole("button", { name: `Tandai dibayar ${PENDING_ID}` })).toBeTruthy();
    expect(within(rows[0] as HTMLElement).getByRole("button", { name: `Batalkan payout ${PENDING_ID}` })).toBeTruthy();
    expect(within(rows[1] as HTMLElement).queryByRole("button", { name: /Tandai dibayar|Batalkan/ })).toBeNull();
  });

  it("hides row actions without payouts.write", async () => {
    granted = [];
    mount();
    await screen.findByRole("table", { name: "Daftar payout" });
    expect(screen.queryByRole("button", { name: /Tandai dibayar|Batalkan payout/ })).toBeNull();
  });

  it("filtering by status requests that status", async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByRole("table", { name: "Daftar payout" });
    await user.selectOptions(screen.getByLabelText("Status"), "paid");
    await waitFor(() => expect(listCalls().some((c) => c.path.includes("status=paid"))).toBe(true));
  });

  it("429 shows an error once without retry loops", async () => {
    listResponse = () => failure(429, "RATE_LIMITED");
    mount(makeQueryClient());
    const alerts = await screen.findAllByRole("alert");
    expect(alerts.some((a) => a.textContent?.includes("Terlalu banyak permintaan"))).toBe(true);
    await new Promise((r) => setTimeout(r, 50));
    expect(listCalls()).toHaveLength(1);
  });

  it("503 shows the error state and Coba lagi sends exactly one new list request", async () => {
    listResponse = () => failure(503, "BACKEND_UNAVAILABLE");
    const user = userEvent.setup();
    mount();
    await screen.findByRole("alert");
    expect(listCalls()).toHaveLength(1);
    listResponse = null;
    await user.click(screen.getByRole("button", { name: "Coba lagi" }));
    await screen.findByRole("table", { name: "Daftar payout" });
    expect(listCalls()).toHaveLength(2);
  });

  it("keeps the balances visible when only the list fails", async () => {
    listResponse = () => failure(503, "BACKEND_UNAVAILABLE");
    mount();
    expect(await screen.findByRole("table", { name: "Saldo tersedia" })).toBeTruthy();
    expect(await screen.findByRole("alert")).toBeTruthy();
  });
});

describe("mark paid", () => {
  async function openMarkPaid(user: ReturnType<typeof userEvent.setup>): Promise<void> {
    await user.click(await screen.findByRole("button", { name: `Tandai dibayar ${PENDING_ID}` }));
  }

  it("rejects an empty reference before any request", async () => {
    const user = userEvent.setup();
    mount();
    await openMarkPaid(user);
    await user.click(screen.getByRole("button", { name: "Simpan pembayaran" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Nomor referensi wajib diisi");
    await user.type(screen.getByLabelText("Nomor referensi transfer"), "   ");
    await user.click(screen.getByRole("button", { name: "Simpan pembayaran" }));
    expect(posts("/mark-paid")).toHaveLength(0);
  });

  it("rejects a reference over 100 characters before any request", async () => {
    const user = userEvent.setup();
    mount();
    await openMarkPaid(user);
    fireEvent.change(screen.getByLabelText("Nomor referensi transfer"), { target: { value: "x".repeat(101) } });
    await user.click(screen.getByRole("button", { name: "Simpan pembayaran" }));
    expect((await screen.findByRole("alert")).textContent).toContain("100");
    expect(posts("/mark-paid")).toHaveLength(0);
  });

  it("double click sends exactly one POST with reference and note", async () => {
    const user = userEvent.setup();
    mount();
    await openMarkPaid(user);
    await user.type(screen.getByLabelText("Nomor referensi transfer"), " TRF-55 ");
    await user.type(screen.getByLabelText("Catatan (opsional)"), "lunas");
    await user.dblClick(screen.getByRole("button", { name: "Simpan pembayaran" }));
    await screen.findByText("Payout ditandai dibayar.");
    expect(posts("/mark-paid")).toHaveLength(1);
    expect(posts("/mark-paid")[0]?.path).toBe(`/api/bff/admin/payouts/${PENDING_ID}/mark-paid`);
    expect(posts("/mark-paid")[0]?.body).toEqual({ reference: "TRF-55", note: "lunas" });
    await waitFor(() => expect(listCalls().length).toBeGreaterThanOrEqual(2));
  });

  it("omits an empty note and maps PAYOUT_NOT_PENDING", async () => {
    mutationResponse = () => failure(422, "PAYOUT_NOT_PENDING");
    const user = userEvent.setup();
    mount();
    await openMarkPaid(user);
    await user.type(screen.getByLabelText("Nomor referensi transfer"), "TRF-1");
    await user.click(screen.getByRole("button", { name: "Simpan pembayaran" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Payout tidak dalam status pending.");
    expect(posts("/mark-paid")[0]?.body).toEqual({ reference: "TRF-1" });
  });
});

describe("cancel payout", () => {
  it("asks for confirmation, then sends exactly one POST and reloads balances", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(await screen.findByRole("button", { name: `Batalkan payout ${PENDING_ID}` }));
    expect(posts("/cancel")).toHaveLength(0);
    expect(screen.getByText(/saldo.*kembali/i)).toBeTruthy();
    await user.dblClick(screen.getByRole("button", { name: "Ya, batalkan payout" }));
    await screen.findByText("Payout dibatalkan. Saldo kembali tersedia.");
    expect(posts("/cancel")).toHaveLength(1);
    expect(posts("/cancel")[0]?.path).toBe(`/api/bff/admin/payouts/${PENDING_ID}/cancel`);
    await waitFor(() => expect(availableCalls().length).toBeGreaterThanOrEqual(2));
  });

  it("declining the confirmation sends nothing", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(await screen.findByRole("button", { name: `Batalkan payout ${PENDING_ID}` }));
    await user.click(screen.getByRole("button", { name: "Tidak" }));
    expect(posts("/cancel")).toHaveLength(0);
  });

  it("maps PAYOUT_NOT_PENDING", async () => {
    mutationResponse = () => failure(422, "PAYOUT_NOT_PENDING");
    const user = userEvent.setup();
    mount();
    await user.click(await screen.findByRole("button", { name: `Batalkan payout ${PENDING_ID}` }));
    await user.click(screen.getByRole("button", { name: "Ya, batalkan payout" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Payout tidak dalam status pending.");
  });
});
