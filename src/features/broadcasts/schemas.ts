import { z } from "zod";

import { BROADCAST_STATUSES, type BroadcastStatus } from "./constants";

// notification.Audience: omitempty fields, so every key is optional.
const audienceSchema = z.object({
  roles: z.array(z.string()).nullish(),
  segment: z.string().nullish(),
  country_id: z.string().nullish(),
  tour_schedule_id: z.string().nullish(),
  destination_id: z.string().nullish(),
});
export type StoredAudience = z.output<typeof audienceSchema>;

// notification.Broadcast
export const broadcastSchema = z.object({
  id: z.string(),
  created_by: z.string(),
  title: z.string(),
  body: z.string(),
  audience: audienceSchema.nullable(),
  status: z.string(),
  recipient_count: z.number(),
  sent_count: z.number(),
  error: z.string().nullable(),
  created_at: z.string(),
  started_at: z.string().nullable(),
  finished_at: z.string().nullable(),
});
export type Broadcast = z.output<typeof broadcastSchema>;

export const previewSchema = z.object({ recipient_count: z.number() });

// Narrow an untrusted ?status= to a value the backend accepts (it answers 400 to anything else).
export function parseStatus(raw: string | null): BroadcastStatus | "" {
  return BROADCAST_STATUSES.find((s) => s === raw) ?? "";
}
