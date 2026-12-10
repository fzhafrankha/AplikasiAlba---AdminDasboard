// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Permission } from "@/lib/permissions";

let granted: Permission[] = [];
vi.mock("@/lib/permissions", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/permissions")>()),
  useCan: (...perms: Permission[]) => perms.some((p) => granted.includes(p)),
}));

import { PaymentDetailPage } from "./payment-detail";
import { envelope, failure, PAID, PROOF_URL, SUBMITTED } from "./test-fixtures";

const CHECK_LABEL = "Nominal, nama pengirim, dan tanggal sudah dicocokkan dengan mutasi rekening";
const DETAIL_URL = `/api/bff/admin/payments/${SUBMITTED.id}`;
const POST_DELAY_MS = 40;
const PAID_HERE = { ...PAID, id: SUBMITTED.id }; // same id, so the mocked detail URL matches

const fetchMock = vi.fn<typeof fetch>();
let current: unknown; // what GET detail returns
let postResponse: () => Response;
let client: QueryClient;

function posts(): Array<{ url: string; body: string | undefined }> {
  return fetchMock.mock.calls
    .filter(([, init]) => init?.method === "POST")
    .map(([url, init]) => ({ url: String(url), body: init?.body as string | undefined }));
}
function detailGets(): number {
  return fetchMock.mock.calls.filter(([url, init]) => String(url) === DETAIL_URL && init?.method === undefined).length;
}

function mount(id: string = SUBMITTED.id): ReturnType<typeof render> {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <PaymentDetailPage id={id} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  granted = ["payments.read", "payments.write"];
  current = SUBMITTED;
  postResponse = () => envelope({ ...SUBMITTED, status: "paid" });
  fetchMock.mockReset();
  fetchMock.mockImplementation((url, init) => {
    // a real request is in flight for a while: a second click must hit the guard, not a finished request
    if (init?.method === "POST") return new Promise((resolve) => setTimeout(() => resolve(postResponse()), POST_DELAY_MS));
    if (String(url) === DETAIL_URL) return Promise.resolve(envelope(current));
    return Promise.resolve(failure(404, "ROUTE_NOT_FOUND"));
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("detail layout", () => {
  it("shows amount, transferred amount, sender, bank, date and the destination account together", async () => {
    mount();
    const transfer = await screen.findByRole("region", { name: "Data transfer" });
    expect(within(transfer).getAllByText("Rp 1.500.000")).toHaveLength(2); // tagihan and transfer
    expect(within(transfer).getByText("Siti Aminah")).toBeTruthy();
    expect(within(transfer).getByText("Mandiri")).toBeTruthy();
    expect(within(transfer).getByText("2026-12-09")).toBeTruthy();
    const dest = screen.getByRole("region", { name: "Rekening tujuan" });
    expect(within(dest).getByText("BCA")).toBeTruthy();
    expect(within(dest).getByText("1234567890")).toBeTruthy();
    expect(within(dest).getByText("PT Trevora Test")).toBeTruthy();
  });

  it("renders large precise amounts exactly", async () => {
    current = { ...SUBMITTED, currency: "USD", amount: "1234567890123456.50", transferred_amount: "1234567890123456.50" };
    mount();
    const transfer = await screen.findByRole("region", { name: "Data transfer" });
    expect(within(transfer).getAllByText("USD 1.234.567.890.123.456,50")).toHaveLength(2);
  });

  it("warns when the transferred amount differs from the amount", async () => {
    current = { ...SUBMITTED, transferred_amount: "1499999" };
    mount();
    const warning = await screen.findByRole("alert");
    expect(warning.textContent).toContain("Nominal transfer tidak sama dengan tagihan");
    expect(warning.textContent).toContain("Rp 1.500.000");
    expect(warning.textContent).toContain("-Rp 1"); // difference, signed
  });

  it("compares exactly: 2^53+1 vs 2^53 is a mismatch, 1500000.00 vs 1500000 is not", async () => {
    current = { ...SUBMITTED, currency: "USD", amount: "9007199254740992", transferred_amount: "9007199254740993" };
    const first = mount();
    expect((await screen.findByRole("alert")).textContent).toContain("Nominal transfer tidak sama");
    first.unmount();
    current = { ...SUBMITTED, currency: "USD", amount: "1500000", transferred_amount: "1500000.00" };
    mount();
    await screen.findByRole("region", { name: "Data transfer" });
    expect(screen.queryByText(/Nominal transfer tidak sama/)).toBeNull();
  });

  it("shows the 404 backend error as an ErrorState", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(failure(404, "PAYMENT_NOT_FOUND")));
    mount();
    expect((await screen.findByRole("alert")).textContent).toContain("Pembayaran tidak ditemukan");
  });

  it("shows an ErrorState on 503 without retrying by itself, and retries once on click (Review Focus 3)", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(failure(503, "BACKEND_UNAVAILABLE")));
    const user = userEvent.setup();
    mount();
    await screen.findByRole("alert");
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fetchMock.mockImplementation(() => Promise.resolve(envelope(current)));
    await user.click(screen.getByRole("button", { name: "Coba lagi" }));
    await screen.findByRole("region", { name: "Data transfer" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("shows the rate-limit message on 429", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(failure(429, "RATE_LIMITED")));
    mount();
    expect((await screen.findByRole("alert")).textContent).toContain("Terlalu banyak permintaan");
  });
});

describe("transfer proof (sensitive)", () => {
  it("shows no image and does not request the proof until the admin clicks", async () => {
    mount();
    await screen.findByRole("region", { name: "Data transfer" });
    expect(document.querySelector("img")).toBeNull();
    expect(document.body.innerHTML).not.toContain("X-Amz-Signature");
    expect(detailGets()).toBe(1);
    // the presigned URL is not kept in the react-query cache either
    expect(JSON.stringify(client.getQueryCache().getAll().map((q) => q.state.data))).not.toContain("X-Amz-Signature");
  });

  it("fetches a fresh URL on click and shows the image; hide removes it", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(await screen.findByRole("button", { name: "Tampilkan bukti transfer" }));
    const img = (await screen.findByAltText("Bukti transfer")) as HTMLImageElement;
    expect(img.getAttribute("src")).toBe(PROOF_URL);
    expect(detailGets()).toBe(2);
    expect(JSON.stringify(client.getQueryCache().getAll().map((q) => q.state.data))).not.toContain("X-Amz-Signature");
    await user.click(screen.getByRole("button", { name: "Sembunyikan" }));
    expect(document.querySelector("img")).toBeNull();
  });

  it("says so when the payment has no proof file", async () => {
    const withoutProof: Record<string, unknown> = { ...SUBMITTED };
    delete withoutProof.proof_url;
    current = withoutProof;
    const user = userEvent.setup();
    mount();
    await user.click(await screen.findByRole("button", { name: "Tampilkan bukti transfer" }));
    expect(await screen.findByText("Bukti transfer tidak tersedia.")).toBeTruthy();
  });
});

