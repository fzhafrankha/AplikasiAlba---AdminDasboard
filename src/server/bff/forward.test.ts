import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { bffMaxBodyBytes, bffSanitizeMaxBytes } from "@/config/server";

import { assertSameOrigin, callBackend, forward } from "./forward";

const SECRET = "s".repeat(32);
const BASE = "http://backend.test/api/v1";
const ORIGIN = "http://localhost:3000";

const fetchMock = vi.fn<typeof fetch>();

beforeAll(() => {
  vi.stubEnv("TREVORA_API_BASE_URL", BASE);
  vi.stubEnv("TREVORA_BFF_SHARED_SECRET", SECRET);
});

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () =>
    Response.json({ success: true }, { status: 200 }),
  );
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function sentRequest(): { url: string; init: RequestInit; headers: Headers } {
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
  return { url, init, headers: new Headers(init.headers) };
}

function makeReq(
  path: string,
  init: RequestInit & { headers?: Record<string, string> } = {},
): Request {
  return new Request(`${ORIGIN}/api/bff/${path}`, init);
}

describe("forward", () => {
  it("sets BFF headers itself and drops client-supplied ones", async () => {
    const req = makeReq("admin/payments?status=pending&page=2", {
      headers: {
        "X-Trevora-Client-IP": "6.6.6.6",
        "X-Trevora-BFF-Secret": "forged",
        "x-forwarded-for": "7.7.7.7",
        "cf-connecting-ip": "1.2.3.4",
        "user-agent": "TestUA/1.0",
        cookie: "trevora_at=abc",
        connection: "keep-alive",
      },
    });

    const res = await forward(req, ["admin", "payments"], "tok123");

    expect(res.status).toBe(200);
    const { url, init, headers } = sentRequest();
    expect(url).toBe(`${BASE}/admin/payments?status=pending&page=2`);
    expect(init.method).toBe("GET");
    expect(headers.get("x-trevora-client-ip")).toBe("1.2.3.4");
    expect(headers.get("x-trevora-bff-secret")).toBe(SECRET);
    expect(headers.get("x-trevora-client-ua")).toBe("TestUA/1.0");
    expect(headers.get("authorization")).toBe("Bearer tok123");
    expect(headers.get("cookie")).toBeNull();
    expect(headers.get("cf-connecting-ip")).toBeNull();
    expect(headers.get("x-forwarded-for")).toBeNull();
    expect(headers.get("connection")).toBeNull();
  });

  it("falls back to first x-forwarded-for entry when cf-connecting-ip is absent", async () => {
    const req = makeReq("me", { headers: { "x-forwarded-for": "7.7.7.7, 8.8.8.8" } });
    await forward(req, ["me"], null);
    const { headers } = sentRequest();
    expect(headers.get("x-trevora-client-ip")).toBe("7.7.7.7");
    expect(headers.get("authorization")).toBeNull();
  });

  it("does not trust x-forwarded-for when cf-connecting-ip is present", async () => {
    const req = makeReq("me", {
      headers: { "x-forwarded-for": "7.7.7.7", "cf-connecting-ip": "1.2.3.4" },
    });
    await forward(req, ["me"], null);
    expect(sentRequest().headers.get("x-trevora-client-ip")).toBe("1.2.3.4");
  });

  it("forwards method, body, content-type and idempotency-key on same-origin POST", async () => {
    const req = makeReq("admin/payments/p1/approve", {
      method: "POST",
      headers: {
        origin: ORIGIN,
        "content-type": "application/json",
        "idempotency-key": "idem-1",
        accept: "text/html",
      },
      body: JSON.stringify({ note: "ok" }),
    });
    const res = await forward(req, ["admin", "payments", "p1", "approve"], "t");

    expect(res.status).toBe(200);
    const { init, headers } = sentRequest();
    expect(init.method).toBe("POST");
    expect(headers.get("content-type")).toBe("application/json");
    expect(headers.get("idempotency-key")).toBe("idem-1");
    expect(new TextDecoder().decode(init.body as ArrayBuffer)).toBe('{"note":"ok"}');
  });

  it.each([
    ["different host", { origin: "http://evil.test" }],
    ["missing origin", {}],
    ["malformed origin", { origin: "null" }],
  ])("rejects POST with %s without calling backend", async (_name, headers) => {
    const req = makeReq("admin/payments/p1/approve", { method: "POST", headers });
    const res = await forward(req, ["admin", "payments", "p1", "approve"], "t");

    expect(res.status).toBe(403);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as { success: boolean; error: { code: string } };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("BAD_ORIGIN");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not require Origin on GET", async () => {
    const res = await forward(makeReq("me"), ["me"], null);
    expect(res.status).toBe(200);
  });

  it.each([
    [["ai", "chat"]],
    [["admin", "..", "me", "export"]],
    [["auth", "login"]],
  ])("returns 404 ROUTE_NOT_FOUND for %j without calling backend", async (segments) => {
    const res = await forward(makeReq(segments.join("/")), segments, "t");
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("ROUTE_NOT_FOUND");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("encodes segments so a decoded '?' cannot inject a query", async () => {
    await forward(makeReq("admin/x"), ["admin", "a?b=c"], null);
    expect(sentRequest().url).toBe(`${BASE}/admin/a%3Fb%3Dc`);
  });

  it("passes status and content-type through, strips set-cookie and hop-by-hop, adds no-store", async () => {
    fetchMock.mockImplementation(async () => {
      const headers = new Headers({
        "content-type": "application/json; charset=utf-8",
        "cache-control": "public, max-age=60",
        "x-request-id": "r1",
        connection: "close",
        "keep-alive": "timeout=5",
      });
      headers.append("set-cookie", "a=1");
      return new Response('{"x":1}', { status: 418, headers });
    });
    const res = await forward(makeReq("me"), ["me"], null);

    expect(res.status).toBe(418);
    expect(res.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(res.headers.get("connection")).toBeNull();
    expect(res.headers.get("keep-alive")).toBeNull();
    expect(await res.json()).toEqual({ x: 1 });
  });

  it("returns 502 BACKEND_UNAVAILABLE when the backend is unreachable", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    const res = await forward(makeReq("me"), ["me"], null);
    expect(res.status).toBe(502);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("BACKEND_UNAVAILABLE");
  });
});

describe("callBackend", () => {
  it("adds BFF headers without Origin or allowlist checks", async () => {
    const req = new Request(`${ORIGIN}/api/auth/login`, {
      method: "POST",
      headers: {
        origin: "http://evil.test",
        "cf-connecting-ip": "1.2.3.4",
        "user-agent": "UA/2",
      },
    });
    const res = await callBackend(
      "auth/login",
      { method: "POST", headers: { "Content-Type": "application/json", "X-Trevora-Client-IP": "9.9.9.9" }, body: "{}" },
      { req },
    );

    expect(res.status).toBe(200);
    const { url, headers } = sentRequest();
    expect(url).toBe(`${BASE}/auth/login`);
    expect(headers.get("x-trevora-bff-secret")).toBe(SECRET);
    expect(headers.get("x-trevora-client-ip")).toBe("1.2.3.4");
    expect(headers.get("x-trevora-client-ua")).toBe("UA/2");
    expect(headers.get("content-type")).toBe("application/json");
    expect(headers.get("authorization")).toBeNull();
  });

  it("adds Authorization only for a truthy access token and omits client headers without req", async () => {
    await callBackend("me", {}, { accessToken: "abc" });
    const { headers } = sentRequest();
    expect(headers.get("authorization")).toBe("Bearer abc");
    expect(headers.get("x-trevora-client-ip")).toBeNull();
    expect(headers.get("x-trevora-bff-secret")).toBe(SECRET);

    fetchMock.mockClear();
    await callBackend("me", {}, { accessToken: "" });
    expect(sentRequest().headers.get("authorization")).toBeNull();
  });
});

describe("forward error guard", () => {
  it("returns 500 INTERNAL_ERROR no-store when the body cannot be read", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.error(new Error("boom"));
      },
    });
    const req = streamReq("admin/payments", broken);
    const res = await forward(req, ["admin", "payments"], "t");
    expect(res.status).toBe(500);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect((await res.json()).error.code).toBe("INTERNAL_ERROR");
    spy.mockRestore();
  });

  it("returns 500 INTERNAL_ERROR when server config is invalid", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("TREVORA_BFF_SHARED_SECRET", "");
    vi.resetModules();
    const { forward: freshForward } = await import("./forward");
    const res = await freshForward(makeReq("admin/payments"), ["admin", "payments"], null);
    expect(res.status).toBe(500);
    expect(res.headers.get("cache-control")).toBe("no-store");
    vi.stubEnv("TREVORA_BFF_SHARED_SECRET", SECRET);
    spy.mockRestore();
  });
});

