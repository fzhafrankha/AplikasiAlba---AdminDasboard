import { type QueryClient, type UseQueryResult, useQuery } from "@tanstack/react-query";

import { apiGet, apiSend } from "@/lib/api-client";

import { SETTING_PATHS } from "./constants";
import { type Settings, settingsSchema } from "./schemas";
import type { RefundTier } from "./validation";

export const SETTINGS_KEY = ["admin", "settings"] as const;

export function useSettings(): UseQueryResult<Settings, Error> {
  return useQuery({ queryKey: SETTINGS_KEY, queryFn: () => apiGet("admin/settings", settingsSchema) });
}

// Every PUT answers with ALL settings: the cache is replaced from that answer, never patched locally.
async function put(client: QueryClient, path: string, body: unknown): Promise<void> {
  client.setQueryData(SETTINGS_KEY, await apiSend("PUT", path, body, settingsSchema));
}

export const saveCommission = (c: QueryClient, rate: number): Promise<void> => put(c, SETTING_PATHS.commission, { rate });
export const saveRefundPolicy = (c: QueryClient, tiers: RefundTier[]): Promise<void> => put(c, SETTING_PATHS.refundPolicy, { tiers });
export const saveCurrencies = (c: QueryClient, currencies: string[]): Promise<void> => put(c, SETTING_PATHS.currencies, { currencies });
export const saveHoldHours = (c: QueryClient, hours: number): Promise<void> => put(c, SETTING_PATHS.holdHours, { hours });
