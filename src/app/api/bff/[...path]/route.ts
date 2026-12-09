import { forward } from "@/server/bff/forward";

type RouteContext = { params: Promise<{ path: string[] }> };

async function handle(req: Request, ctx: RouteContext): Promise<Response> {
  const { path } = await ctx.params;
  // Task 3 supplies the access token from the session cookie.
  return forward(req, path, null);
}

export { handle as GET, handle as POST, handle as PATCH, handle as PUT, handle as DELETE };
