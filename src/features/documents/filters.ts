import { DOCUMENT_STATUSES } from "./schemas";

export type DocumentFilters = { status: string; traveller_id: string };

const ID_RE = /^[A-Za-z0-9-]{1,64}$/;
const DEFAULT_STATUS = "uploaded"; // the review queue

// Untrusted URL params -> backend-safe filters. No ?status= means the review queue, an explicit
// empty ?status= means "all", unknown values fall back to the queue.
export function parseDocumentFilters(params: URLSearchParams): DocumentFilters {
  const raw = params.get("status");
  const status = raw === "" ? "" : (DOCUMENT_STATUSES.find((s) => s === raw) ?? DEFAULT_STATUS);
  const traveller = params.get("traveller_id")?.trim() ?? "";
  return { status, traveller_id: ID_RE.test(traveller) ? traveller : "" };
}
