import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { POST as login } from "./login/route";
import { POST as setup } from "./mfa/setup/route";
import { POST as verify } from "./mfa/verify/route";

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

function post(path: string, body: unknown, opts: { cookie?: string; origin?: string | null } = {}): Request {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (opts.cookie) headers.cookie = opts.cookie;
  const origin = opts.origin === undefined ? ORIGIN : opts.origin;
  if (origin) headers.origin = origin;
  return new Request(`${ORIGIN}${path}`, { method: "POST", headers, body: JSON.stringify(body) });
}

function backendError(status: number, code: string): Response {
  return Response.json({ success: false, error: { code, message: "x", details: null } }, { status });
}

const MFA_SECRET_TOKEN = "MFA-TOKEN-SECRET";
const tokens = {
  access_token: "NEW-ACCESS",
  access_token_expires_at: new Date(Date.now() + 900_000).toISOString(),
  refresh_token: "NEW-REFRESH",
  refresh_token_expires_at: new Date(Date.now() + 7 * 86400_000).toISOString(),
  token_type: "Bearer",
};
const credentials = { identifier: "a@trevora.test", password: "pw-123456" };

describe("POST /api/auth/login", () => {
  it("stores mfa_token only in the trevora_mfa cookie and returns just the flags", async () => {
    fetchMock.mockResolvedValue(
      Response.json({
        success: true,
        data: { mfa_required: true, mfa_setup_required: true, mfa_token: MFA_SECRET_TOKEN },
      }),
    );
    const res = await login(post("/api/auth/login", credentials));

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const text = await res.text();
    expect(text).not.toContain(MFA_SECRET_TOKEN);
    expect(JSON.parse(text)).toEqual({ success: true, data: { mfa_required: true, mfa_setup_required: true } });

    const set = res.headers.getSetCookie();
    expect(set).toHaveLength(1);
    expect(set[0]).toContain(`trevora_mfa=${MFA_SECRET_TOKEN}`);
    expect(set[0]).toContain("Path=/api/auth");
    expect(set[0]).toContain("Max-Age=300");
    expect(set[0]).toContain("HttpOnly");
    expect(set[0]).toContain("SameSite=Strict");
    expect(set[0]).not.toContain("Secure"); // http://localhost

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE}/auth/login`);
    expect(JSON.parse(init.body as string)).toEqual(credentials);
  });

  it("defaults mfa_setup_required to false when the backend omits it", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ success: true, data: { mfa_required: true, mfa_token: MFA_SECRET_TOKEN } }),
    );
    const res = await login(post("/api/auth/login", credentials));
    expect((await res.json()).data).toEqual({ mfa_required: true, mfa_setup_required: false });
  });

  it("refuses a non-admin whose login returned tokens: NOT_ADMIN, no cookies, no tokens in the body", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ success: true, data: { user: { id: "u1", role: "traveller" }, tokens, mfa_required: false } }),
    );
    const res = await login(post("/api/auth/login", credentials));

    expect(res.status).toBe(403);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const text = await res.text();
    expect(text).not.toContain("NEW-ACCESS");
    expect(text).not.toContain("NEW-REFRESH");
    expect(JSON.parse(text).error.code).toBe("NOT_ADMIN");
    expect(res.headers.getSetCookie()).toHaveLength(0);
  });

  it("answers 502 when a 2xx payload is neither an MFA step nor tokens", async () => {
    fetchMock.mockResolvedValue(Response.json({ success: true, data: { mfa_required: false } }));
    const res = await login(post("/api/auth/login", credentials));
    expect(res.status).toBe(502);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.getSetCookie()).toHaveLength(0);
  });

  it("relays backend errors with no-store and no cookies", async () => {
    for (const [status, code] of [
      [401, "INVALID_CREDENTIALS"],
      [403, "ACCOUNT_INACTIVE"],
      [429, "TOO_MANY_LOGIN_ATTEMPTS"],
    ] as const) {
      fetchMock.mockResolvedValueOnce(backendError(status, code));
      const res = await login(post("/api/auth/login", credentials));
      expect(res.status).toBe(status);
      expect((await res.json()).error.code).toBe(code);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(res.headers.getSetCookie()).toHaveLength(0);
    }
    expect(fetchMock).toHaveBeenCalledTimes(3); // 429 is not retried
  });

  it("rejects a foreign or missing Origin with 403 no-store before calling the backend", async () => {
    for (const origin of ["http://evil.test", null]) {
      const res = await login(post("/api/auth/login", credentials, { origin }));
      expect(res.status).toBe(403);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects an invalid body with 422 and no backend call", async () => {
    const res = await login(post("/api/auth/login", { identifier: "", password: "x" }));
    expect(res.status).toBe(422);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("POST /api/auth/mfa/setup", () => {
  it("sends the cookie's mfa_token to the backend and returns secret + otpauth_url", async () => {
    const data = { secret: "JBSWY3DPEHPK3PXP", otpauth_url: "otpauth://totp/Trevora:a?secret=JBSWY3DPEHPK3PXP" };
    fetchMock.mockResolvedValue(Response.json({ success: true, data }));
    const res = await setup(post("/api/auth/mfa/setup", {}, { cookie: `trevora_mfa=${MFA_SECRET_TOKEN}` }));

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ success: true, data });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE}/auth/mfa/setup`);
    expect(JSON.parse(init.body as string)).toEqual({ mfa_token: MFA_SECRET_TOKEN });
  });

  it("answers 401 INVALID_MFA_TOKEN without a backend call when the cookie is missing", async () => {
    const res = await setup(post("/api/auth/mfa/setup", {}));
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe("INVALID_MFA_TOKEN");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("relays backend errors; a dead mfa_token also clears the cookie", async () => {
    fetchMock.mockResolvedValueOnce(backendError(409, "MFA_ALREADY_ENABLED"));
    const a = await setup(post("/api/auth/mfa/setup", {}, { cookie: `trevora_mfa=${MFA_SECRET_TOKEN}` }));
    expect(a.status).toBe(409);
    expect(a.headers.get("cache-control")).toBe("no-store");
    expect(a.headers.getSetCookie()).toHaveLength(0);

    fetchMock.mockResolvedValueOnce(backendError(401, "INVALID_MFA_TOKEN"));
    const b = await setup(post("/api/auth/mfa/setup", {}, { cookie: `trevora_mfa=${MFA_SECRET_TOKEN}` }));
    expect(b.status).toBe(401);
    const set = b.headers.getSetCookie();
    expect(set).toHaveLength(1);
    expect(set[0]).toContain("trevora_mfa=;");
    expect(set[0]).toContain("Max-Age=0");
    expect(set[0]).toContain("Path=/api/auth");
  });

  it("rejects a foreign Origin with 403 no-store", async () => {
    const res = await setup(post("/api/auth/mfa/setup", {}, { cookie: "trevora_mfa=T", origin: "http://evil.test" }));
    expect(res.status).toBe(403);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("POST /api/auth/mfa/verify", () => {
  const cookie = `trevora_mfa=${MFA_SECRET_TOKEN}`;
  const admin = { id: "u1", role: "admin", email: "a@trevora.test" };

  it("sets token cookies, clears trevora_mfa and returns only the user", async () => {
    fetchMock.mockResolvedValue(Response.json({ success: true, data: { user: admin, tokens } }));
    const res = await verify(post("/api/auth/mfa/verify", { code: "123456" }, { cookie }));

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const text = await res.text();
    expect(text).not.toContain("NEW-ACCESS");
    expect(text).not.toContain("NEW-REFRESH");
    expect(text).not.toContain(MFA_SECRET_TOKEN);
    expect(JSON.parse(text)).toEqual({ success: true, data: { user: admin } });

    const set = res.headers.getSetCookie();
    expect(set).toHaveLength(4);
    expect(set.some((c) => c.startsWith("trevora_at=NEW-ACCESS") && c.includes("HttpOnly"))).toBe(true);
    expect(set.some((c) => c.startsWith("trevora_rt=NEW-REFRESH") && c.includes("Path=/api/auth"))).toBe(true);
    expect(set.some((c) => c.startsWith("trevora_exp="))).toBe(true);
    const mfa = set.find((c) => c.startsWith("trevora_mfa="));
    expect(mfa).toContain("Max-Age=0");
    expect(mfa).toContain("Path=/api/auth");

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE}/auth/mfa/verify`);
    expect(JSON.parse(init.body as string)).toEqual({ mfa_token: MFA_SECRET_TOKEN, code: "123456" });
  });

  it("refuses a non-admin user: NOT_ADMIN, no token cookies", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ success: true, data: { user: { id: "u2", role: "guide" }, tokens } }),
    );
    const res = await verify(post("/api/auth/mfa/verify", { code: "123456" }, { cookie }));
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe("NOT_ADMIN");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.getSetCookie().some((c) => c.startsWith("trevora_at=") || c.startsWith("trevora_rt="))).toBe(false);
  });

  it("rejects non-6-digit codes with 422 before any backend call", async () => {
    for (const code of ["12345", "1234567", "12ab56", "", 123456]) {
      const res = await verify(post("/api/auth/mfa/verify", { code }, { cookie }));
      expect(res.status).toBe(422);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("answers 401 INVALID_MFA_TOKEN without a backend call when the cookie is missing", async () => {
    const res = await verify(post("/api/auth/mfa/verify", { code: "123456" }));
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe("INVALID_MFA_TOKEN");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("relays INVALID_TOTP and TOO_MANY_MFA_ATTEMPTS keeping the mfa cookie and never retrying", async () => {
    for (const [status, code] of [
      [401, "INVALID_TOTP"],
      [429, "TOO_MANY_MFA_ATTEMPTS"],
      [422, "MFA_NOT_SETUP"],
    ] as const) {
      fetchMock.mockResolvedValueOnce(backendError(status, code));
      const res = await verify(post("/api/auth/mfa/verify", { code: "123456" }, { cookie }));
      expect(res.status).toBe(status);
      expect((await res.json()).error.code).toBe(code);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(res.headers.getSetCookie()).toHaveLength(0);
    }
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("clears the cookie when the backend says INVALID_MFA_TOKEN", async () => {
    fetchMock.mockResolvedValueOnce(backendError(401, "INVALID_MFA_TOKEN"));
    const res = await verify(post("/api/auth/mfa/verify", { code: "123456" }, { cookie }));
    expect(res.status).toBe(401);
    expect(res.headers.getSetCookie()).toHaveLength(1);
    expect(res.headers.getSetCookie()[0]).toContain("Max-Age=0");
  });

  it("rejects a foreign or missing Origin with 403 no-store", async () => {
    for (const origin of ["http://evil.test", null]) {
      const res = await verify(post("/api/auth/mfa/verify", { code: "123456" }, { cookie, origin }));
      expect(res.status).toBe(403);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
