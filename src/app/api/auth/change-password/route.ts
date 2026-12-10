import { z } from "zod";

import { publicConfig } from "@/config/public";
import { parseJsonBody } from "@/server/bff/auth-util";
import { assertSameOrigin, guarded } from "@/server/bff/forward";
import { endSessionsVia } from "@/server/bff/session-ending";

const bodySchema = z.object({
  current_password: z.string().min(1).max(publicConfig.passwordMaxLength),
  new_password: z.string().min(publicConfig.passwordMinLength).max(publicConfig.passwordMaxLength),
});

export function POST(req: Request): Promise<Response> {
  return guarded(async () => {
    const badOrigin = assertSameOrigin(req);
    if (badOrigin) return badOrigin;
    const body = await parseJsonBody(req, bodySchema);
    if (!body.ok) return body.res;
    return endSessionsVia(req, "auth/change-password", body.data);
  });
}
