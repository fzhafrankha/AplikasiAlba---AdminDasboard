import { describe, expect, it } from "vitest";

import {
  clearMfaToken,
  clearSession,
  readAccessToken,
  readMfaToken,
  readRefreshToken,
  setMfaToken,
  setTokens,
} from "./session";

const AT_EXP = "2026-12-09T10:15:00Z";
const RT_EXP = "2026-12-16T10:00:00Z";
const TOKENS = {
  access_token: "access.jwt.value",
  access_token_expires_at: AT_EXP,
  refresh_token: "refresh-opaque",
  refresh_token_expires_at: RT_EXP,
};

function cookies(res: Response): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of res.headers.getSetCookie()) out[line.split("=")[0]] = line;
  return out;
}

describe("setTokens", () => {
  it("writes HttpOnly SameSite=Strict at/rt and a readable exp cookie in epoch seconds", () => {
    const res = new Response(null);
    setTokens(res, TOKENS);
    const c = cookies(res);

    expect(c.trevora_at).toContain("trevora_at=access.jwt.value");
    expect(c.trevora_at).toContain("HttpOnly");
    expect(c.trevora_at).toContain("SameSite=Strict");
    expect(c.trevora_at).toContain("Secure");
    expect(c.trevora_at).toContain("Path=/;");

    expect(c.trevora_rt).toContain("HttpOnly");
    expect(c.trevora_rt).toContain("SameSite=Strict");
    expect(c.trevora_rt).toContain("Path=/api/auth");

    expect(c.trevora_exp).toContain(`trevora_exp=${Date.parse(AT_EXP) / 1000}`);
    expect(c.trevora_exp).not.toContain("HttpOnly");
    expect(c.trevora_exp).toContain("SameSite=Strict");
  });

  it("derives Max-Age from the refresh token expiry and never goes negative", () => {
    const res = new Response(null);
    setTokens(res, TOKENS);
    const maxAge = Number(/Max-Age=(\d+)/.exec(cookies(res).trevora_rt)?.[1]);
    const expected = (Date.parse(RT_EXP) - Date.now()) / 1000;
    expect(Math.abs(maxAge - expected)).toBeLessThan(5);

    const past = new Response(null);
    setTokens(past, { ...TOKENS, refresh_token_expires_at: "2000-01-01T00:00:00Z" });
    expect(cookies(past).trevora_rt).toContain("Max-Age=0");
  });

  it("drops Secure only for plain http://localhost", () => {
    const local = new Response(null);
    setTokens(local, TOKENS, new Request("http://localhost:3000/api/auth/refresh"));
    expect(cookies(local).trevora_at).not.toContain("Secure");

    const prod = new Response(null);
    setTokens(prod, TOKENS, new Request("https://admin.example.com/api/auth/refresh"));
    expect(cookies(prod).trevora_at).toContain("Secure");

    const lan = new Response(null);
    setTokens(lan, TOKENS, new Request("http://192.168.1.5:3000/api/auth/refresh"));
    expect(cookies(lan).trevora_at).toContain("Secure");
  });

  it("rejects an unparseable expiry", () => {
    expect(() =>
      setTokens(new Response(null), { ...TOKENS, access_token_expires_at: "nope" }),
    ).toThrow();
  });
});

describe("clearSession", () => {
  it("empties all four cookies with Max-Age=0 on their own paths", () => {
    const res = new Response(null);
    clearSession(res);
    const c = cookies(res);
    expect(Object.keys(c).sort()).toEqual(["trevora_at", "trevora_exp", "trevora_mfa", "trevora_rt"]);
    for (const line of Object.values(c)) {
      expect(line).toMatch(/^trevora_\w+=;/);
      expect(line).toContain("Max-Age=0");
    }
    expect(c.trevora_rt).toContain("Path=/api/auth");
    expect(c.trevora_at).toContain("Path=/;");
  });
});

describe("read tokens", () => {
  it("reads named cookies from the Cookie header", () => {
    const req = new Request("http://localhost/x", {
      headers: { cookie: "foo=1; trevora_at=AT; trevora_rt=RT; trevora_exp=5" },
    });
    expect(readAccessToken(req)).toBe("AT");
    expect(readRefreshToken(req)).toBe("RT");
  });

  it("returns null when absent or empty", () => {
    expect(readAccessToken(new Request("http://localhost/x"))).toBeNull();
    const empty = new Request("http://localhost/x", { headers: { cookie: "trevora_at=; xtrevora_rt=1" } });
    expect(readAccessToken(empty)).toBeNull();
    expect(readRefreshToken(empty)).toBeNull();
  });
});

describe("mfa cookie", () => {
  it("setMfaToken writes an HttpOnly Strict cookie scoped to /api/auth, Max-Age 300", () => {
    const res = new Response(null);
    setMfaToken(res, "mfa.jwt");
    const [line] = res.headers.getSetCookie();
    expect(line).toContain("trevora_mfa=mfa.jwt");
    expect(line).toContain("Path=/api/auth");
    expect(line).toContain("Max-Age=300");
    expect(line).toContain("HttpOnly");
    expect(line).toContain("SameSite=Strict");
    expect(line).toContain("Secure");
  });

  it("setMfaToken and clearMfaToken use the same Path/attributes as clearSession's trevora_mfa", () => {
    const set = new Response(null);
    setMfaToken(set, "t");
    const cleared = new Response(null);
    clearMfaToken(cleared);
    const session = new Response(null);
    clearSession(session);
    const attrs = (line: string): string[] => line.split("; ").slice(1).filter((a) => !a.startsWith("Max-Age"));
    const fromSession = session.headers.getSetCookie().find((c) => c.startsWith("trevora_mfa="));
    expect(attrs(set.headers.getSetCookie()[0])).toEqual(attrs(fromSession ?? ""));
    expect(cleared.headers.getSetCookie()[0]).toBe(fromSession);
  });

  it("readMfaToken reads the cookie", () => {
    expect(readMfaToken(new Request("http://x", { headers: { cookie: "a=b; trevora_mfa=tok" } }))).toBe("tok");
    expect(readMfaToken(new Request("http://x"))).toBeNull();
  });
});
