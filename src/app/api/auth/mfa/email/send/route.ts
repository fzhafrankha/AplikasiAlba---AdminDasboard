import { upstreamErrorCode } from "@/server/bff/auth-util";
import { assertSameOrigin, callBackend, errorResponse, guarded, relayResponse } from "@/server/bff/forward";
import { clearMfaToken, readMfaToken } from "@/server/session";

// Asks the backend to mail a sign-in code to the admin's backup address.
export function POST(req: Request): Promise<Response> {
  return guarded(async () => {
    const badOrigin = assertSameOrigin(req);
    if (badOrigin) return badOrigin;
    const mfaToken = readMfaToken(req);
    if (!mfaToken) return errorResponse(401, "INVALID_MFA_TOKEN", "Sesi verifikasi tidak ditemukan.");

    const upstream = await callBackend(
      "auth/mfa/email/send",
      { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mfa_token: mfaToken }) },
      { req },
    );
    const code = upstream.ok ? null : await upstreamErrorCode(upstream);
    const res = relayResponse(upstream);
    if (code === "INVALID_MFA_TOKEN") clearMfaToken(res, req);
    return res;
  });
}
