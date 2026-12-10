import { clearSession, readAccessToken } from "@/server/session";

import { callBackend, errorResponse, relayResponse } from "./forward";

// For account actions after which the backend has revoked every refresh token: on success the
// browser session is dropped too.
export async function endSessionsVia(req: Request, path: string, body?: unknown): Promise<Response> {
  const accessToken = readAccessToken(req);
  // INVALID_TOKEN makes the client refresh once and retry.
  if (!accessToken) return errorResponse(401, "INVALID_TOKEN", "Sesi kedaluwarsa.");

  const upstream = await callBackend(
    path,
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) },
    { accessToken, req },
  );
  const res = relayResponse(upstream);
  if (upstream.ok) clearSession(res, req);
  return res;
}
