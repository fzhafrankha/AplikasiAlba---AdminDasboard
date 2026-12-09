import { z } from "zod";

// Shapes copied from internal/admin/admin.go (Overview struct, activity handler) and
// internal/payment/revenue.go (CurrencyRevenue). Go maps/slices can serialise as null, so default them.
const countMap = z
  .record(z.string(), z.number())
  .nullable()
  .transform((value) => value ?? {});

// shopspring decimals are JSON strings ("1500000.00"); never parse them to number.
export const currencyRevenueSchema = z.object({
  currency: z.string(),
  total_revenue: z.string(),
  paid: z.string(),
  pending: z.string(),
  refunded: z.string(),
  total_commission: z.string(),
  guide_payouts: z.string(),
});

export const overviewSchema = z.object({
  users_by_role: countMap,
  bookings_by_status: countMap,
  bookings_today: countMap,
  pending_guide_verifications: z.number(),
  payments_awaiting_verification: z.number(),
  refunds_to_transfer: z.number(),
  open_support_chats: z.number(),
  revenue_this_month: z
    .array(currencyRevenueSchema)
    .nullable()
    .transform((value) => value ?? []),
});

export const activitySchema = z.object({
  window_hours: z.number(),
  new_users: z.number(),
  new_bookings: z.number(),
  payments_submitted: z.number(),
  payments_approved: z.number(),
  failed_logins: z.number(),
  refund_token_reuse: z.number(),
  ai_messages: z.number(),
  chat_messages: z.number(),
});

export type CurrencyRevenue = z.output<typeof currencyRevenueSchema>;
export type Overview = z.output<typeof overviewSchema>;
export type Activity = z.output<typeof activitySchema>;
