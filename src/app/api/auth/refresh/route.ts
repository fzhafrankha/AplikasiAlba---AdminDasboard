import { z } from "zod";

import { assertSameOrigin, callBackend, errorResponse, guarded, relayResponse } from "@/server/bff/forward";
import { clearSession, readRefreshToken, setTokens } from "@/server/session";

const FATAL_CODES = new Set(["INVALID_REFRESH_TOKEN", "TOKEN_REVOKED"]);

const refreshSchema = z.object({
  data: z.object({
    tokens: z.object({
      access_token: z.string().min(1),
      access_token_expires_at: z.string(),
      refresh_token: z.string().min(1),
      refresh_token_expires_at: z.string(),
    }),
  }),
});

async function errorCode(upstream: Response): Promise<string | null> {
  const body: unknown = await upstream.clone().json().catch(() => null);
  const code = (body as { error?: { code?: unknown } } | null)?.error?.code;
  return typeof code === "string" ? code : null;
}

// The only place the server refreshes a session. The browser serializes calls to it
// (src/lib/refresh.ts): refresh tokens are one-time-use and reuse revokes every session.
export function POST(req: Request): Promise<Response> {
  return guarded(async () => {
    const badOrigin = assertSameOrigin(req);
    if (badOrigin) return badOrigin;

    const refreshToken = readRefreshToken(req);
    if (!refreshToken) {
      const res = errorResponse(401, "INVALID_REFRESH_TOKEN", "Sesi tidak ditemukan.");
      clearSession(res, req);
      return res;
    }

    const upstream = await callBackend(
      "auth/refresh",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ refresh_token: refreshToken }),
      },
      { req },
    );
    if (!upstream.ok) {
      const code = await errorCode(upstream);
      const res = relayResponse(upstream);
      if (code !== null && FATAL_CODES.has(code)) clearSession(res, req);
      return res;
    }

    const parsed = refreshSchema.safeParse(await upstream.json().catch(() => null));
    if (!parsed.success) {
      return errorResponse(502, "BAD_BACKEND_RESPONSE", "Respons backend tidak valid.");
    }
    const { tokens } = parsed.data.data;
    const res = Response.json(
      { success: true, data: { expires_at: tokens.access_token_expires_at } },
      { headers: { "Cache-Control": "no-store" } },
    );
    setTokens(res, tokens, req);
    return res;
  });
}
