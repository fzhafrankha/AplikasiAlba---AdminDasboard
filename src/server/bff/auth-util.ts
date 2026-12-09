import { z } from "zod";

import { errorResponse } from "./forward";

export async function upstreamErrorCode(upstream: Response): Promise<string | null> {
  const body: unknown = await upstream.clone().json().catch(() => null);
  const code = (body as { error?: { code?: unknown } } | null)?.error?.code;
  return typeof code === "string" ? code : null;
}

// Parses the JSON body against a schema; the failure is a 422 envelope ready to return.
export async function parseJsonBody<T extends z.ZodType>(
  req: Request,
  schema: T,
): Promise<{ ok: true; data: z.infer<T> } | { ok: false; res: Response }> {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  return parsed.success
    ? { ok: true, data: parsed.data }
    : { ok: false, res: errorResponse(422, "VALIDATION_ERROR", "Data yang dikirim tidak valid.") };
}

export function noStoreJson(body: unknown): Response {
  return Response.json(body, { headers: { "Cache-Control": "no-store" } });
}

export const ADMIN_ROLE = "admin";
export function notAdmin(): Response {
  return errorResponse(403, "NOT_ADMIN", "Akun ini tidak memiliki akses ke dasbor admin.");
}
