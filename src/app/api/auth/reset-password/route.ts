import { z } from "zod";

import { assertSameOrigin, callBackend, guarded, relayResponse } from "@/server/bff/forward";
import { parseJsonBody } from "@/server/bff/auth-util";

const bodySchema = z.object({ email: z.string().min(1), code: z.string().min(1), new_password: z.string().min(1) });

export function POST(req: Request): Promise<Response> {
  return guarded(async () => {
    const badOrigin = assertSameOrigin(req);
    if (badOrigin) return badOrigin;
    const body = await parseJsonBody(req, bodySchema);
    if (!body.ok) return body.res;

    return relayResponse(
      await callBackend(
        "auth/reset-password",
        { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body.data) },
        { req },
      ),
    );
  });
}
