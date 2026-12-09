import { errorResponse, forward } from "@/server/bff/forward";
import { readAccessToken } from "@/server/session";

type RouteContext = { params: Promise<{ path: string[] }> };

// Never refreshes: an expired token surfaces as 401 INVALID_TOKEN and the browser
// refreshes through the single gate in src/lib/refresh.ts.
async function handle(req: Request, ctx: RouteContext): Promise<Response> {
  const { path } = await ctx.params;
  return forward(req, path, readAccessToken(req));
}

function options(): Response {
  return errorResponse(405, "METHOD_NOT_ALLOWED", "Metode tidak diizinkan.");
}

export {
  handle as GET,
  handle as POST,
  handle as PATCH,
  handle as PUT,
  handle as DELETE,
  options as OPTIONS,
};
