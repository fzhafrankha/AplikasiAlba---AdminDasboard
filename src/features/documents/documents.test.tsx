// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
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

import { DocumentsPage } from "./documents-page";
import { parseDocumentFilters } from "./filters";
import { documentSchema } from "./schemas";
import { buildReviewBody } from "./review";
import { DOC_A, DOC_B, DOC_REJECTED, DOC_VERIFIED, type Json, OCR_SECRET, withFileUrl } from "./test-fixtures";

type Call = { method: string; path: string; body: unknown };
let calls: Call[] = [];
let listRows: Json[];
let listResponse: (() => Response) | null;
let reviewResponse: (() => Response) | null;
let detailResponse: (() => Response) | null;
const fetchMock = vi.fn<typeof fetch>();

const A_ID = String(DOC_A.id);
const B_ID = String(DOC_B.id);
const TOKENS: Record<string, string> = { [A_ID]: "token-A", [B_ID]: "token-B" };

function failure(status: number, code: string, message = "x"): Response {
  return Response.json({ success: false, error: { code, message, details: null } }, { status });
}

beforeEach(() => {
  granted = ["documents.read", "documents.review"];
  searchParams = new URLSearchParams();
  calls = [];
  listRows = [DOC_A, DOC_B];
  listResponse = null;
  reviewResponse = null;
  detailResponse = null;
  fetchMock.mockReset();
  fetchMock.mockImplementation((input, init) => {
    const path = String(input);
    const method = init?.method ?? "GET";
    const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : init?.body;
    calls.push({ method, path, body });
    if (method === "GET" && path.startsWith("/api/bff/admin/documents?")) {
      return Promise.resolve(
        listResponse?.() ?? Response.json({ success: true, data: listRows, meta: { page: 1, per_page: 20, total: listRows.length } }),
      );
    }
    const detail = /^\/api\/bff\/admin\/documents\/([^/?]+)$/.exec(path);
    if (method === "GET" && detail) {
      const doc = listRows.find((d) => d.id === detail[1]) ?? DOC_A;
      return Promise.resolve(
        detailResponse?.() ?? Response.json({ success: true, data: withFileUrl(doc, TOKENS[String(doc.id)] ?? "token-x") }),
      );
    }
    const review = /^\/api\/bff\/admin\/documents\/([^/?]+)\/review$/.exec(path);
    if (method === "PATCH" && review) {
      return Promise.resolve(
        reviewResponse?.() ?? Response.json({ success: true, data: withFileUrl({ ...DOC_A, status: "verified" }, "token-after-review") }),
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

const retryless = (): QueryClient => new QueryClient({ defaultOptions: { queries: { retry: false } } });
function mount(client: QueryClient = retryless()): QueryClient {
  render(
    <QueryClientProvider client={client}>
      <DocumentsPage />
    </QueryClientProvider>,
  );
  return client;
}

const listCalls = (): Call[] => calls.filter((c) => c.method === "GET" && c.path.startsWith("/api/bff/admin/documents?"));
const detailCalls = (): Call[] => calls.filter((c) => c.method === "GET" && /^\/api\/bff\/admin\/documents\/[^/?]+$/.test(c.path));
const reviewCalls = (): Call[] => calls.filter((c) => c.method === "PATCH");
const pageText = (): string => document.body.textContent ?? "";
const fact = (label: string): string | undefined => screen.getByText(label, { selector: "dt" }).nextElementSibling?.textContent ?? undefined;

async function openDetail(id: string): Promise<ReturnType<typeof userEvent.setup>> {
  mount();
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: `Detail dokumen ${id}` }));
  return user;
}

describe("documentSchema", () => {
  it("keeps metadata only: OCR data and file urls never reach the parsed row", () => {
    const parsed = documentSchema.parse(withFileUrl(DOC_A, "token-A"));
    expect(parsed.type).toBe("passport");
    const dump = JSON.stringify(parsed);
    for (const secret of [OCR_SECRET, "token-A", "file_url", "ocr_"]) expect(dump).not.toContain(secret);
  });
  it("accepts a rejected document and rejects a row without id", () => {
    expect(documentSchema.parse(DOC_REJECTED).rejection_reason).toBe("Foto buram");
    const { id: _id, ...rest } = DOC_A;
    void _id;
    expect(documentSchema.safeParse(rest).success).toBe(false);
  });
});

describe("parseDocumentFilters", () => {
  it("defaults to the review queue, '' means all, unknown falls back to the queue", () => {
    expect(parseDocumentFilters(new URLSearchParams("")).status).toBe("uploaded");
    expect(parseDocumentFilters(new URLSearchParams("status=")).status).toBe("");
    expect(parseDocumentFilters(new URLSearchParams("status=rejected")).status).toBe("rejected");
    expect(parseDocumentFilters(new URLSearchParams("status=hacked")).status).toBe("uploaded");
    expect(parseDocumentFilters(new URLSearchParams("traveller_id=a%20b")).traveller_id).toBe("");
    expect(parseDocumentFilters(new URLSearchParams("traveller_id=abc-1")).traveller_id).toBe("abc-1");
  });
});

describe("buildReviewBody", () => {
  it("verified sends no reason; rejected needs a trimmed reason of 1..255", () => {
    expect(buildReviewBody({ decision: "verified", reason: "ignored" })).toEqual({ ok: true, body: { status: "verified" } });
    expect(buildReviewBody({ decision: "rejected", reason: "" })).toMatchObject({ ok: false });
    expect(buildReviewBody({ decision: "rejected", reason: "   " })).toMatchObject({ ok: false });
    expect(buildReviewBody({ decision: "rejected", reason: "x".repeat(256) })).toMatchObject({ ok: false });
    expect(buildReviewBody({ decision: "rejected", reason: "  buram " })).toEqual({
      ok: true,
      body: { status: "rejected", reason: "buram" },
    });
    expect(buildReviewBody({ decision: "rejected", reason: "x".repeat(255) })).toMatchObject({ ok: true });
    expect(buildReviewBody({ decision: "", reason: "" })).toMatchObject({ ok: false });
  });
});

describe("<DocumentsPage> list", () => {
  it("shows metadata only and never requests a document file or renders OCR data", async () => {
    mount();
    const table = await screen.findByRole("table", { name: "Daftar dokumen" });
    expect(within(table).getByText("Paspor")).toBeTruthy();
    expect(within(table).getByText("Visa")).toBeTruthy();
    expect(within(table).getAllByText("Diunggah").length).toBeGreaterThan(0);
    expect(pageText()).not.toContain(OCR_SECRET);
    expect(pageText()).not.toContain("X-Amz-Signature");
    expect(detailCalls()).toHaveLength(0);
    expect(listCalls()).toHaveLength(1);
  });

  it("requests the review queue by default and reads initial filters from the URL", async () => {
    mount();
    await screen.findByRole("table");
    expect(new URL(listCalls()[0]?.path ?? "", "http://x").searchParams.get("status")).toBe("uploaded");
    cleanup();
    calls = [];
    searchParams = new URLSearchParams("status=rejected&traveller_id=tr-1");
    mount();
    await screen.findByRole("table");
    const url = new URL(listCalls()[0]?.path ?? "", "http://x");
    expect(url.searchParams.get("status")).toBe("rejected");
    expect(url.searchParams.get("traveller_id")).toBe("tr-1");
    expect((screen.getByLabelText("Status") as HTMLSelectElement).value).toBe("rejected");
  });

  it("does not request the document (audited) when the detail panel opens", async () => {
    await openDetail(A_ID);
    expect(screen.getByRole("button", { name: "Tampilkan dokumen" })).toBeTruthy();
    expect(detailCalls()).toHaveLength(0);
    expect(pageText()).not.toContain("X-Amz-Signature");
  });

  it("shows the review result of an already reviewed document", async () => {
    listRows = [DOC_REJECTED, DOC_VERIFIED];
    const user = userEvent.setup();
    mount();
    await user.click(await screen.findByRole("button", { name: `Detail dokumen ${String(DOC_REJECTED.id)}` }));
    expect(screen.getByText("Foto buram")).toBeTruthy();
    expect(detailCalls()).toHaveLength(0);
  });

  it("429 shows the error once without retrying", async () => {
    listResponse = () => failure(429, "RATE_LIMITED");
    mount(makeQueryClient());
    expect((await screen.findByRole("alert")).textContent).toMatch(/terlalu banyak/i);
    expect(listCalls()).toHaveLength(1);
  });

  it("503 shows an error with retry; recovery loads the table", async () => {
    listResponse = () => failure(503, "BACKEND_UNAVAILABLE");
    mount();
    expect((await screen.findByRole("alert")).textContent).toMatch(/tidak dapat dihubungi/i);
    listResponse = null;
    await userEvent.setup().click(screen.getByRole("button", { name: "Coba lagi" }));
    expect(await screen.findByRole("table")).toBeTruthy();
    expect(listCalls()).toHaveLength(2);
  });
});

describe("reveal of the file", () => {
  it("requests GET /admin/documents/{id} only on click and renders an image with no-referrer", async () => {
    const user = await openDetail(A_ID);
    expect(detailCalls()).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Tampilkan dokumen" }));
    const img = await screen.findByRole("img", { name: "Pratinjau dokumen" });
    expect(detailCalls().map((c) => c.path)).toEqual([`/api/bff/admin/documents/${A_ID}`]);
    expect(img.getAttribute("src")).toContain("token-A");
    expect(img.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(window.location.href).not.toContain("token-A");
  });

  it("opens a PDF as a link in a new tab with noopener noreferrer, never as an embed", async () => {
    const user = await openDetail(B_ID);
    await user.click(screen.getByRole("button", { name: "Tampilkan dokumen" }));
    const link = await screen.findByRole("link", { name: /Buka dokumen/ });
    expect(link.getAttribute("href")).toContain("token-B");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(document.querySelector("img, iframe, embed, object")).toBeNull();
  });

  it("revealing A then switching to B hides A's file and B needs its own click", async () => {
    const user = await openDetail(A_ID);
    await user.click(screen.getByRole("button", { name: "Tampilkan dokumen" }));
    await screen.findByRole("img", { name: "Pratinjau dokumen" });

    await user.click(screen.getByRole("button", { name: `Detail dokumen ${B_ID}` }));
    expect(screen.queryByRole("img")).toBeNull();
    expect(pageText()).not.toContain("token-A");
    expect(document.querySelector("[src*='token-A'],[href*='token-A']")).toBeNull();
    expect(screen.getByRole("button", { name: "Tampilkan dokumen" })).toBeTruthy();
    expect(detailCalls()).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "Tampilkan dokumen" }));
    await screen.findByRole("link", { name: /Buka dokumen/ });
    expect(detailCalls().map((c) => c.path)).toEqual([`/api/bff/admin/documents/${A_ID}`, `/api/bff/admin/documents/${B_ID}`]);
  });

  it("does not cache: hide and reveal again requests the document again (each view is audited)", async () => {
    const user = await openDetail(A_ID);
    await user.click(screen.getByRole("button", { name: "Tampilkan dokumen" }));
    await screen.findByRole("img");
    await user.click(screen.getByRole("button", { name: "Sembunyikan" }));
    expect(screen.queryByRole("img")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Tampilkan dokumen" }));
    await screen.findByRole("img");
    expect(detailCalls()).toHaveLength(2);
  });

  it("leaves nothing in the react-query cache", async () => {
    const client = retryless();
    mount(client);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: `Detail dokumen ${A_ID}` }));
    await user.click(screen.getByRole("button", { name: "Tampilkan dokumen" }));
    await screen.findByRole("img");
    expect(JSON.stringify(client.getQueryCache().getAll().map((q) => q.state.data))).not.toContain("token-A");
  });

  it("shows a storage error with retry and no file", async () => {
    detailResponse = () => failure(502, "STORAGE_UNAVAILABLE");
    const user = await openDetail(A_ID);
    await user.click(screen.getByRole("button", { name: "Tampilkan dokumen" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Penyimpanan file sedang bermasalah");
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("refuses a non-http(s) file url", async () => {
    detailResponse = () => Response.json({ success: true, data: { ...DOC_A, file_url: "javascript:alert(1)" } });
    const user = await openDetail(A_ID);
    await user.click(screen.getByRole("button", { name: "Tampilkan dokumen" }));
    expect(await screen.findByText(/tidak dapat ditampilkan/i)).toBeTruthy();
    expect(document.querySelector("img, a[href^='javascript']")).toBeNull();
  });
});

describe("review", () => {
  async function openReview(): Promise<ReturnType<typeof userEvent.setup>> {
    return openDetail(A_ID);
  }
  const confirm = (): HTMLElement => screen.getByRole("button", { name: "Ya, simpan keputusan" });

  it("is hidden for an admin without documents.review", async () => {
    granted = ["documents.read"];
    await openReview();
    expect(screen.queryByRole("form", { name: "Tinjau dokumen" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Simpan keputusan" })).toBeNull();
  });

  it("rejecting without a reason (or only spaces, or over 255 chars) is refused before any request", async () => {
    const user = await openReview();
    await user.click(screen.getByLabelText("Tolak"));
    await user.click(screen.getByRole("button", { name: "Simpan keputusan" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/alasan/i);
    await user.type(screen.getByLabelText("Alasan penolakan"), "   ");
    await user.click(screen.getByRole("button", { name: "Simpan keputusan" }));
    expect(screen.getByRole("alert").textContent).toMatch(/alasan/i);
    await user.clear(screen.getByLabelText("Alasan penolakan"));
    await user.click(screen.getByLabelText("Alasan penolakan"));
    await user.paste("x".repeat(256));
    await user.click(screen.getByRole("button", { name: "Simpan keputusan" }));
    expect(screen.getByRole("alert").textContent).toMatch(/255/);
    expect(screen.queryByRole("button", { name: "Ya, simpan keputusan" })).toBeNull();
    expect(reviewCalls()).toHaveLength(0);
  });

  it("choosing nothing is refused", async () => {
    const user = await openReview();
    await user.click(screen.getByRole("button", { name: "Simpan keputusan" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/keputusan/i);
    expect(reviewCalls()).toHaveLength(0);
  });

  it("verifying asks for confirmation, then sends {status:'verified'} once even on double click", async () => {
    const user = await openReview();
    await user.click(screen.getByLabelText("Terverifikasi"));
    expect(screen.queryByLabelText("Alasan penolakan")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Simpan keputusan" }));
    expect(reviewCalls()).toHaveLength(0); // confirmation first
    await user.dblClick(confirm());
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/tersimpan/i));
    expect(reviewCalls()).toHaveLength(1);
    expect(reviewCalls()[0]?.path).toBe(`/api/bff/admin/documents/${A_ID}/review`);
    expect(reviewCalls()[0]?.body).toEqual({ status: "verified" });
    // the PATCH response carries a fresh presigned url: it is never rendered
    expect(pageText()).not.toContain("token-after-review");
    // list refreshed
    expect(listCalls().length).toBeGreaterThanOrEqual(2);
  });

  it("rejecting sends the trimmed reason, warns that the traveller is notified, double click sends one PATCH", async () => {
    const user = await openReview();
    expect(screen.queryByText(/notifikasi/i)).toBeNull();
    await user.click(screen.getByLabelText("Tolak"));
    expect(screen.getByText(/Traveller akan menerima notifikasi/i)).toBeTruthy();
    await user.type(screen.getByLabelText("Alasan penolakan"), "  Foto buram  ");
    await user.click(screen.getByRole("button", { name: "Simpan keputusan" }));
    await user.dblClick(confirm());
    await waitFor(() => expect(reviewCalls()).toHaveLength(1));
    expect(reviewCalls()[0]?.body).toEqual({ status: "rejected", reason: "Foto buram" });
    await screen.findByRole("status");
    expect(reviewCalls()).toHaveLength(1);
  });

  it("shows the backend error and does not retry", async () => {
    reviewResponse = () => failure(404, "DOCUMENT_NOT_FOUND");
    const user = await openReview();
    await user.click(screen.getByLabelText("Terverifikasi"));
    await user.click(screen.getByRole("button", { name: "Simpan keputusan" }));
    await user.click(confirm());
    expect((await screen.findByRole("alert")).textContent).toContain("Dokumen tidak ditemukan.");
    expect(reviewCalls()).toHaveLength(1);
  });

  describe("a 5xx from the review PATCH (the decision may already be stored)", () => {
    const WARNING = "Keputusan mungkin sudah tersimpan. Periksa daftar sebelum mengulang.";
    const REJECTED_A: Json = { ...DOC_A, status: "rejected", verified_by: "admin", rejection_reason: "Foto buram" };

    async function submitReject(): Promise<ReturnType<typeof userEvent.setup>> {
      const user = await openReview();
      await user.click(screen.getByLabelText("Tolak"));
      await user.type(screen.getByLabelText("Alasan penolakan"), "Foto buram");
      await user.click(screen.getByRole("button", { name: "Simpan keputusan" }));
      await user.click(confirm());
      return user;
    }

    it("refetches the list, closes the confirmation, warns, keeps the form values and never re-sends on its own", async () => {
      reviewResponse = () => failure(502, "STORAGE_UNAVAILABLE");
      await submitReject();
      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toContain(WARNING);
      expect(alert.textContent).toContain("Penyimpanan file sedang bermasalah");
      await waitFor(() => expect(listCalls()).toHaveLength(2));
      expect(screen.queryByRole("button", { name: "Ya, simpan keputusan" })).toBeNull();
      expect((screen.getByLabelText("Alasan penolakan") as HTMLTextAreaElement).value).toBe("Foto buram");
      expect(screen.getByRole("button", { name: "Simpan keputusan" })).toBeTruthy();
      expect(reviewCalls()).toHaveLength(1);
    });

    it("the admin must go through the first button again to retry (one more PATCH, not two)", async () => {
      reviewResponse = () => failure(503, "BACKEND_UNAVAILABLE");
      const user = await submitReject();
      await screen.findByText(/Keputusan mungkin sudah tersimpan/);
      reviewResponse = null;
      await user.click(screen.getByRole("button", { name: "Simpan keputusan" }));
      await user.click(confirm());
      await screen.findByRole("status");
      expect(reviewCalls()).toHaveLength(2);
    });

    it("the panel shows the stored status once the refetched list has it", async () => {
      reviewResponse = () => {
        listRows = [REJECTED_A, DOC_B];
        return failure(502, "STORAGE_UNAVAILABLE");
      };
      await submitReject();
      await screen.findByText(/Keputusan mungkin sudah tersimpan/);
      await waitFor(() => expect(fact("Status")).toBe("Ditolak"));
    });

    it("keeps the panel with a notice when the stored document left the filtered list", async () => {
      reviewResponse = () => {
        listRows = [DOC_B];
        return failure(502, "STORAGE_UNAVAILABLE");
      };
      await submitReject();
      await screen.findByText(/Keputusan mungkin sudah tersimpan/);
      expect(await screen.findByText(/tidak lagi muncul di daftar/i)).toBeTruthy();
      expect(screen.getByRole("form", { name: "Tinjau dokumen" })).toBeTruthy();
    });

    it("a 4xx keeps the old behaviour: confirmation stays, no list refetch, no warning", async () => {
      reviewResponse = () => failure(422, "VALIDATION_ERROR");
      await submitReject();
      const alert = await screen.findByRole("alert");
      expect(alert.textContent).not.toContain("mungkin sudah tersimpan");
      expect(confirm()).toBeTruthy();
      expect(listCalls()).toHaveLength(1);
    });
  });

  it("editing the form after the confirmation step withdraws the confirmation", async () => {
    const user = await openReview();
    await user.click(screen.getByLabelText("Terverifikasi"));
    await user.click(screen.getByRole("button", { name: "Simpan keputusan" }));
    expect(confirm()).toBeTruthy();
    await user.click(screen.getByLabelText("Tolak"));
    expect(screen.queryByRole("button", { name: "Ya, simpan keputusan" })).toBeNull();
  });
});