describe("approve", () => {
  it("keeps Approve disabled until the checklist box is ticked", async () => {
    const user = userEvent.setup();
    mount();
    const approve = await screen.findByRole("button", { name: "Setujui pembayaran" });
    expect((approve as HTMLButtonElement).disabled).toBe(true);
    await user.click(screen.getByLabelText(CHECK_LABEL));
    expect((approve as HTMLButtonElement).disabled).toBe(false);
    await user.click(screen.getByLabelText(CHECK_LABEL));
    expect((approve as HTMLButtonElement).disabled).toBe(true);
    expect(posts()).toHaveLength(0);
  });

  it("sends exactly one POST on a double click", async () => {
    const user = userEvent.setup();
    postResponse = () => {
      current = PAID_HERE;
      return envelope(PAID_HERE);
    };
    mount();
    await user.click(await screen.findByLabelText(CHECK_LABEL));
    await user.dblClick(screen.getByRole("button", { name: "Setujui pembayaran" }));
    await screen.findByText("Pembayaran disetujui.");
    expect(posts()).toHaveLength(1);
    expect(posts()[0]?.url).toBe(`${DETAIL_URL}/approve`);
  });

  it("sends the trimmed note, and invalidates the detail afterwards", async () => {
    const user = userEvent.setup();
    mount();
    await user.type(await screen.findByLabelText("Catatan (opsional)"), "  cocok dengan mutasi  ");
    await user.click(screen.getByLabelText(CHECK_LABEL));
    current = PAID_HERE;
    await user.click(screen.getByRole("button", { name: "Setujui pembayaran" }));
    await screen.findByText("Pembayaran disetujui.");
    expect(JSON.parse(posts()[0]?.body ?? "{}")).toEqual({ note: "cocok dengan mutasi" });
    await waitFor(() => expect(detailGets()).toBe(2));
  });

  it("rejects a note longer than 500 characters before any request", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(await screen.findByLabelText(CHECK_LABEL));
    await user.click(screen.getByLabelText("Catatan (opsional)"));
    await user.paste("x".repeat(501));
    await user.click(screen.getByRole("button", { name: "Setujui pembayaran" }));
    expect((await screen.findByText("Catatan maksimal 500 karakter.")).getAttribute("role")).toBe("alert");
    expect(posts()).toHaveLength(0);
  });

  it("treats approving an already paid payment (200) as success, not an error", async () => {
    postResponse = () => envelope(PAID_HERE);
    const user = userEvent.setup();
    mount();
    await user.click(await screen.findByLabelText(CHECK_LABEL));
    await user.click(screen.getByRole("button", { name: "Setujui pembayaran" }));
    expect(await screen.findByText("Pembayaran disetujui.")).toBeTruthy();
    expect(screen.queryByText(/sudah diproses/)).toBeNull();
    expect(screen.queryAllByRole("alert")).toHaveLength(0);
  });

  it("maps PAYMENT_NOT_UNDER_REVIEW to an Indonesian message and reloads the payment", async () => {
    postResponse = () => failure(422, "PAYMENT_NOT_UNDER_REVIEW", "Pembayaran ini sudah diproses.");
    const user = userEvent.setup();
    mount();
    await user.click(await screen.findByLabelText(CHECK_LABEL));
    current = { ...SUBMITTED, status: "rejected" };
    await user.click(screen.getByRole("button", { name: "Setujui pembayaran" }));
    expect((await screen.findByText("Pembayaran ini sudah diproses.")).getAttribute("role")).toBe("alert");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Setujui pembayaran" })).toBeNull());
  });

  it("shows a rate-limit error on 429 and does not resend", async () => {
    postResponse = () => failure(429, "RATE_LIMITED");
    const user = userEvent.setup();
    mount();
    await user.click(await screen.findByLabelText(CHECK_LABEL));
    await user.click(screen.getByRole("button", { name: "Setujui pembayaran" }));
    expect((await screen.findByText(/Terlalu banyak permintaan/)).getAttribute("role")).toBe("alert");
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(posts()).toHaveLength(1);
  });
});

