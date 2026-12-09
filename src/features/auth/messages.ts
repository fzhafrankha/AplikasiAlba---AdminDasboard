import { messageFor } from "@/lib/errors";

export const FALLBACK_AUTH_ERROR = "Terjadi kesalahan. Coba lagi.";

// Auth wording lives in the shared error map (src/lib/errors.ts); this only supplies the fallback.
export function authErrorMessage(code: string): string {
  return messageFor(code, FALLBACK_AUTH_ERROR);
}
