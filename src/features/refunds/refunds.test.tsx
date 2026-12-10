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

import { RefundsPage } from "./refunds-page";
import { REFUNDS_KEY } from "./queries";
import { refundSchema } from "./schemas";

// Shape of GET /admin/refunds rows: payment.RefundView = RefundRow (flattened) + destination_account
// (DECRYPTED) + account_provided + proof_url (omitempty). Decimals are strings.
function backendRefund(over: Record<string, unknown>): Record<string, unknown> {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    payment_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    booking_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    amount: "1500000",
    currency: "IDR",
    percent: "100",
    policy_tier: "tier_100",
    reason: "booking_cancelled",
    initiated_by_user_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    status: "pending",
    reference: null,
    completed_by: null,
    completed_at: null,
    created_at: "2026-12-01T03:00:00Z",
    updated_at: "2026-12-01T03:00:00Z",
    destination_account: { bank_name: "BCA", account_number: "1234567890", account_holder: "Budi Santoso" },
    account_provided: true,
    ...over,
  };
}
const REFUND_A = backendRefund({});
const REFUND_B = backendRefund({
  id: "22222222-2222-4222-8222-222222222222",
  amount: "250.50",
  currency: "USD",
  destination_account: { bank_name: "BNI", account_number: "9988776655", account_holder: "Siti Aminah", swift_code: "BNINIDJA" },
});
const REFUND_NO_ACCOUNT = backendRefund({
  id: "33333333-3333-4333-8333-333333333333",
  destination_account: null,
  account_provided: false,
});
const REFUND_DONE = backendRefund({
  id: "44444444-4444-4444-8444-444444444444",
  status: "completed",
  reference: "TRF-0001",
  completed_at: "2026-12-02T03:00:00Z",
  proof_url: "http://localhost:9000/trevora/private/refund-proofs/x/y.png?X-Amz-Signature=abc",
});

const A_ID = String(REFUND_A.id);
const B_ID = String(REFUND_B.id);
const SECRET_TEXTS = ["1234567890", "Budi Santoso", "9988776655", "Siti Aminah", "BNINIDJA"];

type Call = { method: string; path: string; body: unknown };
let calls: Call[] = [];
let listRows: Record<string, unknown>[];
let listResponse: (() => Response) | null;
let completeResponse: (() => Response) | null;
let putResponse: () => Response | Promise<Response>;
const fetchMock = vi.fn<typeof fetch>();

function failure(status: number, code: string, message = "x"): Response {
  return Response.json({ success: false, error: { code, message, details: null } }, { status });
}

