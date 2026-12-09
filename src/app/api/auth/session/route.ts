import { callBackend, errorResponse, guarded, relayResponse } from "@/server/bff/forward";
import { readAccessToken } from "@/server/session";

export function GET(req: Request): Promise<Response> {
  return guarded(async () => {
    const accessToken = readAccessToken(req);
    if (!accessToken) return errorResponse(401, "UNAUTHENTICATED", "Belum login.");

    const upstream = await callBackend("me", { method: "GET" }, { accessToken, req });
    if (!upstream.ok) return relayResponse(upstream);

    const body: unknown = await upstream.json().catch(() => null);
    const user = (body as { data?: unknown } | null)?.data;
    if (typeof user !== "object" || user === null) {
      return errorResponse(502, "BAD_BACKEND_RESPONSE", "Respons backend tidak valid.");
    }
    return Response.json({ success: true, data: { user } }, { headers: { "Cache-Control": "no-store" } });
  });
}
