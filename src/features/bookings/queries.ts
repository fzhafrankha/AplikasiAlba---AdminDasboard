import { useQuery, type UseQueryResult } from "@tanstack/react-query";

import { apiGet, apiList, apiSend, type ListResult } from "@/lib/api-client";

import type { BookingFilters } from "./filters";
import type { CancelBody } from "./cancel";
import { type Booking, bookingSchema, type RefundTier, settingsSchema } from "./schemas";

export const BOOKINGS_KEY = ["admin", "bookings"] as const;

export function useBookings(filters: BookingFilters, page: number): UseQueryResult<ListResult<Booking>> {
  return useQuery({
    queryKey: [...BOOKINGS_KEY, "list", filters, page],
    queryFn: () => apiList("admin/bookings", bookingSchema, { ...filters, page }),
  });
}

// GET /bookings/{id} (the non-admin route; admins with bookings.read may call it).
export function useBooking(id: string): UseQueryResult<Booking> {
  return useQuery({
    queryKey: [...BOOKINGS_KEY, "detail", id],
    queryFn: () => apiGet(`bookings/${encodeURIComponent(id)}`, bookingSchema),
  });
}

// Read-only reference for the cancel panel; fetched only while the panel is open.
export function useRefundPolicy(enabled: boolean): UseQueryResult<RefundTier[]> {
  return useQuery({
    queryKey: ["admin", "bookings", "refund-policy"],
    queryFn: async () => (await apiGet("admin/settings", settingsSchema)).refund_policy.tiers,
    enabled,
  });
}

export async function cancelBooking(id: string, body: CancelBody): Promise<Booking> {
  return apiSend("POST", `bookings/${encodeURIComponent(id)}/cancel`, body, bookingSchema);
}
