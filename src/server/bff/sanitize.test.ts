import { beforeAll, describe, expect, it, vi } from "vitest";

import { bffSanitizeMaxBytes } from "@/config/server";

import { sanitizeListResponse } from "./sanitize";

beforeAll(() => {
  vi.stubEnv("TREVORA_API_BASE_URL", "http://backend.test/api/v1");
  vi.stubEnv("TREVORA_BFF_SHARED_SECRET", "s".repeat(32));
});

const json = (body: unknown, init: ResponseInit = {}): Response =>
  Response.json(body, init);

async function run(method: string, path: string, res: Response): Promise<unknown> {
  const out = await sanitizeListResponse(method, path, res);
  if ("tooLarge" in out) return out;
  return out.json();
}

describe("sanitizeListResponse", () => {
  it("drops ocr_extracted_data from every document row (present, null, absent)", async () => {
    const body = {
      success: true,
      data: [
        { id: "a", status: "uploaded", ocr_extracted_data: { passport_number: "X123" } },
        { id: "b", status: "verified", ocr_extracted_data: null },
        { id: "c", status: "rejected", rejection_reason: "blur" },
      ],
      meta: { page: 1, per_page: 20, total: 3 },
    };
    expect(await run("GET", "admin/documents", json(body))).toEqual({
      success: true,
      data: [
        { id: "a", status: "uploaded" },
        { id: "b", status: "verified" },
        { id: "c", status: "rejected", rejection_reason: "blur" },
      ],
      meta: { page: 1, per_page: 20, total: 3 },
    });
  });

  it("drops proof_url from every payment row and keeps the other keys", async () => {
    const body = {
      success: true,
      data: [
        { id: "p1", amount: "10.00", proof_url: "https://r2/x?sig=1", bank_account: { id: "ba" } },
        { id: "p2", amount: "5.00", proof_url: null },
        { id: "p3", amount: "1.00" },
      ],
      meta: { page: 2 },
    };
    expect(await run("GET", "admin/payments", json(body))).toEqual({
      success: true,
      data: [
        { id: "p1", amount: "10.00", bank_account: { id: "ba" } },
        { id: "p2", amount: "5.00" },
        { id: "p3", amount: "1.00" },
      ],
      meta: { page: 2 },
    });
  });

  it("does not remove another list's key (documents keep proof_url, payments keep ocr_extracted_data)", async () => {
    expect(await run("GET", "admin/documents", json({ data: [{ proof_url: "u" }] }))).toEqual({
      data: [{ proof_url: "u" }],
    });
    expect(await run("GET", "admin/payments", json({ data: [{ ocr_extracted_data: 1 }] }))).toEqual({
      data: [{ ocr_extracted_data: 1 }],
    });
  });

  it("leaves detail endpoints unchanged (reveal needs file_url / proof_url)", async () => {
    const doc = { success: true, data: { id: "d1", file_url: "https://r2/f?sig=1", ocr_extracted_data: { a: 1 } } };
    const pay = { success: true, data: { id: "p1", proof_url: "https://r2/p?sig=1" } };
    expect(await run("GET", "admin/documents/d1", json(doc))).toEqual(doc);
    expect(await run("GET", "admin/payments/p1", json(pay))).toEqual(pay);
  });

  it("does not touch other lists, e.g. refunds", async () => {
    const refunds = { data: [{ id: "r1", proof_url: "u", ocr_extracted_data: 1 }] };
    expect(await run("GET", "admin/refunds", json(refunds))).toEqual(refunds);
  });

  it("returns the very same response for non-GET methods", async () => {
    for (const method of ["POST", "PATCH", "PUT", "DELETE"]) {
      const res = json({ data: [{ proof_url: "u" }] });
      expect(await sanitizeListResponse(method, "admin/payments", res)).toBe(res);
    }
  });

  it("passes non-2xx and non-JSON responses through as the same response", async () => {
    const err = json({ success: false, error: { code: "X" } }, { status: 403 });
    expect(await sanitizeListResponse("GET", "admin/payments", err)).toBe(err);
    const text = new Response("proof_url=1", { headers: { "content-type": "text/plain" } });
    expect(await sanitizeListResponse("GET", "admin/payments", text)).toBe(text);
  });

  it("relays malformed JSON bytes unchanged", async () => {
    const res = new Response("{not json", { headers: { "content-type": "application/json" } });
    const out = await sanitizeListResponse("GET", "admin/payments", res);
    expect("tooLarge" in out).toBe(false);
    expect(await (out as Response).text()).toBe("{not json");
  });

  it("passes through when data is null or not an array", async () => {
    expect(await run("GET", "admin/payments", json({ success: true, data: null }))).toEqual({
      success: true,
      data: null,
    });
    expect(await run("GET", "admin/payments", json({ success: true, data: { proof_url: "u" } }))).toEqual({
      success: true,
      data: { proof_url: "u" },
    });
  });

  it("keeps status and content-type", async () => {
    const out = (await sanitizeListResponse(
      "GET",
      "admin/payments",
      json({ data: [] }, { status: 200, headers: { "content-type": "application/json; charset=utf-8" } }),
    )) as Response;
    expect(out.status).toBe(200);
    expect(out.headers.get("content-type")).toBe("application/json; charset=utf-8");
  });

  it("refuses an oversized body (declared or streamed) instead of passing it through", async () => {
    const declared = new Response("{}", {
      headers: { "content-type": "application/json", "content-length": String(bffSanitizeMaxBytes + 1) },
    });
    expect(await sanitizeListResponse("GET", "admin/documents", declared)).toEqual({ tooLarge: true });

    const big = JSON.stringify({ data: [{ pad: "x".repeat(bffSanitizeMaxBytes) }] });
    const streamed = new Response(big, { headers: { "content-type": "application/json" } });
    expect(await sanitizeListResponse("GET", "admin/documents", streamed)).toEqual({ tooLarge: true });
  });
});