describe("assertSameOrigin", () => {
  it("returns null for a matching Origin and a 403 BAD_ORIGIN otherwise", async () => {
    expect(assertSameOrigin(makeReq("x", { headers: { origin: ORIGIN } }))).toBeNull();
    const bad = assertSameOrigin(makeReq("x", { headers: { origin: "http://evil.test" } }));
    expect(bad?.status).toBe(403);
    expect((await bad?.json()).error.code).toBe("BAD_ORIGIN");
    expect(assertSameOrigin(makeReq("x"))?.status).toBe(403);
  });
});

// A stream that records how much of it the BFF pulled, to prove bodies are not buffered needlessly.
function countingStream(chunkBytes: number, chunks: number): { stream: ReadableStream<Uint8Array>; pulls: () => number } {
  let pulled = 0;
  // highWaterMark 0: nothing is pulled until a consumer actually reads.
  const stream = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        if (pulled >= chunks) {
          controller.close();
          return;
        }
        pulled += 1;
        controller.enqueue(new Uint8Array(chunkBytes));
      },
    },
    { highWaterMark: 0 },
  );
  return { stream, pulls: () => pulled };
}

function streamReq(path: string, body: ReadableStream<Uint8Array>, headers: Record<string, string> = {}): Request {
  return new Request(`${ORIGIN}/api/bff/${path}`, {
    method: "POST",
    headers: { origin: ORIGIN, ...headers },
    body,
    duplex: "half",
  } as RequestInit);
}