describe("reject", () => {
  it("refuses a 2-character reason before any request", async () => {
    const user = userEvent.setup();
    mount();
    await user.type(await screen.findByLabelText("Alasan penolakan"), "ab");
    await user.click(screen.getByRole("button", { name: "Tolak pembayaran" }));
    expect((await screen.findByText("Alasan penolakan minimal 3 karakter.")).getAttribute("role")).toBe("alert");
    expect(screen.queryByRole("button", { name: "Ya, tolak pembayaran" })).toBeNull();
    expect(posts()).toHaveLength(0);
  });

  it("refuses a reason longer than 500 characters", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(await screen.findByLabelText("Alasan penolakan"));
    await user.paste("y".repeat(501));
    await user.click(screen.getByRole("button", { name: "Tolak pembayaran" }));
    expect(await screen.findByText("Alasan penolakan maksimal 500 karakter.")).toBeTruthy();
    expect(posts()).toHaveLength(0);
  });

  it("asks for confirmation, then sends exactly one POST even on a double click", async () => {
    postResponse = () => {
      current = { ...SUBMITTED, status: "rejected" };
      return envelope(current);
    };
    const user = userEvent.setup();
    mount();
    await user.type(await screen.findByLabelText("Alasan penolakan"), "Nominal tidak cocok");
    await user.click(screen.getByRole("button", { name: "Tolak pembayaran" }));
    expect(posts()).toHaveLength(0);
    await user.dblClick(await screen.findByRole("button", { name: "Ya, tolak pembayaran" }));
    await screen.findByText("Pembayaran ditolak.");
    expect(posts()).toHaveLength(1);
    expect(posts()[0]?.url).toBe(`${DETAIL_URL}/reject`);
    expect(JSON.parse(posts()[0]?.body ?? "{}")).toEqual({ reason: "Nominal tidak cocok" });
  });

  it("cancelling the confirmation sends nothing", async () => {
    const user = userEvent.setup();
    mount();
    await user.type(await screen.findByLabelText("Alasan penolakan"), "Nominal tidak cocok");
    await user.click(screen.getByRole("button", { name: "Tolak pembayaran" }));
    await user.click(await screen.findByRole("button", { name: "Batal" }));
    expect(screen.queryByRole("button", { name: "Ya, tolak pembayaran" })).toBeNull();
    expect(posts()).toHaveLength(0);
  });
});

