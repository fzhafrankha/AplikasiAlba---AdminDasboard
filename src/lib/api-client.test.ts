import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { publicConfig } from "@/config/public";

import { ApiError } from "./api";
import { apiGet, apiList, apiSend } from "./api-client";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const itemSchema = z.object({ id: z.string(), amount: z.string() });
const META = { page: 1, per_page: 20, total: 1 };

function calledUrl(): URL {
  return new URL(String(fetchMock.mock.calls[0]?.[0]), "http://localhost");
}

describe("apiGet", () => {
  it("prefixes /api/bff/, unwraps the envelope and validates", async () => {
    fetchMock.mockResolvedValue(Response.json({ success: true, data: { id: "p1", amount: "10.50" } }));
    await expect(apiGet("admin/payments/p1", itemSchema)).resolves.toEqual({ id: "p1", amount: "10.50" });
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/bff/admin/payments/p1");
  });

  it("throws ApiError BAD_RESPONSE_SHAPE on a schema mismatch", async () => {
    fetchMock.mockResolvedValue(Response.json({ success: true, data: { id: 5 } }));
    const err = await apiGet("admin/payments/p1", itemSchema).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe("BAD_RESPONSE_SHAPE");
  });

  it("throws BAD_RESPONSE_SHAPE when the body is not JSON", async () => {
    fetchMock.mockResolvedValue(new Response("<html>", { status: 200 }));
    const err = await apiGet("x", itemSchema).catch((e: unknown) => e);
    expect((err as ApiError).code).toBe("BAD_RESPONSE_SHAPE");
  });

  it("propagates backend errors as ApiError with status and code", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ success: false, error: { code: "PAYMENT_NOT_FOUND", message: "x", details: null } }, { status: 404 }),
    );
    const err = await apiGet("admin/payments/zzz", itemSchema).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(404);
    expect((err as ApiError).code).toBe("PAYMENT_NOT_FOUND");
  });
});

describe("apiList", () => {
  it("returns items and meta, defaulting per_page to pageSize and omitting undefined/empty params", async () => {
    fetchMock.mockResolvedValue(Response.json({ success: true, data: [{ id: "p1", amount: "1" }], meta: META }));
    const out = await apiList("admin/payments", itemSchema, { status: "under_review", search: undefined, q: "", page: 2 });
    expect(out).toEqual({ items: [{ id: "p1", amount: "1" }], meta: META });
    const url = calledUrl();
    expect(url.pathname).toBe("/api/bff/admin/payments");
    expect(url.searchParams.get("status")).toBe("under_review");
    expect(url.searchParams.get("page")).toBe("2");
    expect(url.searchParams.get("per_page")).toBe(String(publicConfig.pageSize));
    expect(url.searchParams.has("search")).toBe(false);
    expect(url.searchParams.has("q")).toBe(false);
  });

  it("caps per_page at maxPageSize", async () => {
    fetchMock.mockResolvedValue(Response.json({ success: true, data: [], meta: { ...META, total: 0 } }));
    await apiList("admin/payments", itemSchema, { per_page: 10_000 });
    expect(calledUrl().searchParams.get("per_page")).toBe(String(publicConfig.maxPageSize));
  });

  it("per_page is always an integer in 1..maxPageSize", async () => {
    const cases: [number | string, string][] = [
      ["", String(publicConfig.pageSize)],
      [Number.NaN, String(publicConfig.pageSize)],
      [-5, "1"],
      [0, "1"],
      [0.4, "1"],
      [7.9, "7"],
      ["15", "15"],
    ];
    for (const [input, expected] of cases) {
      fetchMock.mockReset();
      fetchMock.mockResolvedValue(Response.json({ success: true, data: [], meta: { ...META, total: 0 } }));
      await apiList("admin/payments", itemSchema, { per_page: input });
      expect(calledUrl().searchParams.get("per_page"), String(input)).toBe(expected);
    }
  });

  it("rejects a response with no/invalid meta as BAD_RESPONSE_SHAPE", async () => {
    fetchMock.mockResolvedValue(Response.json({ success: true, data: [] }));
    const err = await apiList("admin/payments", itemSchema).catch((e: unknown) => e);
    expect((err as ApiError).code).toBe("BAD_RESPONSE_SHAPE");
  });

  it("treats null or missing data (Go nil slice) as an empty list when meta is valid", async () => {
    fetchMock.mockResolvedValue(Response.json({ success: true, data: null, meta: { ...META, total: 0 } }));
    await expect(apiList("admin/payments", itemSchema)).resolves.toEqual({ items: [], meta: { ...META, total: 0 } });
    fetchMock.mockResolvedValue(Response.json({ success: true, meta: { ...META, total: 0 } }));
    await expect(apiList("admin/payments", itemSchema)).resolves.toEqual({ items: [], meta: { ...META, total: 0 } });
  });

  it("still rejects non-array data and null data without meta as BAD_RESPONSE_SHAPE", async () => {
    for (const body of [
      { success: true, data: { id: "p1" }, meta: META },
      { success: true, data: "x", meta: META },
      { success: true, data: null },
    ]) {
      fetchMock.mockResolvedValue(Response.json(body));
      const err = await apiList("admin/payments", itemSchema).catch((e: unknown) => e);
      expect((err as ApiError).code).toBe("BAD_RESPONSE_SHAPE");
    }
  });

  it("rejects items that fail the schema", async () => {
    fetchMock.mockResolvedValue(Response.json({ success: true, data: [{ id: 1 }], meta: META }));
    const err = await apiList("admin/payments", itemSchema).catch((e: unknown) => e);
    expect((err as ApiError).code).toBe("BAD_RESPONSE_SHAPE");
  });
});

describe("apiSend", () => {
  it("sends a JSON body with the method and validates the result", async () => {
    fetchMock.mockResolvedValue(Response.json({ success: true, data: { id: "p1", amount: "2" } }));
    const out = await apiSend("PATCH", "admin/payments/p1/approve", { note: "ok" }, itemSchema);
    expect(out).toEqual({ id: "p1", amount: "2" });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/bff/admin/payments/p1/approve");
    expect(init?.method).toBe("PATCH");
    expect(init?.body).toBe(JSON.stringify({ note: "ok" }));
    expect(new Headers(init?.headers).get("content-type")).toBe("application/json");
  });

  it("sends no body when body is undefined", async () => {
    fetchMock.mockResolvedValue(Response.json({ success: true, data: null }));
    await apiSend("DELETE", "admin/x/1", undefined, z.null());
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBeUndefined();
  });
});
