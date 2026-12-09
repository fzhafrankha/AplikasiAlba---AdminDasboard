import { assertSameOrigin, callBackend, guarded } from "@/server/bff/forward";
import { clearSession, readAccessToken, readRefreshToken } from "@/server/session";

export function POST(req: Request): Promise<Response> {
  return guarded(async () => {
    const badOrigin = assertSameOrigin(req);
    if (badOrigin) return badOrigin;

    const accessToken = readAccessToken(req);
    const refreshToken = readRefreshToken(req);
    // Best effort: the local session is cleared even if the backend cannot be told.
    if (accessToken && refreshToken) {
      await callBackend(
        "auth/logout",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ refresh_token: refreshToken }),
        },
        { accessToken, req },
      );
    }
    const res = Response.json(
      { success: true, data: { logged_out: true } },
      { headers: { "Cache-Control": "no-store" } },
    );
    clearSession(res, req);
    return res;
  });
}