describe("refund", () => {
  async function fillRefund(user: ReturnType<typeof userEvent.setup>, over: Partial<Record<string, string>> = {}): Promise<void> {
    const v = { percent: "50", reason: "Itikad baik", bank: "BCA", number: "5551234", holder: "Siti Aminah", swift: "", ...over };
    await user.clear(screen.getByLabelText("Persentase refund (%)"));
    if (v.percent) await user.type(screen.getByLabelText("Persentase refund (%)"), v.percent);
    if (v.reason) await user.type(screen.getByLabelText("Alasan refund"), v.reason);
    if (v.bank) await user.type(screen.getByLabelText("Nama bank tujuan"), v.bank);
    if (v.number) await user.type(screen.getByLabelText("Nomor rekening tujuan"), v.number);
    if (v.holder) await user.type(screen.getByLabelText("Nama pemilik rekening tujuan"), v.holder);
    if (v.swift) await user.type(screen.getByLabelText("Kode SWIFT (opsional)"), v.swift);
  }

  it("is offered only for paid and partially_refunded payments", async () => {
    for (const status of ["submitted", "rejected", "refunded"]) {
      current = { ...SUBMITTED, status };
      const view = mount();
      await screen.findByRole("region", { name: "Data transfer" });
      expect(screen.queryByRole("button", { name: "Ajukan refund" })).toBeNull();
      view.unmount();
    }
    for (const status of ["paid", "partially_refunded"]) {
      current = { ...SUBMITTED, status };
      const view = mount();
      expect(await screen.findByRole("button", { name: "Ajukan refund" })).toBeTruthy();
      view.unmount();
    }
  });

  it.each([["0"], ["101"], ["12.5"], ["abc"], [""]])("refuses percent %j before any request", async (percent) => {
    current = PAID_HERE;
    const user = userEvent.setup();
    mount();
    await screen.findByRole("button", { name: "Ajukan refund" });
    await fillRefund(user, { percent });
    await user.click(screen.getByRole("button", { name: "Ajukan refund" }));
    expect((await screen.findByText(/Persentase refund harus bilangan bulat 1-100/)).getAttribute("role")).toBe("alert");
    expect(posts()).toHaveLength(0);
  });

  it("requires the refund account", async () => {
    current = PAID_HERE;
    const user = userEvent.setup();
    mount();
    await screen.findByRole("button", { name: "Ajukan refund" });
    await fillRefund(user, { number: "" });
    await user.click(screen.getByRole("button", { name: "Ajukan refund" }));
    expect(await screen.findByText("Nomor rekening tujuan wajib diisi.")).toBeTruthy();
    expect(posts()).toHaveLength(0);
  });

  it("confirms first, then sends one POST with the documented body", async () => {
    current = PAID_HERE;
    postResponse = () => envelope({ requested: true });
    const user = userEvent.setup();
    mount();
    await screen.findByRole("button", { name: "Ajukan refund" });
    await fillRefund(user, { swift: "CENAIDJA" });
    await user.click(screen.getByRole("button", { name: "Ajukan refund" }));
    expect(posts()).toHaveLength(0);
    await user.dblClick(await screen.findByRole("button", { name: "Ya, ajukan refund" }));
    await screen.findByText("Permintaan refund dibuat.");
    expect(posts()).toHaveLength(1);
    expect(posts()[0]?.url).toBe(`${DETAIL_URL}/refund`);
    expect(JSON.parse(posts()[0]?.body ?? "{}")).toEqual({
      percent: 50,
      reason: "Itikad baik",
      refund_account: { bank_name: "BCA", account_number: "5551234", account_holder: "Siti Aminah", swift_code: "CENAIDJA" },
    });
  });

  it("maps PAYMENT_NOT_REFUNDABLE to an Indonesian message", async () => {
    current = PAID_HERE;
    postResponse = () => failure(422, "PAYMENT_NOT_REFUNDABLE");
    const user = userEvent.setup();
    mount();
    await screen.findByRole("button", { name: "Ajukan refund" });
    await fillRefund(user);
    await user.click(screen.getByRole("button", { name: "Ajukan refund" }));
    await user.click(await screen.findByRole("button", { name: "Ya, ajukan refund" }));
    expect((await screen.findByText("Hanya pembayaran berstatus paid yang dapat direfund.")).getAttribute("role")).toBe("alert");
  });
});

