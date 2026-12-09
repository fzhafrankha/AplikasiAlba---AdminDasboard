import type { RefundTier } from "./schemas";

export const REASON_MIN_LENGTH = 3; // backend: CancelRequest.Reason min=3,max=255
export const REASON_MAX_LENGTH = 255;
export const REFUND_PERCENT_MAX = 100;

// Statuses the backend can cancel (internal/booking/service.go cancel()); others -> INVALID_BOOKING_STATUS.
export const UNPAID_CANCELLABLE = ["pending", "awaiting_verification"] as const;
export const PAID_CANCELLABLE = ["paid", "confirmed"] as const;

export const isUnpaidCancellable = (status: string): boolean => UNPAID_CANCELLABLE.some((s) => s === status);
export const isPaidCancellable = (status: string): boolean => PAID_CANCELLABLE.some((s) => s === status);
export const isCancellable = (status: string): boolean => isUnpaidCancellable(status) || isPaidCancellable(status);

export type CancelBody = { reason: string; refund_percent?: number };
export type CancelParse = { ok: true; body: CancelBody } | { ok: false; error: string };

const INTEGER_RE = /^\d+$/;
const MS_PER_HOUR = 3_600_000;

// Validates BEFORE any request. An empty override means "default" and must NOT send the key;
// "0" is a real 0% and is sent. allowOverride=false (nothing to refund) never sends the key.
export function buildCancelBody(input: { reason: string; refundPercent: string; allowOverride: boolean }): CancelParse {
  const reason = input.reason.trim();
  if (reason.length < REASON_MIN_LENGTH || reason.length > REASON_MAX_LENGTH) {
    return { ok: false, error: `Alasan pembatalan wajib diisi (${REASON_MIN_LENGTH}-${REASON_MAX_LENGTH} karakter).` };
  }
  const raw = input.refundPercent.trim();
  if (!input.allowOverride || raw === "") return { ok: true, body: { reason } };
  const percent = INTEGER_RE.test(raw) ? Number(raw) : Number.NaN;
  if (!(percent >= 0 && percent <= REFUND_PERCENT_MAX)) {
    return { ok: false, error: `Persentase refund harus bilangan bulat 0-${REFUND_PERCENT_MAX}.` };
  }
  return { ok: true, body: { reason, refund_percent: percent } };
}

// Mirrors settings.RefundPolicy.PercentFor: highest min_hours_before first, first tier the lead
// time satisfies wins, none -> 0.
export function percentFor(tiers: readonly RefundTier[], startsAt: string, now: Date): number {
  const hoursBefore = (new Date(startsAt).getTime() - now.getTime()) / MS_PER_HOUR;
  const sorted = [...tiers].sort((a, b) => b.min_hours_before - a.min_hours_before);
  return sorted.find((t) => hoursBefore >= t.min_hours_before)?.percent ?? 0;
}
