import { z } from "zod";

// Backend document statuses (internal/document/document.go): uploaded -> verified | rejected.
export const DOCUMENT_STATUSES = ["uploaded", "verified", "rejected"] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];
export const REASON_MAX_LENGTH = 255; // backend: AdminReviewRequest.Reason max=255

// Metadata only. The admin list also carries ocr_extracted_data (can hold passport numbers);
// z.object strips unknown keys, so it never reaches the query cache or the DOM. file_url is not
// declared either: it exists only in GET /admin/documents/{id} (see fileSchema).
export const documentSchema = z.object({
  id: z.string(),
  trip_id: z.string().nullish(),
  type: z.string(),
  content_type: z.string().nullish(),
  status: z.string(),
  verified_by: z.string().nullish(), // "admin" | "traveller" (a traveller can self-confirm)
  verified_at: z.string().nullish(),
  rejection_reason: z.string().nullish(),
  created_at: z.string(),
});
export type Document = z.output<typeof documentSchema>;

// GET /admin/documents/{id}: audited on every call (admin.view_document).
export const fileSchema = z.object({ content_type: z.string().nullish(), file_url: z.string() });
export type DocumentFile = z.output<typeof fileSchema>;

// PATCH review returns the full view incl. a fresh file_url; only the outcome is read.
export const reviewResultSchema = z.object({ id: z.string(), status: z.string() });
