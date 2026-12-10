import { z } from "zod";

import { publicConfig } from "@/config/public";
import { ADMIN_ROLE, noStoreJson, notAdmin, parseJsonBody, upstreamErrorCode } from "@/server/bff/auth-util";
import { assertSameOrigin, callBackend, errorResponse, guarded, relayResponse } from "@/server/bff/forward";
import { clearMfaToken, readMfaToken, setTokens } from "@/server/session";

const CODE_PATTERN = new RegExp(`^\\d{${publicConfig.totpCodeLength}}$`);
const bodySchema = z.object({ code: z.string().regex(CODE_PATTERN), method: z.literal("email").optional() });

const isoDate = z.string().refine((v) => !Number.isNaN(Date.parse(v)), "invalid date");
const upstreamSchema = z.object({
  data: z.object({
    user: z.object({ role: z.string() }).loose(),
    tokens: z.object({
      access_token: z.string().min(1),
      access_token_expires_at: isoDate,
      refresh_token: z.string().min(1),
      refresh_token_expires_at: isoDate,
    }),
  }),
});

export function POST(req: Request): Promise<Response> {
  return guarded(async () => {
    const badOrigin = assertSameOrigin(req);
    if (badOrigin) return badOrigin;
    const body = await parseJsonBody(req, bodySchema);
    if (!body.ok) return body.res;
    const mfaToken = readMfaToken(req);
    if (!mfaToken) return errorResponse(401, "INVALID_MFA_TOKEN", "Sesi verifikasi tidak ditemukan.");

    const upstream = await callBackend(
      "auth/mfa/verify",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mfa_token: mfaToken, ...body.data }),
      },
      { req },
    );
    if (!upstream.ok) {
      const code = await upstreamErrorCode(upstream);
      const res = relayResponse(upstream);
      if (code === "INVALID_MFA_TOKEN") clearMfaToken(res, req);
      return res;
    }

    const parsed = upstreamSchema.safeParse(await upstream.json().catch(() => null));
    if (!parsed.success) return errorResponse(502, "BAD_BACKEND_RESPONSE", "Respons backend tidak valid.");
    const { user, tokens } = parsed.data.data;
    if (user.role !== ADMIN_ROLE) {
      const res = notAdmin();
      clearMfaToken(res, req);
      return res;
    }
    const res = noStoreJson({ success: true, data: { user } });
    setTokens(res, tokens, req);
    clearMfaToken(res, req);
    return res;
  });
}
