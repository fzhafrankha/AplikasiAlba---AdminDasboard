// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { publicConfig } from "@/config/public";

import { ApiError, logout, request, setRedirectToLogin } from "./api";
import { ensureFreshSession, startSessionRefresh } from "./refresh";

const OVERVIEW = "/api/bff/admin/overview";
const COOKIE = publicConfig.cookieNames.exp;
const nowSec = (): number => Math.floor(Date.now() / 1000);

function setExp(sec: number | null): void {
  document.cookie = `${COOKIE}=${sec ?? ""}; Path=/; Max-Age=${sec === null ? 0 : 3600}`;
}

// Minimal FIFO mutex standing in for navigator.locks (really serializes callbacks).
function makeLocks(): { request: (name: string, cb: () => Promise<void>) => Promise<void>; held: number } {
  let tail: Promise<unknown> = Promise.resolve();
  const locks = {
    held: 0,
    request(_name: string, cb: () => Promise<void>): Promise<void> {
      const run = tail.then(async () => {
        locks.held += 1;
        expect(locks.held).toBe(1);
        try {
          return await cb();
        } finally {
          locks.held -= 1;
        }
      });
      tail = run.catch(() => undefined);
      return run;
    },
  };
  return locks;
}

const envelope = (code: string, status: number): Response =>
  Response.json({ success: false, error: { code, message: code, details: null } }, { status });

type Backend = { refreshCalls: number; overviewOk: number; overviewCalls: number };

function installBackend(opts: { refreshOutcome: "ok" | "dead" }): Backend {
  const state: Backend = { refreshCalls: 0, overviewOk: 0, overviewCalls: 0 };
  let valid = false;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/auth/logout") return Response.json({ success: true, data: {} });
      if (url === "/api/auth/refresh") {
        state.refreshCalls += 1;
        await new Promise((r) => setTimeout(r, 10));
        if (opts.refreshOutcome === "dead") {
          setExp(null);
          return envelope("INVALID_REFRESH_TOKEN", 401);
        }
        valid = true;
        setExp(nowSec() + 900);
        return Response.json({ success: true, data: { expires_at: "x" } });
      }
      state.overviewCalls += 1;
      if (!valid) return envelope("INVALID_TOKEN", 401);
      state.overviewOk += 1;
      return Response.json({ success: true, data: {} });
    }),
  );
  return state;
}

let redirect: ReturnType<typeof vi.fn<() => void>>;

beforeEach(() => {
  redirect = vi.fn<() => void>();
  setRedirectToLogin(redirect);
  setExp(nowSec() - 100);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, "locks");
  setExp(null);
});

function stubLocks(): void {
  Object.defineProperty(navigator, "locks", { configurable: true, value: makeLocks() });
}

describe.each([
  ["navigator.locks", stubLocks],
  ["in-tab fallback (no navigator.locks)", () => undefined],
])("10 parallel requests with an expired session (%s)", (_name, setup) => {
  beforeEach(setup);

  it("refreshes exactly once and all 10 requests succeed", async () => {
    const backend = installBackend({ refreshOutcome: "ok" });
    const results = await Promise.all(Array.from({ length: 10 }, () => request(OVERVIEW)));
    expect(results.every((r) => r.ok)).toBe(true);
    expect(backend.refreshCalls).toBe(1);
    expect(backend.overviewOk).toBe(10);
    expect(redirect).not.toHaveBeenCalled();
  });

  it("on INVALID_REFRESH_TOKEN all 10 end in a login redirect with no second refresh", async () => {
    const backend = installBackend({ refreshOutcome: "dead" });
    const results = await Promise.allSettled(Array.from({ length: 10 }, () => request(OVERVIEW)));
    for (const r of results) {
      expect(r.status).toBe("rejected");
      const reason = (r as PromiseRejectedResult).reason as ApiError;
      expect(reason).toBeInstanceOf(ApiError);
      expect(reason.code).toBe("INVALID_REFRESH_TOKEN");
    }
    expect(backend.refreshCalls).toBe(1);
    expect(redirect).toHaveBeenCalled();
  });
});

