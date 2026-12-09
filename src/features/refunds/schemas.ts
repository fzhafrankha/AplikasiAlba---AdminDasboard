import { z } from "zod";

export const REFERENCE_MAX_LENGTH = 100; // backend: CompleteRefundRequest.Reference max=100
export const REFUND_STATUSES = ["pending", "completed", "cancelled"] as const;
export type RefundStatus = (typeof REFUND_STATUSES)[number];

// GET /admin/refunds returns the DECRYPTED destination account and the backend audits every
// listing. The account (and the presigned proof url) are therefore moved out of the plain row
// into the `reveal` closure: nothing renders or serialises them unless an explicit click calls it.
const accountSchema = z.object({
  bank_name: z.string(),
  account_number: z.string(),
  account_holder: z.string(),
  swift_code: z.string().nullish(),
});
export type RefundAccount = z.infer<typeof accountSchema>;

export type RefundSecrets = { account: RefundAccount | null; proofUrl: string | null };

export const refundSchema = z
  .object({
    id: z.string(),
    payment_id: z.string(),
    booking_id: z.string(),
    amount: z.string(), // decimal string, never a number
    currency: z.string(),
    percent: z.string(),
    policy_tier: z.string(),
    reason: z.string().nullable(),
    status: z.string(),
    reference: z.string().nullable(),
    completed_at: z.string().nullable(),
    created_at: z.string(),
    destination_account: accountSchema.nullable(),
    account_provided: z.boolean(),
    proof_url: z.string().optional(),
  })
  .transform(({ destination_account, proof_url, ...row }) => ({
    ...row,
    has_proof: Boolean(proof_url),
    reveal: (): RefundSecrets => ({ account: destination_account, proofUrl: proof_url ?? null }),
  }));
export type Refund = z.output<typeof refundSchema>;

export const completedRefundSchema = z.object({ id: z.string(), status: z.string() });

// Narrow an untrusted URL value (?status=) to a known filter.
export function parseRefundStatus(raw: string | null): RefundStatus | "" {
  if (raw === "") return "";
  return REFUND_STATUSES.find((s) => s === raw) ?? "pending";
}
