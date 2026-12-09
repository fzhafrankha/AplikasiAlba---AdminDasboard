// Revenue filters: parsing from the URL, validation, and the query string shared by the URL and the API.

export type RevenueFilters = { from: string; to: string; tourguideId: string; destinationId: string };
export type FilterErrors = Partial<Record<keyof RevenueFilters | "range", string>>;

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAD = 2;

const pad = (n: number): string => String(n).padStart(PAD, "0");
const isoDate = (y: number, monthIndex: number, day: number): string => `${y}-${pad(monthIndex + 1)}-${pad(day)}`;

// Local calendar date of the admin (not UTC), first of the current month through today.
export function defaultRange(now: Date = new Date()): { from: string; to: string } {
  const y = now.getFullYear();
  const m = now.getMonth();
  return { from: isoDate(y, m, 1), to: isoDate(y, m, now.getDate()) };
}

// A missing param means "default"; a present-but-empty one stays empty and fails validation.
export function readFilters(params: URLSearchParams, now: Date = new Date()): RevenueFilters {
  const range = defaultRange(now);
  return {
    from: params.get("from") ?? range.from,
    to: params.get("to") ?? range.to,
    tourguideId: params.get("tourguide_id") ?? "",
    destinationId: params.get("destination_id") ?? "",
  };
}

function isRealDate(value: string): boolean {
  const match = DATE_PATTERN.exec(value);
  if (!match) return false;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

// Empty object means valid.
export function validateFilters(f: RevenueFilters): FilterErrors {
  const errors: FilterErrors = {};
  if (f.from === "") errors.from = "Tanggal mulai wajib diisi.";
  else if (!isRealDate(f.from)) errors.from = "Tanggal mulai harus berformat YYYY-MM-DD.";
  if (f.to === "") errors.to = "Tanggal akhir wajib diisi.";
  else if (!isRealDate(f.to)) errors.to = "Tanggal akhir harus berformat YYYY-MM-DD.";
  // ISO dates compare correctly as strings once both are valid.
  if (!errors.from && !errors.to && f.from > f.to) errors.range = "Tanggal mulai tidak boleh setelah tanggal akhir.";
  if (f.tourguideId !== "" && !UUID_PATTERN.test(f.tourguideId)) errors.tourguideId = "ID tour guide harus berupa UUID.";
  if (f.destinationId !== "" && !UUID_PATTERN.test(f.destinationId)) errors.destinationId = "ID destinasi harus berupa UUID.";
  return errors;
}

export const isValid = (errors: FilterErrors): boolean => Object.keys(errors).length === 0;

// Same keys as the backend query, so this string is both the page URL and the API query.
export function toQueryString(f: RevenueFilters): string {
  const params = new URLSearchParams({ from: f.from, to: f.to });
  if (f.tourguideId !== "") params.set("tourguide_id", f.tourguideId);
  if (f.destinationId !== "") params.set("destination_id", f.destinationId);
  return params.toString();
}