describe("ensureFreshSession", () => {
  it("skips the refresh when another tab renewed trevora_exp while waiting for the lock", async () => {
    const locks = makeLocks();
    Object.defineProperty(navigator, "locks", { configurable: true, value: locks });
    const backend = installBackend({ refreshOutcome: "ok" });

    let release: () => void = () => undefined;
    const otherTab = locks.request("trevora-refresh", () => new Promise<void>((r) => (release = r)));
    const waiting = ensureFreshSession();
    await new Promise((r) => setTimeout(r, 5));
    setExp(nowSec() + 900); // other tab refreshed
    release();
    await otherTab;
    await waiting;
    expect(backend.refreshCalls).toBe(0);
  });

  it("refreshes once when trevora_exp is missing (unknown)", async () => {
    setExp(null);
    const backend = installBackend({ refreshOutcome: "ok" });
    await ensureFreshSession();
    expect(backend.refreshCalls).toBe(1);
  });

  it("does not refresh a session that is comfortably fresh", async () => {
    setExp(nowSec() + 900);
    const backend = installBackend({ refreshOutcome: "ok" });
    await ensureFreshSession();
    expect(backend.refreshCalls).toBe(0);
  });
});

describe("refresh timeout", () => {
  it("passes a timeout signal and treats a timeout as transient (no redirect, no second refresh)", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === "/api/auth/refresh") {
        expect(init?.signal).toBeInstanceOf(AbortSignal);
        throw new DOMException("timed out", "TimeoutError");
      }
      return envelope("INVALID_TOKEN", 401);
    });
    vi.stubGlobal("fetch", fetchMock);
    await expect(request(OVERVIEW)).rejects.toMatchObject({ name: "TimeoutError" });
    expect(redirect).not.toHaveBeenCalled();
    const refreshCalls = fetchMock.mock.calls.filter((c) => String(c[0]) === "/api/auth/refresh");
    expect(refreshCalls).toHaveLength(1);
  });

  it("a 504 BACKEND_TIMEOUT from the BFF is a non-fatal refresh error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        String(input) === "/api/auth/refresh" ? envelope("BACKEND_TIMEOUT", 504) : envelope("INVALID_TOKEN", 401),
      ),
    );
    await expect(request(OVERVIEW)).rejects.toMatchObject({ status: 504, code: "BACKEND_TIMEOUT" });
    expect(redirect).not.toHaveBeenCalled();
  });
});

describe("request", () => {
  it("redirects on TOKEN_REVOKED without any refresh", async () => {
    const backend = installBackend({ refreshOutcome: "ok" });
    vi.stubGlobal("fetch", vi.fn(async () => envelope("TOKEN_REVOKED", 401)));
    await expect(request(OVERVIEW)).rejects.toMatchObject({ status: 401, code: "TOKEN_REVOKED" });
    expect(redirect).toHaveBeenCalledTimes(1);
    expect(backend.refreshCalls).toBe(0);
  });

  it("throws ApiError built from the envelope for other failures and does not redirect", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          { success: false, error: { code: "FORBIDDEN", message: "no", details: { a: 1 } } },
          { status: 403 },
        ),
      ),
    );
    await expect(request(OVERVIEW)).rejects.toMatchObject({
      status: 403,
      code: "FORBIDDEN",
      message: "no",
      details: { a: 1 },
    });
    expect(redirect).not.toHaveBeenCalled();
  });

  it("gives up after one retry when the retried call is still INVALID_TOKEN", async () => {
    setExp(nowSec() + 900);
    const fetchMock = vi.fn(async (input: RequestInfo | URL) =>
      String(input) === "/api/auth/refresh"
        ? Response.json({ success: true, data: {} })
        : envelope("INVALID_TOKEN", 401),
    );
    vi.stubGlobal("fetch", fetchMock);
    await expect(request(OVERVIEW)).rejects.toMatchObject({ code: "INVALID_TOKEN" });
    expect(fetchMock.mock.calls.map((c) => String(c[0]))).toEqual([OVERVIEW, "/api/auth/refresh", OVERVIEW]);
  });

  it("sends same-origin credentials", async () => {
    const fetchMock = vi.fn(async () => Response.json({ success: true }));
    vi.stubGlobal("fetch", fetchMock);
    await request(OVERVIEW, { method: "GET" });
    expect((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].credentials).toBe("same-origin");
  });
});

