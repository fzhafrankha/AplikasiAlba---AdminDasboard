import { z } from "zod";

export const REFERENCE_MAX_LENGTH = 100; // backend: MarkPayoutPaidRequest.Reference max=100
export const NOTE_MAX_LENGTH = 500; // backend: CreatePayoutRequest/MarkPayoutPaidRequest.Note max=500
export const PAYOUT_STATUSES = ["pending", "paid", "cancelled"] as const;
export type PayoutStatus = (typeof PAYOUT_STATUSES)[number];

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// payment.Payout: decimals are strings; pointers are nullable.
export const payoutSchema = z.object({
  id: z.string(),
  tourguide_id: z.string(),
  amount: z.string(),
  currency: z.string(),
  status: z.string(),
  reference: z.string().nullable(),
  note: z.string().nullable(),
  paid_at: z.string().nullable(),
  created_at: z.string(),
});
export type Payout = z.infer<typeof payoutSchema>;

// payment.AvailableBalance: one row per guide per currency (never summed across currencies).
export const availableBalanceSchema = z.object({
  tourguide_id: z.string(),
  guide_name: z.string(),
  currency: z.string(),
  amount: z.string(),
  earnings_count: z.number(),
});
export type AvailableBalance = z.infer<typeof availableBalanceSchema>;
// The backend scans into a nil Go slice (gorm Scan leaves it untouched on zero rows), so "no balance" arrives as `data: null`.
export const availableBalancesSchema = z
  .array(availableBalanceSchema)
  .nullish()
  .transform((rows) => rows ?? []);

export const cancelledSchema = z.object({ cancelled: z.boolean() });

export function isGuideId(value: string): boolean {
  return UUID_PATTERN.test(value);
}

// Narrow an untrusted URL value (?status=) to a known filter; anything else means "all".
export function parsePayoutStatus(raw: string | null): PayoutStatus | "" {
  return PAYOUT_STATUSES.find((s) => s === raw) ?? "";
}