describe("permissions", () => {
  it("lets a payments.read-only admin (support) see the data but no action", async () => {
    granted = ["payments.read"];
    current = PAID_HERE;
    mount();
    await screen.findByRole("region", { name: "Data transfer" });
    expect(screen.getByRole("button", { name: "Tampilkan bukti transfer" })).toBeTruthy();
    for (const name of [/Setujui/, /Tolak/, /refund/i]) expect(screen.queryByRole("button", { name })).toBeNull();
    expect(screen.queryByLabelText(CHECK_LABEL)).toBeNull();
    cleanup();
    current = SUBMITTED;
    mount();
    await screen.findByRole("region", { name: "Data transfer" });
    for (const name of [/Setujui/, /Tolak/, /refund/i]) expect(screen.queryByRole("button", { name })).toBeNull();
  });

  it("shows the actions to finance (payments.write)", async () => {
    mount();
    expect(await screen.findByRole("button", { name: "Setujui pembayaran" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tolak pembayaran" })).toBeTruthy();
  });
});

describe("status display", () => {
  it("shows an already reviewed payment with its review facts and no review form", async () => {
    current = { ...PAID_HERE, review_note: "Sesuai mutasi" };
    mount();
    await screen.findByRole("region", { name: "Data transfer" });
    expect(screen.getByText("Sesuai mutasi")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Setujui pembayaran" })).toBeNull();
    expect(screen.getByText("Rp 150.000")).toBeTruthy(); // commission
  });
});

describe("confirmation reflects exactly what is on screen", () => {
  it("reject: editing the reason closes the confirmation, nothing is sent, re-confirming sends the NEW reason", async () => {
    postResponse = () => {
      current = { ...SUBMITTED, status: "rejected" };
      return envelope(current);
    };
    const user = userEvent.setup();
    mount();
    const reason = await screen.findByLabelText("Alasan penolakan");
    await user.type(reason, "Alasan lama");
    await user.click(screen.getByRole("button", { name: "Tolak pembayaran" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain("Alasan lama");
    await user.type(reason, " dan baru");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.queryByRole("button", { name: "Ya, tolak pembayaran" })).toBeNull();
    expect(posts()).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Tolak pembayaran" }));
    expect((await screen.findByRole("alertdialog")).textContent).toContain("Alasan lama dan baru");
    await user.click(screen.getByRole("button", { name: "Ya, tolak pembayaran" }));
    await screen.findByText("Pembayaran ditolak.");
    expect(posts()).toHaveLength(1);
    expect(JSON.parse(posts()[0]?.body ?? "{}")).toEqual({ reason: "Alasan lama dan baru" });
  });

  type User = ReturnType<typeof userEvent.setup>;
  type SentRefund = { percent: number; reason: string; refund_account: { bank_name: string; account_number: string; account_holder: string } };
  const EDITS: Array<[string, (user: User) => Promise<void>, string, (body: SentRefund) => unknown, unknown]> = [
    [
      "account number",
      (user) => user.type(screen.getByLabelText("Nomor rekening tujuan"), "9"),
      "55512349",
      (b) => b.refund_account.account_number,
      "55512349",
    ],
    [
      "percent",
      async (user) => {
        await user.clear(screen.getByLabelText("Persentase refund (%)"));
        await user.type(screen.getByLabelText("Persentase refund (%)"), "25");
      },
      "25%",
      (b) => b.percent,
      25,
    ],
    [
      "reason",
      (user) => user.type(screen.getByLabelText("Alasan refund"), " baru"),
      "Itikad baik baru",
      (b) => b.reason,
      "Itikad baik baru",
    ],
    ["bank", (user) => user.type(screen.getByLabelText("Nama bank tujuan"), "X"), "BCAX", (b) => b.refund_account.bank_name, "BCAX"],
    [
      "holder",
      (user) => user.type(screen.getByLabelText("Nama pemilik rekening tujuan"), "X"),
      "Siti AminahX",
      (b) => b.refund_account.account_holder,
      "Siti AminahX",
    ],
  ];
  it.each(EDITS)("refund: editing the %s closes the confirmation and the NEW value is what is sent", async (_name, edit, shown, pick, expected) => {
    current = PAID_HERE;
    postResponse = () => envelope({ requested: true });
    const user = userEvent.setup();
    mount();
    await screen.findByRole("button", { name: "Ajukan refund" });
    await user.type(screen.getByLabelText("Persentase refund (%)"), "50");
    await user.type(screen.getByLabelText("Alasan refund"), "Itikad baik");
    await user.type(screen.getByLabelText("Nama bank tujuan"), "BCA");
    await user.type(screen.getByLabelText("Nomor rekening tujuan"), "5551234");
    await user.type(screen.getByLabelText("Nama pemilik rekening tujuan"), "Siti Aminah");
    await user.type(screen.getByLabelText("Kode SWIFT (opsional)"), "CENAIDJA");
    await user.click(screen.getByRole("button", { name: "Ajukan refund" }));
    const first = (await screen.findByRole("alertdialog")).textContent ?? "";
    for (const text of ["50%", "BCA", "Siti Aminah", "5551234", "CENAIDJA", "Itikad baik"]) expect(first).toContain(text);
    await edit(user);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(posts()).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Ajukan refund" }));
    expect((await screen.findByRole("alertdialog")).textContent).toContain(shown);
    await user.click(screen.getByRole("button", { name: "Ya, ajukan refund" }));
    await screen.findByText("Permintaan refund dibuat.");
    expect(posts()).toHaveLength(1);
    expect(pick(JSON.parse(posts()[0]?.body ?? "{}") as SentRefund)).toBe(expected);
  });
});

describe("ruling 18", () => {
  it("hides commission rows for a rejected payment whose commission fields are zero", async () => {
    current = { ...SUBMITTED, status: "rejected", reviewed_at: "2026-12-09T03:00:00Z", review_note: "Buram", commission_rate: "0", commission_amount: "0", payout_amount: "0" };
    mount();
    await screen.findByText("Buram");
    for (const label of ["Komisi", "Jumlah komisi", "Untuk tour guide"]) expect(screen.queryByText(label)).toBeNull();
  });

  it("invalidates the refunds area after a successful direct refund", async () => {
    current = PAID_HERE;
    postResponse = () => envelope({ requested: true });
    const user = userEvent.setup();
    mount();
    client.setQueryData(["admin", "refunds", "list"], { items: [] });
    await screen.findByRole("button", { name: "Ajukan refund" });
    await user.type(screen.getByLabelText("Persentase refund (%)"), "10");
    await user.type(screen.getByLabelText("Alasan refund"), "Itikad baik");
    await user.type(screen.getByLabelText("Nama bank tujuan"), "BCA");
    await user.type(screen.getByLabelText("Nomor rekening tujuan"), "5551234");
    await user.type(screen.getByLabelText("Nama pemilik rekening tujuan"), "Siti Aminah");
    await user.click(screen.getByRole("button", { name: "Ajukan refund" }));
    await user.click(await screen.findByRole("button", { name: "Ya, ajukan refund" }));
    await screen.findByText("Permintaan refund dibuat.");
    expect(client.getQueryState(["admin", "refunds", "list"])?.isInvalidated).toBe(true);
  });
});

describe("mismatch alert is an approval prompt", () => {
  const MISMATCH = { amount: "1500000", transferred_amount: "1499999" };

  it("shows for a submitted payment", async () => {
    current = { ...SUBMITTED, ...MISMATCH };
    mount();
    expect((await screen.findByRole("alert")).textContent).toContain("sebelum menyetujui");
  });

  it.each([["rejected"], ["paid"], ["refunded"], ["partially_refunded"]])(
    "is gone for a %s payment, but both amounts are still shown",
    async (status) => {
      current = { ...SUBMITTED, ...MISMATCH, status };
      mount();
      const transfer = await screen.findByRole("region", { name: "Data transfer" });
      expect(within(transfer).getByText("Rp 1.500.000")).toBeTruthy();
      expect(within(transfer).getByText("Rp 1.499.999")).toBeTruthy();
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.queryByText(/sebelum menyetujui/)).toBeNull();
    },
  );
});
