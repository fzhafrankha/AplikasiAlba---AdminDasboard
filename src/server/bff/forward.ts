import { getServerConfig } from "@/config/server";

import { isAllowed, normalizePath } from "./allowlist";

const SAFE_METHODS = new Set(["GET", "HEAD"]);
const CLIENT_HEADER_PREFIX = "x-alba-";
// Request headers we pass on from the browser; everything else is dropped.
const FORWARDED_REQUEST_HEADERS = ["content-type", "idempotency-key"] as const;
// fetch() already decoded the body, so length/encoding no longer describe it.
const STRIPPED_RESPONSE_HEADERS = new Set([
  "set-cookie",
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "content-length",
  "content-encoding",
]);

export function errorResponse(status: number, code: string, message: string): Response {
  return Response.json(
    { success: false, error: { code, message, details: null } },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function clientIp(req: Request): string | null {
  const cf = req.headers.get("cf-connecting-ip")?.trim();
  if (cf) return cf;
  // Fallback for local dev only: untrusted when Cloudflare supplies cf-connecting-ip.
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded ? forwarded : null;
}

function originMatches(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host === new URL(req.url).host;
  } catch {
    return false;
  }
}

// Sends a request to the backend with the BFF identity headers. No Origin or
// allowlist checks: callers (forward, auth routes) are responsible for those.
export async function callBackend(
  path: string,
  init: RequestInit,
  opts?: { accessToken?: string | null; req?: Request },
): Promise<Response> {
  const config = getServerConfig();
  const headers = new Headers(init.headers);
  for (const name of [...headers.keys()]) {
    if (name.startsWith(CLIENT_HEADER_PREFIX)) headers.delete(name);
  }
  headers.set("X-Alba-BFF-Secret", config.bffSecret);
  if (opts?.req) {
    const ip = clientIp(opts.req);
    if (ip) headers.set("X-Alba-Client-IP", ip);
    const ua = opts.req.headers.get("user-agent");
    if (ua) headers.set("X-Alba-Client-UA", ua);
  }
  if (opts?.accessToken) headers.set("Authorization", `Bearer ${opts.accessToken}`);

  const url = `${config.apiBaseUrl.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
  try {
    return await fetch(url, { ...init, headers, redirect: "manual" });
  } catch {
    return errorResponse(502, "BACKEND_UNAVAILABLE", "Backend tidak dapat dihubungi.");
  }
}

export async function forward(
  req: Request,
  path: string[],
  accessToken: string | null,
): Promise<Response> {
  const method = req.method.toUpperCase();
  const joined = path.join("/");
  const normalized = normalizePath(joined);
  if (normalized === null || !isAllowed(method, joined)) {
    return errorResponse(404, "ROUTE_NOT_FOUND", "Rute tidak ditemukan.");
  }
  if (!SAFE_METHODS.has(method) && !originMatches(req)) {
    return errorResponse(403, "BAD_ORIGIN", "Origin tidak diizinkan.");
  }

  const headers = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = req.headers.get(name);
    if (value) headers.set(name, value);
  }
  const init: RequestInit = { method, headers };
  if (!SAFE_METHODS.has(method)) init.body = await req.arrayBuffer();

  const backendPath = normalized.split("/").map(encodeURIComponent).join("/");
  const upstream = await callBackend(`${backendPath}${new URL(req.url).search}`, init, {
    accessToken,
    req,
  });
  const out = new Headers();
  upstream.headers.forEach((value, name) => {
    if (!STRIPPED_RESPONSE_HEADERS.has(name.toLowerCase())) out.set(name, value);
  });
  out.set("Cache-Control", "no-store");
  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: out,
  });
}
