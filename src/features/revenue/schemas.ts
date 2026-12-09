import { z } from "zod";

// Shapes copied from internal/payment/revenue.go (CurrencyRevenue, TourRevenue, GuideRevenue, Revenue).
// shopspring decimals are JSON strings; never parse them to number. Go slices can marshal as null.
const rows = <T extends z.ZodType>(row: T) =>
  z
    .array(row)
    .nullable()
    .transform((value) => value ?? []);

export const currencyRevenueSchema = z.object({
  currency: z.string(),
  total_revenue: z.string(),
  paid: z.string(),
  pending: z.string(),
  refunded: z.string(),
  total_commission: z.string(),
  guide_payouts: z.string(),
});

export const tourRevenueSchema = z.object({
  tour_schedule_id: z.string(),
  title: z.string(),
  currency: z.string(),
  revenue: z.string(),
  commission: z.string(),
});

export const guideRevenueSchema = z.object({
  tourguide_id: z.string(),
  currency: z.string(),
  revenue: z.string(),
  payout: z.string(),
  commission: z.string(),
});

export const revenueSchema = z.object({
  by_currency: rows(currencyRevenueSchema),
  by_tour: rows(tourRevenueSchema),
  by_tour_guide: rows(guideRevenueSchema),
});

export type CurrencyRevenue = z.output<typeof currencyRevenueSchema>;
export type TourRevenue = z.output<typeof tourRevenueSchema>;
export type GuideRevenue = z.output<typeof guideRevenueSchema>;
export type Revenue = z.output<typeof revenueSchema>;