describe("forward body limits and early rejection (I-4)", () => {
  it("rejects an anonymous POST with 401 UNAUTHENTICATED and never consumes the body", async () => {
    const { stream, pulls } = countingStream(64 * 1024, 100);
    const res = await forward(streamReq("admin/x", stream), ["admin", "x"], null);
    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect((await res.json()).error.code).toBe("UNAUTHENTICATED");
    expect(pulls()).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps anonymous GET behaviour (forwarded without a token)", async () => {
    const res = await forward(makeReq("me"), ["me"], null);
    expect(res.status).toBe(200);
    expect(sentRequest().headers.get("authorization")).toBeNull();
  });

  it("rejects an authenticated oversized content-length with 413 without reading the body", async () => {
    const { stream, pulls } = countingStream(1024, 10);
    const req = streamReq("admin/x", stream, { "content-length": String(bffMaxBodyBytes + 1) });
    const res = await forward(req, ["admin", "x"], "t");
    expect(res.status).toBe(413);
    expect((await res.json()).error.code).toBe("BODY_TOO_LARGE");
    expect(pulls()).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("aborts a chunked body that grows past the cap with 413 and stops pulling", async () => {
    const chunk = 256 * 1024;
    const { stream, pulls } = countingStream(chunk, 1000);
    const res = await forward(streamReq("admin/x", stream), ["admin", "x"], "t");
    expect(res.status).toBe(413);
    expect((await res.json()).error.code).toBe("BODY_TOO_LARGE");
    expect(pulls()).toBeLessThanOrEqual(bffMaxBodyBytes / chunk + 2);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("forwards a body exactly at the cap", async () => {
    const { stream } = countingStream(bffMaxBodyBytes / 4, 4);
    const res = await forward(streamReq("admin/x", stream), ["admin", "x"], "t");
    expect(res.status).toBe(200);
    expect((sentRequest().init.body as ArrayBuffer).byteLength).toBe(bffMaxBodyBytes);
  });

  it("forwards an empty POST body as an empty buffer", async () => {
    const req = makeReq("admin/x", { method: "POST", headers: { origin: ORIGIN } });
    await forward(req, ["admin", "x"], "t");
    expect((sentRequest().init.body as ArrayBuffer).byteLength).toBe(0);
  });
});

describe("backend timeout (I-4)", () => {
  it("passes an abort signal to fetch", async () => {
    await forward(makeReq("me"), ["me"], null);
    expect(sentRequest().init.signal).toBeInstanceOf(AbortSignal);
  });

  it("returns 504 BACKEND_TIMEOUT no-store when the backend call times out", async () => {
    fetchMock.mockRejectedValue(new DOMException("timed out", "TimeoutError"));
    const res = await forward(makeReq("me"), ["me"], null);
    expect(res.status).toBe(504);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect((await res.json()).error.code).toBe("BACKEND_TIMEOUT");
  });
});

describe("forward response sanitizing (I-1)", () => {
  it("strips ocr_extracted_data from the documents list, nothing else", async () => {
    fetchMock.mockImplementation(async () =>
      Response.json({
        success: true,
        data: [{ id: "d1", status: "uploaded", ocr_extracted_data: { passport: "X1" } }],
        meta: { page: 1, per_page: 20, total: 1 },
      }),
    );
    const res = await forward(makeReq("admin/documents?status=uploaded"), ["admin", "documents"], "t");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({
      success: true,
      data: [{ id: "d1", status: "uploaded" }],
      meta: { page: 1, per_page: 20, total: 1 },
    });
  });

  it("answers 502 RESPONSE_TOO_LARGE for an oversized sensitive list", async () => {
    fetchMock.mockImplementation(async () =>
      new Response(JSON.stringify({ success: true, data: [] }), {
        headers: { "content-type": "application/json", "content-length": String(bffSanitizeMaxBytes + 1) },
      }),
    );
    const res = await forward(makeReq("admin/payments"), ["admin", "payments"], "t");
    expect(res.status).toBe(502);
    expect((await res.json()).error.code).toBe("RESPONSE_TOO_LARGE");
  });
});
