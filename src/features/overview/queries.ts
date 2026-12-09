"use client";

import { type UseQueryResult, useQuery } from "@tanstack/react-query";

import { publicConfig } from "@/config/public";
import { apiGet } from "@/lib/api-client";

import { type Activity, activitySchema, type Overview, overviewSchema } from "./schemas";

// Never faster than publicConfig.pollIntervalMs; react-query pauses it while the tab is hidden.
const POLLING = { refetchInterval: publicConfig.pollIntervalMs, refetchIntervalInBackground: false } as const;

// Keys are namespaced ["admin", "<area>", ...] so areas never collide.
export const OVERVIEW_KEY = ["admin", "overview"] as const;
export const ACTIVITY_KEY = ["admin", "system-activity"] as const;

export function useOverview(): UseQueryResult<Overview, Error> {
  return useQuery({ queryKey: OVERVIEW_KEY, queryFn: () => apiGet("admin/overview", overviewSchema), ...POLLING });
}

export function useActivity(): UseQueryResult<Activity, Error> {
  return useQuery({
    queryKey: ACTIVITY_KEY,
    queryFn: () => apiGet("admin/system/activity", activitySchema),
    ...POLLING,
  });
}