beforeEach(() => {
  granted = ["refunds.write"];
  searchParams = new URLSearchParams("status=pending");
  calls = [];
  listRows = [REFUND_A, REFUND_B, REFUND_NO_ACCOUNT];
  listResponse = null;
  completeResponse = null;
  putResponse = () => new Response(null, { status: 200 });
  fetchMock.mockReset();
  fetchMock.mockImplementation((input, init) => {
    const path = String(input);
    const method = init?.method ?? "GET";
    const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : init?.body;
    calls.push({ method, path, body });
    if (method === "GET" && path.startsWith("/api/bff/admin/refunds")) {
      return Promise.resolve(
        listResponse?.() ??
          Response.json({ success: true, data: listRows, meta: { page: 1, per_page: 20, total: listRows.length } }),
      );
    }
    if (method === "POST" && /\/api\/bff\/admin\/refunds\/[^/]+\/complete$/.test(path)) {
      return Promise.resolve(
        completeResponse?.() ?? Response.json({ success: true, data: { ...REFUND_A, status: "completed" } }),
      );
    }
    if (method === "POST" && path === "/api/bff/uploads/presign") {
      return Promise.resolve(
        Response.json({
          success: true,
          data: {
            file_key: "private/refund-proofs/admin-1/abc.png",
            upload_url: "http://localhost:9000/trevora/private/refund-proofs/admin-1/abc.png?sig=1",
            method: "PUT",
            headers: { "Content-Type": "image/png", "Content-Length": "5" },
            expires_at: "2026-12-09T10:10:00Z",
          },
        }),
      );
    }
    if (method === "PUT" && path.startsWith("http://localhost:9000/")) return Promise.resolve(putResponse());
    return Promise.resolve(failure(404, "ROUTE_NOT_FOUND"));
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mount(client = new QueryClient({ defaultOptions: { queries: { retry: false } } })): {
  client: QueryClient;
  unmount: () => void;
} {
  const view = render(
    <QueryClientProvider client={client}>
      <RefundsPage />
    </QueryClientProvider>,
  );
  return { client, unmount: view.unmount };
}

const listCalls = (): Call[] => calls.filter((c) => c.method === "GET" && c.path.startsWith("/api/bff/admin/refunds"));
const postCalls = (suffix: string): Call[] => calls.filter((c) => c.method === "POST" && c.path.endsWith(suffix));

function pageText(): string {
  return document.body.textContent ?? "";
}

async function openDetail(id: string): Promise<void> {
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: `Detail refund ${id}` }));
}

describe("refundSchema", () => {
  it("accepts the backend shape and keeps destination account and proof url out of the parsed row", () => {
    const parsed = refundSchema.parse(REFUND_DONE);
    expect(parsed.account_provided).toBe(true);
    expect(parsed.has_proof).toBe(true);
    const dump = JSON.stringify(parsed);
    for (const text of ["1234567890", "Budi Santoso", "BCA", "X-Amz-Signature"]) expect(dump).not.toContain(text);
    expect(parsed.reveal().account?.account_number).toBe("1234567890");
  });
  it("accepts a refund without account", () => {
    const parsed = refundSchema.parse(REFUND_NO_ACCOUNT);
    expect(parsed.account_provided).toBe(false);
    expect(parsed.reveal().account).toBeNull();
  });
  it("rejects a row with a missing field", () => {
    const { amount: _amount, ...rest } = REFUND_A;
    void _amount;
    expect(refundSchema.safeParse(rest).success).toBe(false);
  });
});

describe("<RefundsPage> list", () => {
  it("reads the initial status from the URL and requests it", async () => {
    searchParams = new URLSearchParams("status=completed");
    mount();
    await screen.findByRole("table");
    expect(listCalls()[0]?.path).toContain("status=completed");
  });

  it("defaults to pending when the URL has no status and ignores unknown values", async () => {
    searchParams = new URLSearchParams("status=hacked");
    mount();
    await screen.findByRole("table");
    expect(listCalls()[0]?.path).toContain("status=pending");
  });

  it("shows only whether an account was provided and never renders account fields", async () => {
    mount();
    const table = await screen.findByRole("table", { name: "Daftar refund" });
    expect(within(table).getAllByText("Ada")).toHaveLength(2);
    expect(within(table).getByText("Belum diisi")).toBeTruthy();
    for (const secret of SECRET_TEXTS) expect(pageText()).not.toContain(secret);
    expect(pageText()).not.toContain("BCA");
    // amounts are per currency, never summed
    expect(within(table).getAllByText("Rp 1.500.000")).toHaveLength(2);
    expect(within(table).getByText("USD 250,50")).toBeTruthy();
    expect(listCalls()).toHaveLength(1);
  });

  it("uses sensitive query options (no cache lingering) and does not poll", async () => {
    const { client } = mount();
    await screen.findByRole("table");
    const query = client.getQueryCache().findAll({ queryKey: REFUNDS_KEY })[0];
    expect(query?.options.gcTime).toBe(0);
    const observed = query?.observers[0]?.options;
    expect(observed?.staleTime).toBe(0);
    expect(observed?.refetchInterval).toBeFalsy();
  });

  it("reveals the account only after a click, from the row already fetched (no extra request)", async () => {
    const user = userEvent.setup();
    mount();
    await openDetail(A_ID);
    for (const secret of SECRET_TEXTS) expect(pageText()).not.toContain(secret);
    expect(listCalls()).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "Tampilkan rekening tujuan" }));
    expect(await screen.findByText("1234567890")).toBeTruthy();
    expect(screen.getByText("Budi Santoso")).toBeTruthy();
    expect(calls).toHaveLength(1); // still only the list request
  });

  it("hides a revealed account when another refund is selected (resetKey)", async () => {
    const user = userEvent.setup();
    mount();
    await openDetail(A_ID);
    await user.click(screen.getByRole("button", { name: "Tampilkan rekening tujuan" }));
    expect(await screen.findByText("1234567890")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: `Detail refund ${B_ID}` }));
    expect(screen.queryByText("1234567890")).toBeNull();
    expect(screen.queryByText("9988776655")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Tampilkan rekening tujuan" }));
    expect(await screen.findByText("9988776655")).toBeTruthy();
    expect(screen.queryByText("1234567890")).toBeNull();
    expect(screen.getByText("BNINIDJA")).toBeTruthy();
  });

  it("offers the proof of a completed refund only behind a click", async () => {
    searchParams = new URLSearchParams("status=completed");
    listRows = [REFUND_DONE];
    const user = userEvent.setup();
    mount();
    await openDetail(String(REFUND_DONE.id));
    expect(document.querySelector("a[href*='X-Amz-Signature']")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Tampilkan bukti transfer" }));
    const link = await screen.findByRole("link", { name: /Buka bukti transfer/ });
    expect(link.getAttribute("rel")).toContain("noopener");
    expect(screen.queryByRole("form", { name: "Selesaikan refund" })).toBeNull();
  });

  it("shows no complete form for a refund without account", async () => {
    mount();
    await openDetail(String(REFUND_NO_ACCOUNT.id));
    expect(screen.queryByLabelText("Nomor referensi transfer")).toBeNull();
    expect(screen.getByText(/belum mengisi rekening/i)).toBeTruthy();
  });

  it("hides the complete form without refunds.write", async () => {
    granted = [];
    mount();
    await openDetail(A_ID);
    expect(screen.queryByLabelText("Nomor referensi transfer")).toBeNull();
  });

  it("429 shows an error once without retry loops", async () => {
    listResponse = () => failure(429, "RATE_LIMITED");
    mount(makeQueryClient());
    expect((await screen.findByRole("alert")).textContent).toContain("Terlalu banyak permintaan");
    await new Promise((r) => setTimeout(r, 50));
    expect(listCalls()).toHaveLength(1);
  });

  it("503 shows the error state and Coba lagi sends exactly one new request", async () => {
    listResponse = () => failure(503, "BACKEND_UNAVAILABLE");
    const user = userEvent.setup();
    mount();
    await screen.findByRole("alert");
    expect(listCalls()).toHaveLength(1);
    listResponse = null;
    await user.click(screen.getByRole("button", { name: "Coba lagi" }));
    await screen.findByRole("table");
    expect(listCalls()).toHaveLength(2);
  });

  it("changing the status filter requests that status", async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Status"), "completed");
    await waitFor(() => expect(listCalls().some((c) => c.path.includes("status=completed"))).toBe(true));
  });
});

