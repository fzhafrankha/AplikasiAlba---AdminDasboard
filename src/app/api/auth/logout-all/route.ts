import { assertSameOrigin, guarded } from "@/server/bff/forward";
import { endSessionsVia } from "@/server/bff/session-ending";

export function POST(req: Request): Promise<Response> {
  return guarded(async () => assertSameOrigin(req) ?? endSessionsVia(req, "auth/logout-all"));
}
