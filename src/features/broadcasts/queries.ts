import { useQuery, type UseQueryResult } from "@tanstack/react-query";

import { publicConfig } from "@/config/public";
import { apiList, apiSend, type ListResult } from "@/lib/api-client";

import type { Audience } from "./audience";
import { ACTIVE_STATUSES, type BroadcastStatus } from "./constants";
import { type Broadcast, broadcastSchema, previewSchema } from "./schemas";

export const BROADCASTS_KEY = ["admin", "broadcasts"] as const;

// Progress comes from the list itself (sent_count / status per row); GET /admin/broadcasts/{id} is not needed.
// Polls only while some row can still change, at pollIntervalMs; a hidden tab pauses it (refetchIntervalInBackground
// defaults to false). Once every row is sent/failed the interval function returns false and polling stops.
export function useBroadcasts(status: BroadcastStatus | "", page: number): UseQueryResult<ListResult<Broadcast>, Error> {
  return useQuery({
    queryKey: [...BROADCASTS_KEY, { status, page }],
    queryFn: () => apiList("admin/broadcasts", broadcastSchema, { status, page }),
    refetchInterval: (query) =>
      query.state.data?.items.some((b) => ACTIVE_STATUSES.includes(b.status)) ? publicConfig.pollIntervalMs : false,
  });
}

export async function previewAudience(audience: Audience): Promise<number> {
  return (await apiSend("POST", "admin/broadcasts/preview", audience, previewSchema)).recipient_count;
}

export async function createBroadcast(body: { title: string; body: string; audience: Audience }): Promise<Broadcast> {
  return apiSend("POST", "admin/broadcasts", body, broadcastSchema);
}
