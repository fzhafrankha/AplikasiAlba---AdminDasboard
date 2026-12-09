import { BOOKING_STATUSES } from "./schemas";

export type BookingFilters = {
  status: string;
  traveller_id: string;
  tourguide_id: string; // guide PROFILE id, not a user id
  tour_schedule_id: string;
  date_from: string; // YYYY-MM-DD, filters created_at
  date_to: string;
};

export const EMPTY_FILTERS: BookingFilters = {
  status: "",
  traveller_id: "",
  tourguide_id: "",
  tour_schedule_id: "",
  date_from: "",
  date_to: "",
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ID_RE = /^[A-Za-z0-9-]{1,64}$/;

const date = (raw: string | null): string => (raw !== null && DATE_RE.test(raw) ? raw : "");
const id = (raw: string | null): string => (raw !== null && ID_RE.test(raw.trim()) ? raw.trim() : "");

// Narrow untrusted URL params to values the backend accepts; anything else becomes "no filter".
export function parseBookingFilters(params: URLSearchParams): BookingFilters {
  const status = params.get("status");
  return {
    status: BOOKING_STATUSES.find((s) => s === status) ?? "",
    traveller_id: id(params.get("traveller_id")),
    tourguide_id: id(params.get("tourguide_id")),
    tour_schedule_id: id(params.get("tour_schedule_id")),
    date_from: date(params.get("date_from")),
    date_to: date(params.get("date_to")),
  };
}