describe.each([
  ["navigator.locks", stubLocks],
  ["in-tab fallback (no navigator.locks)", () => undefined],
])("late 401s after the refresh finished (%s)", (_name, setup) => {
  beforeEach(setup);

  it("refreshes once even if the new trevora_exp looks stale to the local clock", async () => {
    const state = { refreshCalls: 0, ok: 0 };
    let valid = false;
    let index = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input) === "/api/auth/refresh") {
          state.refreshCalls += 1;
          await new Promise((r) => setTimeout(r, 10));
          valid = true;
          setExp(nowSec() + 10); // inside the leeway, as under client clock skew
          return Response.json({ success: true, data: {} });
        }
        const late = index++ >= 5;
        const rejected = !valid; // judged with the token the request carried
        if (late) await new Promise((r) => setTimeout(r, 60)); // 401 arrives after refresh resolved
        if (rejected) return envelope("INVALID_TOKEN", 401);
        state.ok += 1;
        return Response.json({ success: true });
      }),
    );
    const results = await Promise.all(Array.from({ length: 10 }, () => request(OVERVIEW)));
    expect(results.every((r) => r.ok)).toBe(true);
    expect(state.refreshCalls).toBe(1);
    expect(state.ok).toBe(10);
  });
});

describe("transient refresh failure", () => {
  it("surfaces ApiError without redirect and lets the next call refresh again", async () => {
    let refreshCalls = 0;
    let valid = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input) === "/api/auth/refresh") {
          refreshCalls += 1;
          if (refreshCalls === 1) return envelope("BACKEND_UNAVAILABLE", 502);
          valid = true;
          setExp(nowSec() + 900);
          return Response.json({ success: true, data: {} });
        }
        return valid ? Response.json({ success: true }) : envelope("INVALID_TOKEN", 401);
      }),
    );
    await expect(request(OVERVIEW)).rejects.toMatchObject({ status: 502, code: "BACKEND_UNAVAILABLE" });
    expect(redirect).not.toHaveBeenCalled();

    const res = await request(OVERVIEW);
    expect(res.ok).toBe(true);
    expect(refreshCalls).toBe(2);
  });
});

describe("dead session clears cookies before redirecting", () => {
  it("POSTs /api/auth/logout then redirects on TOKEN_REVOKED, even if the logout call fails", async () => {
    const order: string[] = [];
    redirect.mockImplementation(() => order.push("redirect"));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input) === "/api/auth/logout") {
          order.push(`logout:${init?.method}`);
          throw new TypeError("network");
        }
        return envelope("TOKEN_REVOKED", 401);
      }),
    );
    await expect(request(OVERVIEW)).rejects.toMatchObject({ code: "TOKEN_REVOKED" });
    expect(order).toEqual(["logout:POST", "redirect"]);
  });

  it("logout() renews a stale session, clears it server-side, then redirects", async () => {
    const order: string[] = [];
    redirect.mockImplementation(() => order.push("redirect"));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        order.push(String(input));
        setExp(nowSec() + 900);
        return Response.json({ success: true, data: {} });
      }),
    );
    await logout();
    expect(order).toEqual(["/api/auth/refresh", "/api/auth/logout", "redirect"]);
  });

  it("logout() ignores a failing refresh", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) =>
      String(input) === "/api/auth/refresh" ? envelope("INVALID_REFRESH_TOKEN", 401) : Response.json({ success: true }),
    ));
    await logout();
    expect(redirect).toHaveBeenCalledTimes(1);
  });
});

describe("startSessionRefresh", () => {
  it("refreshes leeway seconds before trevora_exp and stops when cancelled", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-09T10:00:00Z"));
    setExp(nowSec() + 300);
    const backend = installBackend({ refreshOutcome: "ok" });
    const stop = startSessionRefresh();

    await vi.advanceTimersByTimeAsync((300 - publicConfig.refreshLeewaySeconds) * 1000 - 1);
    expect(backend.refreshCalls).toBe(0);
    await vi.advanceTimersByTimeAsync(20);
    expect(backend.refreshCalls).toBe(1);

    stop();
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
    expect(backend.refreshCalls).toBe(1);
  });

  it("never schedules sooner than the floor and does not spin when trevora_exp stays unchanged", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-09T10:00:00Z"));
    setExp(nowSec() - 5000); // client clock far ahead of the server
    const fetchMock = vi.fn(async () => Response.json({ success: true, data: {} })); // exp unchanged
    vi.stubGlobal("fetch", fetchMock);
    const stop = startSessionRefresh();

    await vi.advanceTimersByTimeAsync(publicConfig.minRefreshDelaySeconds * 1000 - 1);
    expect(fetchMock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(10);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    stop();
  });
});
