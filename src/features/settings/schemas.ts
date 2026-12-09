import { z } from "zod";

// GET/PUT /admin/settings: map key -> raw JSON value (settings.Service.All). Seed: migrations/000001_core.up.sql.
// commission_rate_default is a decimal stored as JSON: a number (or, defensively, a numeric string).
const refundTierSchema = z.object({ min_hours_before: z.number(), percent: z.number() });

export const settingsSchema = z.object({
  commission_rate_default: z.union([z.number(), z.string()]).transform(String),
  refund_policy: z.object({ tiers: z.array(refundTierSchema) }),
  supported_currencies: z.array(z.string()),
  booking_hold_hours: z.number(),
});
export type Settings = z.output<typeof settingsSchema>;
