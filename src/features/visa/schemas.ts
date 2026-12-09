import { z } from "zod";

// internal/visa View. last_verified_at is a "YYYY-MM-DD" string (types.Date).
export const visaSchema = z.object({
  id: z.string(),
  destination_country_id: z.string(),
  nationality_country_id: z.string(),
  travel_purpose: z.string(),
  visa_required: z.boolean(),
  status: z.string(),
  visa_type: z.string().nullable(),
  max_stay_days: z.number().nullable(),
  required_documents: z.array(z.string()).nullish().transform((v) => v ?? []),
  application_process: z.string().nullable(),
  fees: z.string().nullable(),
  min_passport_validity_months: z.number(),
  official_source_url: z.string(),
  last_verified_at: z.string(),
  disclaimer: z.string(),
});
export type Visa = z.infer<typeof visaSchema>;

export const deletedSchema = z.object({ deleted: z.boolean() });
