import { ensureFreshSession, readSessionExpiry, SessionRefreshError } from "./refresh";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: unknown = null,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const DEAD_SESSION_CODES = new Set(["TOKEN_REVOKED", "INVALID_REFRESH_TOKEN"]);
const LOGIN_PATH = "/login";

function defaultRedirectToLogin(): void {
  // Full navigation on purpose: it also drops all in-memory client state.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  if (window.location.pathname !== LOGIN_PATH) window.location.assign(LOGIN_PATH);
}

let redirectToLogin: () => void = defaultRedirectToLogin;

// For pages that have just ended the session themselves.
export function goToLogin(): void {
  redirectToLogin();
}

// Lets the app shell (and tests) replace how a dead session is handled.
export function setRedirectToLogin(fn: () => void): void {
  redirectToLogin = fn;
}

type Envelope = { code: string; message: string; details: unknown };

async function readEnvelope(res: Response): Promise<Envelope> {
  const body: unknown = await res.clone().json().catch(() => null);
  const err = (body as { error?: Partial<Envelope> } | null)?.error;
  return {
    code: typeof err?.code === "string" ? err.code : "HTTP_ERROR",
    message: typeof err?.message === "string" ? err.message : res.statusText || "Permintaan gagal.",
    details: err?.details ?? null,
  };
}

function send(path: string, init: RequestInit | undefined): Promise<Response> {
  return fetch(path, { ...init, credentials: "same-origin" });
}

const LOGOUT_URL = "/api/auth/logout";
let clearing: Promise<void> | null = null;

// Best effort: asks the server to clear the httpOnly cookies JS cannot touch. Uses fetch
// directly (not request) so a failure can never recurse into the retry/redirect logic.
function clearServerSession(): Promise<void> {
  clearing ??= fetch(LOGOUT_URL, { method: "POST", credentials: "same-origin" })
    .then(() => undefined, () => undefined)
    .finally(() => {
      clearing = null;
    });
  return clearing;
}

// Explicit user logout: renew the session first (the backend revoke needs a live access
// token), then clear it server-side, then go to /login.
export async function logout(): Promise<void> {
  await ensureFreshSession().catch(() => undefined);
  await clearServerSession();
  redirectToLogin();
}

async function sessionDead(code: string): Promise<never> {
  await clearServerSession();
  redirectToLogin();
  throw new ApiError(401, code, "Sesi berakhir, silakan login ulang.");
}

// The single client transport. On 401 INVALID_TOKEN it refreshes once through the shared
// gate and retries once; a dead session redirects to /login. Resolves only with ok responses.
export async function request(path: string, init?: RequestInit): Promise<Response> {
  const expBefore = readSessionExpiry();
  let res = await send(path, init);
  let env: Envelope | null = null;

  if (res.status === 401) {
    env = await readEnvelope(res);
    if (env.code === "INVALID_TOKEN") {
      try {
        await ensureFreshSession(expBefore);
      } catch (err) {
        if (err instanceof SessionRefreshError && err.fatal) return await sessionDead(err.code);
        throw err instanceof SessionRefreshError
          ? new ApiError(err.status, err.code, "Gagal memperbarui sesi.")
          : err;
      }
      res = await send(path, init);
      env = res.ok ? null : await readEnvelope(res);
    }
  }

  if (res.ok) return res;
  env ??= await readEnvelope(res);
  if (DEAD_SESSION_CODES.has(env.code)) return await sessionDead(env.code);
  throw new ApiError(res.status, env.code, env.message, env.details);
}
