import { MS_PER_DAY } from "./constants";

// The backend works in UTC dates (types.NewDate(time.Now().UTC())) and rejects a last_verified_at
// after "now" in UTC. Between 00:00 and 07:00 in WIB the local date is already tomorrow in UTC,
// so every "today" here is the UTC date.
export function todayUtc(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDate(text: string): boolean {
  if (!ISO_DATE.test(text)) return false;
  const parsed = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === text;
}

// Whole days from `date` to the UTC today; never negative.
export function daysSince(date: string, now: Date = new Date()): number {
  if (!isValidDate(date)) return 0;
  const days = Math.floor((Date.parse(`${todayUtc(now)}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / MS_PER_DAY);
  return Math.max(0, days);
}
