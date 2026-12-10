import { publicConfig } from "@/config/public";

export type TokenPair = {
  access_token: string;
  access_token_expires_at: string;
  refresh_token: string;
  refresh_token_expires_at: string;
};

const { access, refresh, exp, mfa } = publicConfig.cookieNames;
const AUTH_PATH = "/api/auth";

type CookieOpts = { path: string; httpOnly: boolean; maxAge: number; secure: boolean };

function serialize(name: string, value: string, o: CookieOpts): string {
  const parts = [`${name}=${value}`, `Path=${o.path}`, `Max-Age=${o.maxAge}`, "SameSite=Strict"];
  if (o.httpOnly) parts.push("HttpOnly");
  if (o.secure) parts.push("Secure");
  return parts.join("; ");
}

// Secure everywhere except plain http://localhost (browsers drop Secure cookies there).
function isSecure(req?: Request): boolean {
  if (!req) return true;
  const url = new URL(req.url);
  return !(url.protocol === "http:" && url.hostname === "localhost");
}

function parseExpiry(iso: string): number {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) throw new Error("invalid token expiry timestamp");
  return ms;
}

// trevora_at and trevora_exp live as long as the refresh token, not the access token: once the
// access JWT expires the backend must still see it and answer INVALID_TOKEN (which triggers
// the client refresh); a vanished cookie would give an indistinguishable 401 instead.
export function setTokens(res: Response, t: TokenPair, req?: Request): void {
  const now = Date.now();
  const accessExpMs = parseExpiry(t.access_token_expires_at);
  const maxAge = Math.max(0, Math.floor((parseExpiry(t.refresh_token_expires_at) - now) / 1000));
  const secure = isSecure(req);
  res.headers.append(
    "Set-Cookie",
    serialize(access, t.access_token, { path: "/", httpOnly: true, maxAge, secure }),
  );
  res.headers.append(
    "Set-Cookie",
    serialize(refresh, t.refresh_token, { path: AUTH_PATH, httpOnly: true, maxAge, secure }),
  );
  res.headers.append(
    "Set-Cookie",
    serialize(exp, String(Math.floor(accessExpMs / 1000)), {
      path: "/",
      httpOnly: false,
      maxAge,
      secure,
    }),
  );
}

// mfa_token never reaches browser JS: it lives only in this short, /api/auth-scoped cookie.
export function setMfaToken(res: Response, mfaToken: string, req?: Request): void {
  res.headers.append(
    "Set-Cookie",
    serialize(mfa, mfaToken, {
      path: AUTH_PATH,
      httpOnly: true,
      maxAge: publicConfig.mfaCookieMaxAgeSeconds,
      secure: isSecure(req),
    }),
  );
}

function clearMfaCookie(res: Response, secure: boolean): void {
  res.headers.append("Set-Cookie", serialize(mfa, "", { path: AUTH_PATH, httpOnly: true, maxAge: 0, secure }));
}

export function clearMfaToken(res: Response, req?: Request): void {
  clearMfaCookie(res, isSecure(req));
}

export function clearSession(res: Response, req?: Request): void {
  const secure = isSecure(req);
  const base = { maxAge: 0, secure };
  res.headers.append("Set-Cookie", serialize(access, "", { ...base, path: "/", httpOnly: true }));
  res.headers.append("Set-Cookie", serialize(refresh, "", { ...base, path: AUTH_PATH, httpOnly: true }));
  res.headers.append("Set-Cookie", serialize(exp, "", { ...base, path: "/", httpOnly: false }));
  clearMfaCookie(res, secure);
}

function readCookie(req: Request, name: string): string | null {
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const eq = part.indexOf("=");
    if (eq > 0 && part.slice(0, eq).trim() === name) {
      const value = part.slice(eq + 1).trim();
      return value === "" ? null : value;
    }
  }
  return null;
}

export function readAccessToken(req: Request): string | null {
  return readCookie(req, access);
}

export function readMfaToken(req: Request): string | null {
  return readCookie(req, mfa);
}

export function readRefreshToken(req: Request): string | null {
  return readCookie(req, refresh);
}
