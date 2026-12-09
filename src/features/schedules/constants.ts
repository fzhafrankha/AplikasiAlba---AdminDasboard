export const SCHEDULE_STATUSES = ["draft", "published", "full", "cancelled", "completed"] as const;
export type ScheduleStatus = (typeof SCHEDULE_STATUSES)[number];

export const FIRST_PAGE = 1;
export const LIST_PATH = "/schedules";

// A closed schedule can no longer be edited or cancelled (backend SCHEDULE_CLOSED).
export const CLOSED_STATUSES: readonly string[] = ["cancelled", "completed"];

// Backend limits (tourguide.ScheduleRequest / CancelScheduleRequest).
export const TITLE_MIN = 3;
export const TITLE_MAX = 150;
export const DESCRIPTION_MAX = 10000;
export const MEETING_POINT_MAX = 255;
export const CAPACITY_MIN = 1;
export const CAPACITY_MAX = 500;
export const PRICE_MAX_DECIMALS = 2;
export const CANCEL_REASON_MIN = 3;
export const CANCEL_REASON_MAX = 255;
export const ID_FILTER_MAX = 64;
