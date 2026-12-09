// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let search = "";
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(search),
  useRouter: () => ({ replace }),
  usePathname: () => "/payments",
}));

import { PaymentsPage } from "./payments-page";
import { envelope, failure, PAID, PROOF_URL, SUBMITTED } from "./test-fixtures";
import { paymentSchema } from "./schemas";

const fetchMock = vi.fn<typeof fetch>();
let listResponse: () => Response;

function mount(): ReturnType<typeof render> {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <PaymentsPage />
    </QueryClientProvider>,
  );
}

function listCalls(): string[] {
  return fetchMock.mock.calls.map(([url]) => String(url)).filter((url) => url.startsWith("/api/bff/admin/payments"));
}

beforeEach(() => {
  search = "";
  replace.mockReset();
  listResponse = () => envelope([SUBMITTED], { page: 1, per_page: 20, total: 1 });
  fetchMock.mockReset();
  fetchMock.mockImplementation(() => Promise.resolve(listResponse()));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("paymentSchema", () => {
  it("accepts the real backend shape and drops the presigned proof_url", () => {
    const parsed = paymentSchema.parse(SUBMITTED);
    expect(parsed.amount).toBe("1500000");
    expect("proof_url" in parsed).toBe(false);
  });
  it("accepts a payment without bank_account and without commission fields (traveller-style view)", () => {
    const rest: Record<string, unknown> = { ...SUBMITTED };
    delete rest.bank_account;
    delete rest.commission_rate;
    expect(paymentSchema.safeParse(rest).success).toBe(true);
  });
  it("rejects an amount that is a JS number", () => {
    expect(paymentSchema.safeParse({ ...SUBMITTED, amount: 1500000 }).success).toBe(false);
  });
});

describe("<PaymentsPage> filters from the URL", () => {
  it("uses ?status=submitted, says the queue is oldest first and keeps the server order", async () => {
    search = "status=submitted";
    const second = { ...SUBMITTED, id: "second-id", sender_name: "Budi Santoso", submitted_at: "2026-12-09T05:00:00Z" };
    listResponse = () => envelope([SUBMITTED, second], { page: 1, per_page: 20, total: 2 });
    mount();
    await screen.findByText("Siti Aminah");
    expect(listCalls()[0]).toContain("status=submitted");
    expect(screen.getByText(/diurutkan dari yang paling lama menunggu/i)).toBeTruthy();
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(rows[0]?.textContent).toContain("Siti Aminah");
    expect(rows[1]?.textContent).toContain("Budi Santoso");
    expect((screen.getByLabelText("Status") as HTMLSelectElement).value).toBe("submitted");
  });

  it("does not show the queue note for other statuses", async () => {
    search = "status=paid";
    listResponse = () => envelope([PAID], { page: 1, per_page: 20, total: 1 });
    mount();
    await screen.findByText("Siti Aminah");
    expect(screen.queryByText(/paling lama menunggu/i)).toBeNull();
    expect(listCalls()[0]).toContain("status=paid");
  });

  it("passes date_from and date_to, and ignores an unknown status or a malformed date", async () => {
    search = "status=hacked&date_from=2026-12-01&date_to=oops";
    mount();
    await screen.findByText("Siti Aminah");
    const url = listCalls()[0] ?? "";
    expect(url).toContain("date_from=2026-12-01");
    expect(url).not.toContain("date_to");
    expect(url).not.toContain("status=");
  });

  it("writes the chosen filters back to the URL", async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByText("Siti Aminah");
    await user.selectOptions(screen.getByLabelText("Status"), "paid");
    await user.type(screen.getByLabelText("Dari tanggal"), "2026-12-01");
    await user.click(screen.getByRole("button", { name: "Terapkan" }));
    expect(replace).toHaveBeenCalledWith("/payments?status=paid&date_from=2026-12-01");
  });

  it("goes to the next page through the URL", async () => {
    search = "status=submitted";
    listResponse = () => envelope([SUBMITTED], { page: 1, per_page: 20, total: 45 });
    const user = userEvent.setup();
    mount();
    await screen.findByText("Siti Aminah");
    await user.click(screen.getByRole("button", { name: "Berikutnya" }));
    expect(replace).toHaveBeenCalledWith("/payments?status=submitted&page=2");
  });
});

describe("<PaymentsPage> content", () => {
  it("renders huge, precise amounts exactly and each currency with its own symbol", async () => {
    listResponse = () =>
      envelope(
        [
          { ...SUBMITTED, amount: "1234567890123456.50", transferred_amount: "9007199254740993", currency: "USD" },
          { ...SUBMITTED, id: "idr-row", amount: "1500000" },
        ],
        { page: 1, per_page: 20, total: 2 },
      );
    mount();
    expect(await screen.findByText("USD 1.234.567.890.123.456,50")).toBeTruthy();
    expect(screen.getByText("USD 9.007.199.254.740.993,00")).toBeTruthy();
    expect(screen.getAllByText("Rp 1.500.000").length).toBeGreaterThan(0);
  });

  it("links each row to its detail page", async () => {
    mount();
    await screen.findByText("Siti Aminah");
    expect(screen.getByRole("link", { name: "Lihat detail" }).getAttribute("href")).toBe(`/payments/${SUBMITTED.id}`);
  });

  it("never renders an image or requests a proof, even though the list rows carry a presigned URL", async () => {
    mount();
    await screen.findByText("Siti Aminah");
    expect(document.querySelector("img")).toBeNull();
    expect(document.body.innerHTML).not.toContain("X-Amz-Signature");
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes(PROOF_URL))).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("shows an empty message", async () => {
    listResponse = () => envelope([], { page: 1, per_page: 20, total: 0 });
    mount();
    expect(await screen.findByText("Tidak ada pembayaran.")).toBeTruthy();
  });
});

describe("<PaymentsPage> errors (Review Focus 3)", () => {
  it("shows an ErrorState on 503 without retrying on its own, and retries exactly once on click", async () => {
    listResponse = () => failure(503, "BACKEND_UNAVAILABLE");
    const user = userEvent.setup();
    mount();
    expect(await screen.findByRole("alert")).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    listResponse = () => envelope([SUBMITTED], { page: 1, per_page: 20, total: 1 });
    await user.click(screen.getByRole("button", { name: "Coba lagi" }));
    await screen.findByText("Siti Aminah");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("shows the rate-limit message on 429 and sends no extra request", async () => {
    listResponse = () => failure(429, "RATE_LIMITED");
    mount();
    expect((await screen.findByRole("alert")).textContent).toContain("Terlalu banyak permintaan");
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("keeps the rows on screen when a later refetch fails (data before error)", async () => {
    const user = userEvent.setup();
    search = "status=submitted";
    listResponse = () => envelope([SUBMITTED], { page: 1, per_page: 20, total: 45 });
    mount();
    await screen.findByText("Siti Aminah");
    listResponse = () => failure(503, "BACKEND_UNAVAILABLE");
    await user.click(screen.getByRole("button", { name: "Berikutnya" })); // replace is mocked: URL unchanged
    await user.click(screen.getByRole("button", { name: "Muat ulang" }));
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(screen.getByText("Siti Aminah")).toBeTruthy();
  });
});
