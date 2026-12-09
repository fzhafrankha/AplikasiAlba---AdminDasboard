import type { ScheduleStatus } from "./constants";

export const SCHEDULE_STATUS_LABELS: Readonly<Record<ScheduleStatus, string>> = {
  draft: "Draft",
  published: "Dipublikasikan",
  full: "Penuh",
  cancelled: "Dibatalkan",
  completed: "Selesai",
};

export function statusLabel(status: string): string {
  return Object.hasOwn(SCHEDULE_STATUS_LABELS, status) ? SCHEDULE_STATUS_LABELS[status as ScheduleStatus] : status;
}

export const BOOKING_STATUS_LABELS: Readonly<Record<string, string>> = {
  awaiting_verification: "Menunggu verifikasi pembayaran",
  paid: "Dibayar",
  confirmed: "Terkonfirmasi",
  completed: "Selesai",
};

export function bookingStatusLabel(status: string): string {
  return Object.hasOwn(BOOKING_STATUS_LABELS, status) ? (BOOKING_STATUS_LABELS[status] as string) : status;
}

// The API already returns local date, local times and the IANA zone: show them as given, never convert.
export function whenText(s: { date: string; start_time: string; end_time: string; timezone: string }): string {
  return `${s.date} ${s.start_time}-${s.end_time} (${s.timezone})`;
}
