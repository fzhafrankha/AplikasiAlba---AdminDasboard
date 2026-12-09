"use client";

import { type UseQueryResult, useQuery } from "@tanstack/react-query";

import { apiGet } from "@/lib/api-client";

import { type RevenueFilters, toQueryString } from "./filters";
import { type Revenue, revenueSchema } from "./schemas";

export const REVENUE_KEY = ["admin", "revenue"] as const;

// No refetchInterval: the page is refreshed by hand ("Terapkan" / "Muat ulang") only.
export function useRevenue(filters: RevenueFilters, enabled: boolean): UseQueryResult<Revenue, Error> {
  const query = toQueryString(filters);
  return useQuery({
    queryKey: [...REVENUE_KEY, query],
    queryFn: () => apiGet(`admin/revenue?${query}`, revenueSchema),
    enabled,
  });
}
