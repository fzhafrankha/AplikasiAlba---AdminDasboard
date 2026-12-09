import { z } from "zod";

// audit.Log (internal/platform/audit/audit.go): pointer fields are null when empty; metadata is raw JSON (any shape) or null.
export const auditLogSchema = z.object({
  id: z.string(),
  actor_user_id: z.string().nullable(),
  action: z.string(),
  target_type: z.string().nullable(),
  target_id: z.string().nullable(),
  metadata: z.unknown(),
  ip: z.string().nullable(),
  request_id: z.string().nullable(),
  created_at: z.string(),
});
export type AuditLog = z.output<typeof auditLogSchema>;

// An empty result is `"data": null` (the backend lists into a nil slice), which apiList would reject.
export const auditPageSchema = z.object({
  data: z.array(auditLogSchema).nullable(),
  meta: z.object({ page: z.number(), per_page: z.number(), total: z.number() }),
});
