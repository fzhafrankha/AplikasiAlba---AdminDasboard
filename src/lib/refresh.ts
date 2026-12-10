import { publicConfig } from "@/config/public";

const LOCK_NAME = "trevora-refresh";
const REFRESH_URL = "/api/auth/refresh";

// Thrown when the refresh call fails. `fatal` means the session is gone (re-login needed).
export class SessionRefreshError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly fatal: boolean,
  ) {
    super(code);
    this.name = "SessionRefreshError";
  }
}

// trevora_exp: epoch seconds of access-token expiry, or null when absent/unreadable.
export function readSessionExpiry(): number | null {
  if (typeof document === "undefined") return null;
  for (const part of document.cookie.split(";")) {
    const eq = part.indexOf("=");
    if (eq > 0 && part.slice(0, eq).trim() === publicConfig.cookieNames.exp) {
      const value = Number(part.slice(eq + 1).trim());
      return Number.isFinite(value) && value > 0 ? value : null;
    }
  }
  return null;
}

function isFresh(exp: number | null, staleExp: number | null | undefined): boolean {
  if (exp === null) return false;
  // The caller's token was rejected (or its timer fired): a changed trevora_exp proves someone
  // renewed it, whatever this clock says. Comparing against local time here would loop under skew.
  if (staleExp !== undefined && staleExp !== null) return exp !== staleExp;
  return exp - Date.now() / 1000 > publicConfig.refreshLeewaySeconds;
}

async function callRefresh(): Promise<void> {
  // A timeout rejects with a TimeoutError (not a SessionRefreshError): callers treat it like a
  // network error, i.e. transient. The refresh is never retried here (the token is one-time-use).
  const res = await fetch(REFRESH_URL, {
    method: "POST",
    credentials: "same-origin",
    signal: AbortSignal.timeout(publicConfig.refreshTimeoutMs),
  });
  if (res.ok) return;
  const body: unknown = await res.json().catch(() => null);
  const code = (body as { error?: { code?: unknown } } | null)?.error?.code;
  throw new SessionRefreshError(
    res.status,
    typeof code === "string" ? code : "REFRESH_FAILED",
    res.status === 401 || res.status === 403,
  );
}

async function refreshIfStale(staleExp: number | null | undefined): Promise<void> {
  // Re-read after acquiring the lock: another tab may have refreshed while we waited.
  if (isFresh(readSessionExpiry(), staleExp)) return;
  await callRefresh();
}

let inflight: Promise<void> | null = null;

// The single gate for refreshing. Refresh tokens are one-time-use, so concurrent refreshes
// from several tabs would revoke the whole session: navigator.locks serializes them across
// tabs, one shared promise dedupes within this tab (and is the fallback without Web Locks).
// `staleExp`: the trevora_exp value seen when a request was rejected with INVALID_TOKEN.
export function ensureFreshSession(staleExp?: number | null): Promise<void> {
  if (inflight) return inflight;
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  const run = locks
    ? locks.request(LOCK_NAME, () => refreshIfStale(staleExp))
    : refreshIfStale(staleExp);
  const p: Promise<void> = Promise.resolve(run).finally(() => {
    if (inflight === p) inflight = null;
  });
  inflight = p;
  return p;
}

// Proactively renews the session `refreshLeewaySeconds` before trevora_exp. Returns a stop function.
export function startSessionRefresh(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  const schedule = (): void => {
    if (stopped) return;
    const exp = readSessionExpiry();
    if (exp === null) return; // unknown expiry: the 401 path will refresh when needed
    const delayMs = Math.max(
      publicConfig.minRefreshDelaySeconds * 1000,
      (exp - publicConfig.refreshLeewaySeconds) * 1000 - Date.now(),
    );
    timer = setTimeout(() => {
      ensureFreshSession(exp).then(() => {
        // Unchanged trevora_exp after a "successful" refresh: do not spin on it.
        if (readSessionExpiry() !== exp) schedule();
      }, () => undefined);
    }, delayMs);
  };

  schedule();
  return () => {
    stopped = true;
    if (timer !== undefined) clearTimeout(timer);
  };
}
