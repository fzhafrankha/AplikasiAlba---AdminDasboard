import { ACCOUNT_ROLES, ACCOUNT_STATUSES, FILTER_PARAMS, PAGE_PARAM } from "./constants";
import type { UserFilters } from "./queries";

type ParamsLike = { get(name: string): string | null; toString(): string };

function oneOf(value: string | null, allowed: readonly string[]): string {
  return value !== null && allowed.includes(value) ? value : "";
}

// URL -> filters. Unknown role/status values and bad page numbers are ignored, not forwarded.
export function parseFilters(params: ParamsLike): UserFilters {
  const page = Number(params.get(PAGE_PARAM));
  return {
    role: oneOf(params.get("role"), ACCOUNT_ROLES),
    status: oneOf(params.get("status"), ACCOUNT_STATUSES),
    search: (params.get("search") ?? "").trim(),
    page: Number.isInteger(page) && page >= 1 ? page : 1,
  };
}

// Applies changes to the current query string. undefined / "" removes a key. Page 1 is the default
// and is never written.
export function buildQuery(params: ParamsLike, changes: Partial<Record<(typeof FILTER_PARAMS)[number] | "page", string | number | undefined>>): string {
  const next = new URLSearchParams(params.toString());
  for (const [key, value] of Object.entries(changes)) {
    if (value === undefined || value === "" || (key === PAGE_PARAM && value === 1)) next.delete(key);
    else next.set(key, String(value));
  }
  return next.toString();
}
