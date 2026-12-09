import { useQuery, type UseQueryResult } from "@tanstack/react-query";

import { apiList, apiSend, type ListResult } from "@/lib/api-client";
import { SENSITIVE_QUERY_OPTIONS } from "@/lib/query";

import { completedRefundSchema, type Refund, refundSchema, type RefundStatus } from "./schemas";

export const REFUNDS_KEY = ["admin", "refunds"] as const;

// Every listing is audited by the backend (admin.view_refund_accounts) and carries decrypted
// accounts: no polling, no cache lingering (gcTime/staleTime 0), refetch only on explicit actions.
export function useRefunds(status: RefundStatus | "", page: number): UseQueryResult<ListResult<Refund>> {
  return useQuery({
    queryKey: [...REFUNDS_KEY, { status, page }],
    queryFn: () => apiList("admin/refunds", refundSchema, { status, page }),
    ...SENSITIVE_QUERY_OPTIONS,
    refetchOnReconnect: false, // each refetch is another audited decrypt
  });
}

export async function completeRefund(id: string, body: { reference: string; proof_file_key?: string }): Promise<void> {
  await apiSend("POST", `admin/refunds/${encodeURIComponent(id)}/complete`, body, completedRefundSchema);
}
