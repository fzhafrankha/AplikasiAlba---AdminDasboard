import { REASON_MAX_LENGTH } from "./schemas";

export type ReviewBody = { status: "verified" } | { status: "rejected"; reason: string };
export type ReviewParse = { ok: true; body: ReviewBody } | { ok: false; error: string };

// Validated BEFORE any request. The backend only checks that a rejected review has a non-empty
// reason, so whitespace is trimmed here; "verified" never sends a reason.
export function buildReviewBody(input: { decision: "verified" | "rejected" | ""; reason: string }): ReviewParse {
  if (input.decision === "") return { ok: false, error: "Pilih keputusan: terverifikasi atau tolak." };
  if (input.decision === "verified") return { ok: true, body: { status: "verified" } };
  const reason = input.reason.trim();
  if (reason === "") return { ok: false, error: "Alasan penolakan wajib diisi." };
  if (reason.length > REASON_MAX_LENGTH) return { ok: false, error: `Alasan penolakan maksimal ${REASON_MAX_LENGTH} karakter.` };
  return { ok: true, body: { status: "rejected", reason } };
}
