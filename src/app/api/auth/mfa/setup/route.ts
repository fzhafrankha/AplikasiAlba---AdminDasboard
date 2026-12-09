import { z } from "zod";

import { noStoreJson, upstreamErrorCode } from "@/server/bff/auth-util";
import { assertSameOrigin, callBackend, errorResponse, guarded, relayResponse } from "@/server/bff/forward";
import { clearMfaToken, readMfaToken } from "@/server/session";

const upstreamSchema = z.object({
  data: z.object({ secret: z.string().min(1), otpauth_url: z.string().min(1) }),
});

export function POST(req: Request): Promise<Response> {
  return guarded(async () => {
    const badOrigin = assertSameOrigin(req);
    if (badOrigin) return badOrigin;
    const mfaToken = readMfaToken(req);
    if (!mfaToken) return errorResponse(401, "INVALID_MFA_TOKEN", "Sesi verifikasi tidak ditemukan.");

    const upstream = await callBackend(
      "auth/mfa/setup",
      { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mfa_token: mfaToken }) },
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
    const { secret, otpauth_url } = parsed.data.data;
    return noStoreJson({ success: true, data: { secret, otpauth_url } });
  });
}
