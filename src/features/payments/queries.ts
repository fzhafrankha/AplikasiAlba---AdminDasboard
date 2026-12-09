import { useQuery, type UseQueryResult } from "@tanstack/react-query";

import { apiGet, apiList, apiSend, type ListResult } from "@/lib/api-client";

import { type Payment, paymentSchema, proofSchema, refundRequestedSchema } from "./schemas";

export const PAYMENTS_KEY = ["admin", "payments"] as const;

export type PaymentFilters = { status: string; date_from: string; date_to: string; page: number };

function paymentPath(id: string): string {
  return `admin/payments/${encodeURIComponent(id)}`;
}

export function usePayments(filters: PaymentFilters): UseQueryResult<ListResult<Payment>> {
  return useQuery({
    queryKey: [...PAYMENTS_KEY, "list", filters],
    queryFn: () =>
      apiList("admin/payments", paymentSchema, {
        status: filters.status,
        date_from: filters.date_from,
        date_to: filters.date_to,
        page: filters.page,
      }),
  });
}

export function usePayment(id: string): UseQueryResult<Payment> {
  return useQuery({ queryKey: [...PAYMENTS_KEY, "detail", id], queryFn: () => apiGet(paymentPath(id), paymentSchema) });
}

// Fresh presigned proof URL, fetched only when the admin clicks "Tampilkan". Deliberately not a
// react-query query: the URL must not sit in a cache, a route or a log.
export async function fetchProofUrl(id: string): Promise<string | undefined> {
  return (await apiGet(paymentPath(id), proofSchema)).proof_url;
}

export function approvePayment(id: string, note: string): Promise<Payment> {
  return apiSend("POST", `${paymentPath(id)}/approve`, note === "" ? undefined : { note }, paymentSchema);
}

export function rejectPayment(id: string, reason: string): Promise<Payment> {
  return apiSend("POST", `${paymentPath(id)}/reject`, { reason }, paymentSchema);
}

export function refundPayment(id: string, body: unknown): Promise<{ requested: boolean }> {
  return apiSend("POST", `${paymentPath(id)}/refund`, body, refundRequestedSchema);
}
