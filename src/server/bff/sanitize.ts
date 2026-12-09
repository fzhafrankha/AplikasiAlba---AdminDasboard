import { bffSanitizeMaxBytes } from "@/config/server";

import { declaredLengthExceeds, readLimited } from "./limited-body";

// Sensitive keys the BFF removes from each row of these LIST responses, so that opening a list
// never puts them in the browser (DevTools, HAR, extensions). Exact normalized paths only: the
// detail endpoints (admin/documents/{id}, admin/payments/{id}) deliberately keep file_url and
// proof_url because the click-to-reveal needs them. Query strings are not part of the path.
const LIST_ROW_STRIPPED_KEYS: Readonly<Record<string, readonly string[]>> = {
  "admin/documents": ["ocr_extracted_data"], // can hold passport numbers
  "admin/payments": ["proof_url"], // presigned URL, valid for minutes
};

export type SanitizeFailure = { tooLarge: true };

function isJsonResponse(res: Response): boolean {
  return (res.headers.get("content-type") ?? "").toLowerCase().includes("json");
}

function stripRows(payload: unknown, keys: readonly string[]): boolean {
  if (typeof payload !== "object" || payload === null) return false;
  const data = (payload as { data?: unknown }).data;
  if (!Array.isArray(data)) return false;
  for (const row of data) {
    if (typeof row !== "object" || row === null || Array.isArray(row)) continue;
    for (const key of keys) Reflect.deleteProperty(row, key);
  }
  return true;
}

// Returns the upstream response untouched when sanitizing does not apply, a rebuilt response with
// the sensitive keys removed otherwise, or SanitizeFailure when the body exceeds the parse cap
// (the caller answers 502 RESPONSE_TOO_LARGE: for a sensitive list, passing it through is wrong).
// Applies to successful JSON GET responses only. A body that does not parse as JSON, or whose
// `data` is not an array (an error envelope, `null`), is passed through unchanged.
export async function sanitizeListResponse(
  method: string,
  normalizedPath: string,
  upstream: Response,
): Promise<Response | SanitizeFailure> {
  const keys = LIST_ROW_STRIPPED_KEYS[normalizedPath];
  if (method !== "GET" || keys === undefined || !upstream.ok || !isJsonResponse(upstream)) {
    return upstream;
  }
  if (declaredLengthExceeds(upstream.headers, bffSanitizeMaxBytes)) {
    await upstream.body?.cancel().catch(() => undefined);
    return { tooLarge: true };
  }
  const bytes = await readLimited(upstream.body, bffSanitizeMaxBytes);
  if (bytes === null) return { tooLarge: true };

  let out: BodyInit = bytes;
  try {
    const payload: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (stripRows(payload, keys)) out = JSON.stringify(payload);
  } catch {
    // not JSON after all: relay the original bytes
  }
  return new Response(out, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: upstream.headers, // relayResponse drops content-length/encoding; content-type kept
  });
}
