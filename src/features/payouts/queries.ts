import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { z } from "zod";

import { apiGet, apiList, apiSend, type ListResult } from "@/lib/api-client";

import {
  type AvailableBalance,
  availableBalanceSchema,
  cancelledSchema,
  type Payout,
  payoutSchema,
  type PayoutStatus,
} from "./schemas";

// Invalidating PAYOUTS_KEY reloads both the list and the available balances (they share the prefix).
export const PAYOUTS_KEY = ["admin", "payouts"] as const;

export function usePayouts(
  filters: { status: PayoutStatus | ""; tourguideId: string },
  page: number,
): UseQueryResult<ListResult<Payout>> {
  return useQuery({
    queryKey: [...PAYOUTS_KEY, "list", { ...filters, page }],
    queryFn: () =>
      apiList("admin/payouts", payoutSchema, { status: filters.status, tourguide_id: filters.tourguideId, page }),
  });
}

export function useAvailableBalances(): UseQueryResult<AvailableBalance[]> {
  return useQuery({
    queryKey: [...PAYOUTS_KEY, "available"],
    queryFn: () => apiGet("admin/payouts/available", z.array(availableBalanceSchema)),
  });
}

export function createPayout(body: { tourguide_id: string; currency: string; note?: string }): Promise<Payout> {
  return apiSend("POST", "admin/payouts", body, payoutSchema);
}

export function markPayoutPaid(id: string, body: { reference: string; note?: string }): Promise<Payout> {
  return apiSend("POST", `admin/payouts/${encodeURIComponent(id)}/mark-paid`, body, payoutSchema);
}

export async function cancelPayout(id: string): Promise<void> {
  await apiSend("POST", `admin/payouts/${encodeURIComponent(id)}/cancel`, undefined, cancelledSchema);
}
