import { z } from "zod";

import { assertSameOrigin, callBackend, errorResponse, guarded, relayResponse } from "@/server/bff/forward";
import { noStoreJson, notAdmin, parseJsonBody } from "@/server/bff/auth-util";
import { setMfaToken } from "@/server/session";

const bodySchema = z.object({ identifier: z.string().min(1), password: z.string().min(1) });

const upstreamSchema = z.object({
  data: z.object({
    mfa_required: z.boolean().optional(),
    mfa_setup_required: z.boolean().optional(),
    mfa_email_available: z.boolean().optional(),
    mfa_token: z.string().min(1).optional(),
    user: z.unknown().optional(),
    tokens: z.unknown().optional(),
  }),
});

export function POST(req: Request): Promise<Response> {
  return guarded(async () => {
    const badOrigin = assertSameOrigin(req);
    if (badOrigin) return badOrigin;
    const body = await parseJsonBody(req, bodySchema);
    if (!body.ok) return body.res;

    const upstream = await callBackend(
      "auth/login",
      { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body.data) },
      { req },
    );
    if (!upstream.ok) return relayResponse(upstream);

    const parsed = upstreamSchema.safeParse(await upstream.json().catch(() => null));
    if (!parsed.success) return errorResponse(502, "BAD_BACKEND_RESPONSE", "Respons backend tidak valid.");
    const { mfa_required, mfa_setup_required, mfa_email_available, mfa_token, user, tokens } = parsed.data.data;

    if (mfa_required === true && mfa_token !== undefined) {
      const res = noStoreJson({
        success: true,
        data: {
          mfa_required: true,
          mfa_setup_required: mfa_setup_required ?? false,
          ...(mfa_email_available ? { mfa_email_available } : {}),
        },
      });
      setMfaToken(res, mfa_token, req);
      return res;
    }
    // Only admins get an MFA step. A response with tokens/user is a non-admin account: drop it.
    if (tokens !== undefined || user !== undefined) return notAdmin();
    return errorResponse(502, "BAD_BACKEND_RESPONSE", "Respons backend tidak valid.");
  });
}
