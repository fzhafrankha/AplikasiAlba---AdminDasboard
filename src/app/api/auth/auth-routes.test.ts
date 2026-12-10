import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { OPTIONS } from "@/app/api/bff/[...path]/route";

import { POST as logout } from "./logout/route";
import { POST as refresh } from "./refresh/route";
import { GET as session } from "./session/route";

const BASE = "http://backend.test/api/v1";
const ORIGIN = "http://localhost:3000";
const fetchMock = vi.fn<typeof fetch>();

beforeAll(() => {
  vi.stubEnv("TREVORA_API_BASE_URL", BASE);
  vi.stubEnv("TREVORA_BFF_SHARED_SECRET", "s".repeat(32));
});
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

function post(path: string, cookie?: string, origin: string | null = ORIGIN): Request {
  const headers: Record<string, string> = {};
  if (cookie) headers.cookie = cookie;
  if (origin) headers.origin = origin;
  return new Request(`${ORIGIN}${path}`, { method: "POST", headers });
}

const tokens = {
  access_token: "NEW-ACCESS",
  access_token_expires_at: new Date(Date.now() + 900_000).toISOString(),
  refresh_token: "NEW-REFRESH",
  refresh_token_expires_at: new Date(Date.now() + 7 * 86400_000).toISOString(),
  token_type: "Bearer",
};

describe("POST /api/auth/refresh", () => {
  it("rotates via the backend, sets cookies, keeps tokens out of the body", async () => {
    fetchMock.mockResolvedValue(Response.json({ success: true, data: { user: { id: "u1" }, tokens } }));
    const res = await refresh(post("/api/auth/refresh", "trevora_rt=OLD-REFRESH; trevora_at=OLD"));

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const text = await res.text();
    expect(text).not.toContain("NEW-ACCESS");
    expect(text).not.toContain("NEW-REFRESH");
    expect(JSON.parse(text)).toEqual({ success: true, data: { expires_at: tokens.access_token_expires_at } });
    const set = res.headers.getSetCookie();
    expect(set).toHaveLength(3);
    expect(set.some((c) => c.startsWith("trevora_rt=NEW-REFRESH") && c.includes("Path=/api/auth"))).toBe(true);
    expect(set.every((c) => !c.includes("Secure"))).toBe(true); // http://localhost

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE}/auth/refresh`);
    expect(JSON.parse(init.body as string)).toEqual({ refresh_token: "OLD-REFRESH" });
  });

  it("relays backend errors as-is and clears the session on a dead refresh token", async () => {
    const body = { success: false, error: { code: "INVALID_REFRESH_TOKEN", message: "x", details: null } };
    fetchMock.mockResolvedValue(Response.json(body, { status: 401 }));
    const res = await refresh(post("/api/auth/refresh", "trevora_rt=R"));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual(body);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.getSetCookie().every((c) => c.includes("Max-Age=0"))).toBe(true);
  });

  it("does not clear cookies on transient backend errors", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ success: false, error: { code: "INTERNAL_ERROR", message: "x", details: null } }, { status: 500 }),
    );
    const res = await refresh(post("/api/auth/refresh", "trevora_rt=R"));
    expect(res.status).toBe(500);
    expect(res.headers.getSetCookie()).toHaveLength(0);
  });

  it("answers 401 INVALID_REFRESH_TOKEN without calling the backend when no cookie", async () => {
    const res = await refresh(post("/api/auth/refresh"));
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe("INVALID_REFRESH_TOKEN");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects a foreign or missing Origin with 403 no-store", async () => {
    for (const origin of ["http://evil.test", null]) {
      const res = await refresh(post("/api/auth/refresh", "trevora_rt=R", origin));
      expect(res.status).toBe(403);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("drops the spent session with a fatal 401 when the 2xx payload is unusable", async () => {
    const payloads = [
      { success: true, data: {} },
      { success: true, data: { tokens: { ...tokens, access_token_expires_at: "nope" } } },
      { success: true, data: { tokens: { ...tokens, refresh_token_expires_at: "nope" } } },
    ];
    for (const payload of payloads) {
      fetchMock.mockResolvedValueOnce(Response.json(payload));
      const res = await refresh(post("/api/auth/refresh", "trevora_rt=R"));
      expect(res.status).toBe(401);
      expect((await res.json()).error.code).toBe("INVALID_REFRESH_TOKEN");
      expect(res.headers.get("cache-control")).toBe("no-store");
      const set = res.headers.getSetCookie();
      expect(set).toHaveLength(4);
      expect(set.every((c) => c.includes("Max-Age=0"))).toBe(true);
    }
  });
});

describe("POST /api/auth/logout", () => {
  it("revokes at the backend with the refresh token and clears cookies", async () => {
    fetchMock.mockResolvedValue(Response.json({ success: true, data: { logged_out: true } }));
    const res = await logout(post("/api/auth/logout", "trevora_at=AT; trevora_rt=RT"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.getSetCookie()).toHaveLength(4);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE}/auth/logout`);
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer AT");
    expect(JSON.parse(init.body as string)).toEqual({ refresh_token: "RT" });
  });

  it("still clears cookies when the backend is unreachable", async () => {
    fetchMock.mockRejectedValue(new TypeError("down"));
    const res = await logout(post("/api/auth/logout", "trevora_at=AT; trevora_rt=RT"));
    expect(res.status).toBe(200);
    expect(res.headers.getSetCookie()).toHaveLength(4);
  });

  it("clears cookies without calling the backend when there is no access token", async () => {
    const res = await logout(post("/api/auth/logout", "trevora_rt=RT"));
    expect(res.status).toBe(200);
    expect(res.headers.getSetCookie()).toHaveLength(4);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("clears cookies even when the backend rejects an expired access token", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ success: false, error: { code: "INVALID_TOKEN", message: "x", details: null } }, { status: 401 }),
    );
    const res = await logout(post("/api/auth/logout", "trevora_at=AT; trevora_rt=RT"));
    expect(res.status).toBe(200);
    expect(res.headers.getSetCookie()).toHaveLength(4);
  });

  it("enforces Origin", async () => {
    const res = await logout(post("/api/auth/logout", "trevora_at=AT", "http://evil.test"));
    expect(res.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("GET /api/auth/session", () => {
  const get = (cookie?: string): Request =>
    new Request(`${ORIGIN}/api/auth/session`, { headers: cookie ? { cookie } : {} });

  it("returns the user with roles and permissions from /me", async () => {
    const user = { id: "u1", admin_roles: ["finance"], permissions: ["payments.read"] };
    fetchMock.mockResolvedValue(Response.json({ success: true, data: user }));
    const res = await session(get("trevora_at=AT"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ success: true, data: { user } });
    expect(new Headers((fetchMock.mock.calls[0] as [string, RequestInit])[1].headers).get("authorization")).toBe("Bearer AT");
  });

  it("answers 401 without a token and relays backend 401 INVALID_TOKEN", async () => {
    const none = await session(get());
    expect(none.status).toBe(401);
    expect(none.headers.get("cache-control")).toBe("no-store");
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValue(
      Response.json({ success: false, error: { code: "INVALID_TOKEN", message: "x", details: null } }, { status: 401 }),
    );
    const res = await session(get("trevora_at=AT"));
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe("INVALID_TOKEN");
  });
});

describe("BFF OPTIONS", () => {
  it("returns 405 METHOD_NOT_ALLOWED no-store", async () => {
    const res = OPTIONS();
    expect(res.status).toBe(405);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect((await res.json()).error.code).toBe("METHOD_NOT_ALLOWED");
  });
});
