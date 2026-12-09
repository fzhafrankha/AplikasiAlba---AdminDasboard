import { z } from "zod";

import { bankAccountSchema } from "../bank-accounts/schemas";

// Money is a decimal string end to end (shopspring decimal marshals quoted). A number would be a
// contract change: fail loudly instead of rendering a float.
const moneySchema = z.string().regex(/^-?\d+(\.\d+)?$/);

// payment.View (internal/payment/service.go) as the admin endpoints emit it. `proof_url` is
// deliberately NOT in this schema: the list endpoint carries a presigned URL for every row and
// none of them may reach the client cache. The proof is fetched on demand (see proofSchema).
export const paymentSchema = z.object({
  id: z.string(),
  booking_id: z.string(),
  status: z.string(), // not an enum: a new backend status must not break the whole list
  amount: moneySchema,
  currency: z.string(),
  transferred_amount: moneySchema,
  refunded_amount: moneySchema,
  bank_account: bankAccountSchema.nullish(),
  sender_name: z.string(),
  sender_bank: z.string(),
  transfer_date: z.string(),
  submitted_at: z.string(),
  reviewed_at: z.string().nullable(),
  review_note: z.string().nullable(),
  paid_at: z.string().nullable(),
  reviewed_by: z.string().nullish(),
  commission_rate: moneySchema.nullish(),
  commission_amount: moneySchema.nullish(),
  payout_amount: moneySchema.nullish(),
});
export type Payment = z.output<typeof paymentSchema>;

// Only the presigned proof URL (valid 10 minutes), read on an explicit click.
export const proofSchema = z.object({ proof_url: z.string().optional() });

export const refundRequestedSchema = z.object({ requested: z.boolean() });
