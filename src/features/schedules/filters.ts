import { ID_FILTER_MAX, SCHEDULE_STATUSES } from "./constants";

export type ScheduleFilters = {
  status: string;
  destination_id: string;
  tourguide_id: string;
  date: string;
  upcoming: boolean;
};

export const EMPTY_FILTERS: ScheduleFilters = { status: "", destination_id: "", tourguide_id: "", date: "", upcoming: false };

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function id(value: string | null): string {
  return (value ?? "").trim().slice(0, ID_FILTER_MAX);
}

// URL -> filters. Unknown status, malformed date and upcoming other than "true" are dropped, not forwarded.
export function parseFilters(params: { get(name: string): string | null }): ScheduleFilters {
  const status = params.get("status") ?? "";
  const date = params.get("date") ?? "";
  return {
    status: (SCHEDULE_STATUSES as readonly string[]).includes(status) ? status : "",
    destination_id: id(params.get("destination_id")),
    tourguide_id: id(params.get("tourguide_id")),
    date: DATE.test(date) ? date : "",
    upcoming: params.get("upcoming") === "true",
  };
}