describe("complete refund", () => {
  it("double click sends exactly one POST with the trimmed reference and no proof", async () => {
    const user = userEvent.setup();
    mount();
    await openDetail(A_ID);
    await user.type(screen.getByLabelText("Nomor referensi transfer"), "  TRF-001 ");
    await user.dblClick(screen.getByRole("button", { name: "Tandai sudah ditransfer" }));
    await screen.findByText("Refund berhasil diselesaikan.");
    const posts = postCalls("/complete");
    expect(posts).toHaveLength(1);
    expect(posts[0]?.path).toBe(`/api/bff/admin/refunds/${A_ID}/complete`);
    expect(posts[0]?.body).toEqual({ reference: "TRF-001" });
    expect(postCalls("/uploads/presign")).toHaveLength(0);
    // the list is reloaded after completing
    await waitFor(() => expect(listCalls().length).toBeGreaterThanOrEqual(2));
  });

  it("after completing also invalidates the overview and payments caches", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const keys = [["admin", "overview"], ["admin", "payments", "list", {}]] as const;
    keys.forEach((key) => client.setQueryData(key, { seeded: true }));
    const user = userEvent.setup();
    mount(client);
    await openDetail(A_ID);
    await user.type(screen.getByLabelText("Nomor referensi transfer"), "TRF-9");
    expect(keys.map((key) => client.getQueryState(key)?.isInvalidated)).toEqual([false, false]);
    await user.click(screen.getByRole("button", { name: "Tandai sudah ditransfer" }));
    await screen.findByText("Refund berhasil diselesaikan.");
    expect(keys.map((key) => client.getQueryState(key)?.isInvalidated)).toEqual([true, true]);
  });

  it("rejects an empty reference before any request", async () => {
    const user = userEvent.setup();
    mount();
    await openDetail(A_ID);
    await user.click(screen.getByRole("button", { name: "Tandai sudah ditransfer" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Nomor referensi wajib diisi");
    await user.type(screen.getByLabelText("Nomor referensi transfer"), "   ");
    await user.click(screen.getByRole("button", { name: "Tandai sudah ditransfer" }));
    expect(postCalls("/complete")).toHaveLength(0);
  });

  it("rejects a reference over 100 characters before any request", async () => {
    const user = userEvent.setup();
    mount();
    await openDetail(A_ID);
    fireEvent.change(screen.getByLabelText("Nomor referensi transfer"), { target: { value: "x".repeat(101) } });
    await user.click(screen.getByRole("button", { name: "Tandai sudah ditransfer" }));
    expect((await screen.findByRole("alert")).textContent).toContain("100");
    expect(postCalls("/complete")).toHaveLength(0);
  });

  it.each([
    ["REFUND_ACCOUNT_MISSING", "Traveller belum mengisi rekening tujuan refund."],
    ["REFUND_NOT_PENDING", "Refund ini sudah diproses."],
  ])("maps %s to its message", async (code, message) => {
    completeResponse = () => failure(422, code, "raw backend text");
    const user = userEvent.setup();
    mount();
    await openDetail(A_ID);
    await user.type(screen.getByLabelText("Nomor referensi transfer"), "TRF-9");
    await user.click(screen.getByRole("button", { name: "Tandai sudah ditransfer" }));
    expect((await screen.findByRole("alert")).textContent).toContain(message);
  });
});

describe("transfer proof upload", () => {
  const user = (): ReturnType<typeof userEvent.setup> => userEvent.setup({ applyAccept: false });

  function fileOf(name: string, type: string, size = 5): File {
    const file = new File(["12345"], name, { type });
    if (size !== 5) Object.defineProperty(file, "size", { value: size });
    return file;
  }

  it("rejects an unsupported type before presigning", async () => {
    const u = user();
    mount();
    await openDetail(A_ID);
    await u.upload(screen.getByLabelText(/Bukti transfer/), fileOf("a.txt", "text/plain"));
    expect((await screen.findByRole("alert")).textContent).toContain("Tipe file tidak didukung");
    await u.type(screen.getByLabelText("Nomor referensi transfer"), "TRF-1");
    await u.click(screen.getByRole("button", { name: "Tandai sudah ditransfer" }));
    expect(postCalls("/uploads/presign")).toHaveLength(0);
    // the invalid file was dropped, so the refund completes without proof
    expect(postCalls("/complete")).toHaveLength(1);
    expect(postCalls("/complete")[0]?.body).toEqual({ reference: "TRF-1" });
  });

  it("rejects a file over 10 MB before presigning", async () => {
    const u = user();
    mount();
    await openDetail(A_ID);
    await u.upload(screen.getByLabelText(/Bukti transfer/), fileOf("big.png", "image/png", 10 * 1024 * 1024 + 1));
    expect((await screen.findByRole("alert")).textContent).toContain("10 MB");
    expect(postCalls("/uploads/presign")).toHaveLength(0);
  });

  it("presigns, PUTs the file straight to storage, then completes with the file key", async () => {
    const u = user();
    mount();
    await openDetail(A_ID);
    await u.upload(screen.getByLabelText(/Bukti transfer/), fileOf("bukti.png", "image/png"));
    await u.type(screen.getByLabelText("Nomor referensi transfer"), "TRF-2");
    await u.dblClick(screen.getByRole("button", { name: "Tandai sudah ditransfer" }));
    await screen.findByText("Refund berhasil diselesaikan.");

    const presigns = postCalls("/uploads/presign");
    expect(presigns).toHaveLength(1);
    expect(presigns[0]?.body).toEqual({ purpose: "refund_proof", content_type: "image/png", size_bytes: 5 });
    const puts = calls.filter((c) => c.method === "PUT");
    expect(puts).toHaveLength(1);
    expect(puts[0]?.path).toBe("http://localhost:9000/trevora/private/refund-proofs/admin-1/abc.png?sig=1");
    const putInit = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT")?.[1];
    expect(putInit?.credentials).toBe("omit");
    expect(new Headers(putInit?.headers).get("content-type")).toBe("image/png");
    expect(postCalls("/complete")).toHaveLength(1);
    expect(postCalls("/complete")[0]?.body).toEqual({
      reference: "TRF-2",
      proof_file_key: "private/refund-proofs/admin-1/abc.png",
    });
    const order = calls.map((c) => c.method + (c.path.endsWith("/presign") ? "presign" : c.path.endsWith("/complete") ? "complete" : ""));
    expect(order.indexOf("POSTpresign")).toBeLessThan(order.indexOf("PUT"));
    expect(order.indexOf("PUT")).toBeLessThan(order.indexOf("POSTcomplete"));
  });

  it("explains a failed storage upload and still allows completing without proof", async () => {
    putResponse = () => {
      throw new TypeError("Failed to fetch"); // e.g. no CORS on local storage
    };
    const u = user();
    mount();
    await openDetail(A_ID);
    await u.upload(screen.getByLabelText(/Bukti transfer/), fileOf("bukti.png", "image/png"));
    await u.type(screen.getByLabelText("Nomor referensi transfer"), "TRF-3");
    await u.click(screen.getByRole("button", { name: "Tandai sudah ditransfer" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Gagal mengunggah bukti");
    expect(postCalls("/complete")).toHaveLength(0);

    await u.click(screen.getByRole("button", { name: "Hapus file bukti" }));
    await u.click(screen.getByRole("button", { name: "Tandai sudah ditransfer" }));
    await screen.findByText("Refund berhasil diselesaikan.");
    expect(postCalls("/complete")).toHaveLength(1);
    expect(postCalls("/complete")[0]?.body).toEqual({ reference: "TRF-3" });
  });

  it("reuses an uploaded proof when completing is retried after a backend error", async () => {
    completeResponse = () => failure(500, "INTERNAL_ERROR");
    const u = user();
    mount();
    await openDetail(A_ID);
    await u.upload(screen.getByLabelText(/Bukti transfer/), fileOf("bukti.png", "image/png"));
    await u.type(screen.getByLabelText("Nomor referensi transfer"), "TRF-4");
    await u.click(screen.getByRole("button", { name: "Tandai sudah ditransfer" }));
    await screen.findByRole("alert");
    completeResponse = null;
    await u.click(screen.getByRole("button", { name: "Tandai sudah ditransfer" }));
    await screen.findByText("Refund berhasil diselesaikan.");
    expect(postCalls("/uploads/presign")).toHaveLength(1);
    expect(calls.filter((c) => c.method === "PUT")).toHaveLength(1);
    expect(postCalls("/complete")).toHaveLength(2);
  });
});
