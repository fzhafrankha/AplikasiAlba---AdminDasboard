import { PAYMENT_STATUSES } from "./limits";
import type { PaymentFilters } from "./queries";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const FIRST_PAGE = 1;

function validDate(value: string | null): string {
  return value !== null && DATE_PATTERN.test(value) ? value : "";
}

// Filters live in the URL (the overview links to /payments?status=submitted). Anything unknown or
// malformed is dropped instead of being sent to the backend.
export function parseFilters(params: URLSearchParams): PaymentFilters {
  const status = params.get("status") ?? "";
  const page = Number(params.get("page"));
  return {
    status: (PAYMENT_STATUSES as readonly string[]).includes(status) ? status : "",
    date_from: validDate(params.get("date_from")),
    date_to: validDate(params.get("date_to")),
    page: Number.isInteger(page) && page > FIRST_PAGE ? page : FIRST_PAGE,
  };
}

export function buildHref(base: string, filters: PaymentFilters): string {
  const params = new URLSearchParams();
  if (filters.status) params.set("status", filters.status);
  if (filters.date_from) params.set("date_from", filters.date_from);
  if (filters.date_to) params.set("date_to", filters.date_to);
  if (filters.page > FIRST_PAGE) params.set("page", String(filters.page));
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}
