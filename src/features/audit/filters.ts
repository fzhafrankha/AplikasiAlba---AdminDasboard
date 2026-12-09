import { FIRST_PAGE } from "./constants";

// GET /admin/audit-logs?actor_user_id=&action=&date_from=&date_to=&page=&per_page=
// The backend silently ignores a malformed date and does not validate the actor id, so everything is checked here.
export type AuditFilters = { actor: string; action: string; from: string; to: string; page: number };
export type FilterErrors = Partial<Record<"actor" | "from" | "to" | "range", string>>;

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isRealDate(value: string): boolean {
  const match = DATE_PATTERN.exec(value);
  if (!match) return false;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export function readFilters(params: URLSearchParams): AuditFilters {
  const page = Number(params.get("page"));
  return {
    actor: params.get("actor_user_id") ?? "",
    action: params.get("action") ?? "",
    from: params.get("date_from") ?? "",
    to: params.get("date_to") ?? "",
    page: Number.isInteger(page) && page >= FIRST_PAGE ? page : FIRST_PAGE,
  };
}

// Empty object means valid. All filters are optional.
export function validateFilters(f: AuditFilters): FilterErrors {
  const errors: FilterErrors = {};
  if (f.actor !== "" && !UUID_PATTERN.test(f.actor)) errors.actor = "ID admin harus berupa UUID.";
  if (f.from !== "" && !isRealDate(f.from)) errors.from = "Tanggal mulai harus berformat YYYY-MM-DD.";
  if (f.to !== "" && !isRealDate(f.to)) errors.to = "Tanggal akhir harus berformat YYYY-MM-DD.";
  // ISO dates compare correctly as strings once both are valid.
  if (!errors.from && !errors.to && f.from !== "" && f.to !== "" && f.from > f.to) {
    errors.range = "Tanggal mulai tidak boleh setelah tanggal akhir.";
  }
  return errors;
}

export const isValid = (errors: FilterErrors): boolean => Object.keys(errors).length === 0;

// Same keys as the backend, so this serves as both the page URL and the API query. Empty filters are omitted.
export function toQuery(f: AuditFilters, withPage: boolean): URLSearchParams {
  const params = new URLSearchParams();
  if (f.actor !== "") params.set("actor_user_id", f.actor);
  if (f.action !== "") params.set("action", f.action);
  if (f.from !== "") params.set("date_from", f.from);
  if (f.to !== "") params.set("date_to", f.to);
  if (withPage && f.page > FIRST_PAGE) params.set("page", String(f.page));
  return params;
}
