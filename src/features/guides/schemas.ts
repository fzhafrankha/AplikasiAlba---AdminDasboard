import { z } from "zod";

import { DEFAULT_STATUS, VERIFICATION_STATUSES, type VerificationStatus } from "./constants";

// tourguide.OwnProfileView (GET /admin/tourguides rows). The list carries NO email, KYC documents,
// decrypted bank account, verified_at or verified_by: those exist only in GET /admin/tourguides/{id}.
export const guideSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  name: z.string(),
  bio: z.string().nullable(),
  experience_years: z.number().nullable(),
  languages: z.array(z.string()).nullish().transform((v) => v ?? []),
  base_price_per_day: z.string().nullable(), // decimal string
  currency: z.string(),
  rating_avg: z.string(),
  rating_count: z.number(),
  verification_status: z.string(),
  verification_note: z.string().nullable(),
  bank_account_masked: z.string().nullable(),
  commission_rate: z.string().nullable(), // null = platform default
});
export type Guide = z.infer<typeof guideSchema>;

// tourguide.AdminProfileView subset shown behind the reveal. Only parsed on an explicit click and
// never stored in a query cache.
export const kycSchema = z.object({
  email: z.string(),
  verified_at: z.string().nullish(),
  verified_by: z.string().nullish(),
  bank_account: z
    .object({
      bank_name: z.string(),
      account_number: z.string(),
      account_holder: z.string(),
      swift_code: z.string().nullish(),
      country: z.string().nullish(),
    })
    .nullable(),
  verification_documents: z
    .array(z.object({ id: z.string(), type: z.string(), content_type: z.string().nullable(), url: z.string(), created_at: z.string() }))
    .nullish()
    .transform((v) => v ?? []),
});
export type Kyc = z.infer<typeof kycSchema>;

// PATCH verify/commission answer with the FULL AdminProfileView (KYC urls + decrypted bank account,
// and the backend audits it as admin.view_guide_kyc). Keep only these fields: zod drops the rest,
// so the sensitive part never leaves the parser.
export const verifyResultSchema = z.object({
  verification_status: z.string(),
  verified_at: z.string().nullish(),
  verified_by: z.string().nullish(),
});
export type VerifyResult = z.infer<typeof verifyResultSchema>;

export const commissionResultSchema = z.object({ commission_rate: z.string().nullable() });

export function parseVerificationStatus(raw: string | null): VerificationStatus | "" {
  if (raw === null) return DEFAULT_STATUS;
  return (VERIFICATION_STATUSES as readonly string[]).includes(raw) ? (raw as VerificationStatus) : raw === "" ? "" : DEFAULT_STATUS;
}
