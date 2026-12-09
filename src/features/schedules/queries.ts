import { useQuery, type UseQueryResult } from "@tanstack/react-query";

import { apiGet, apiList, apiSend, type ListResult } from "@/lib/api-client";

import type { ScheduleFilters } from "./filters";
import { deletedSchema, type Registered, registeredSchema, type Schedule, scheduleSchema } from "./schemas";

export const SCHEDULES_KEY = ["admin", "schedules"] as const;
export const SCHEDULES_LIST_KEY = [...SCHEDULES_KEY, "list"] as const;
export const scheduleDetailKey = (id: string): readonly unknown[] => [...SCHEDULES_KEY, "detail", id];
export const registeredKey = (id: string): readonly unknown[] => [...SCHEDULES_KEY, "registered", id];
// Owned by the bookings and refunds areas: cancelling a schedule cancels its bookings and creates refunds.
export const BOOKINGS_KEY = ["admin", "bookings"] as const;
export const REFUNDS_KEY = ["admin", "refunds"] as const;

const path = (id: string, suffix = ""): string => `tour-schedules/${encodeURIComponent(id)}${suffix}`;

export function useSchedules(filters: ScheduleFilters, page: number): UseQueryResult<ListResult<Schedule>> {
  return useQuery({
    queryKey: [...SCHEDULES_LIST_KEY, filters, page],
    queryFn: () =>
      apiList("admin/tour-schedules", scheduleSchema, {
        status: filters.status,
        destination_id: filters.destination_id,
        tourguide_id: filters.tourguide_id,
        date: filters.date,
        upcoming: filters.upcoming ? "true" : undefined,
        page,
      }),
  });
}

// Non-admin endpoints that admins may use (BFF allowlist: tour-schedules/*).
export function useSchedule(id: string): UseQueryResult<Schedule> {
  return useQuery({ queryKey: scheduleDetailKey(id), queryFn: () => apiGet(path(id), scheduleSchema) });
}

export function useRegistered(id: string): UseQueryResult<Registered> {
  return useQuery({ queryKey: registeredKey(id), queryFn: () => apiGet(path(id, "/registered-travellers"), registeredSchema) });
}

// Only the fields tourguide.ScheduleRequest accepts that the edit form exposes.
export type ScheduleEdit = Partial<{
  title: string;
  description: string;
  date: string;
  start_time: string;
  end_time: string;
  capacity: number;
  price: number;
  meeting_point: string;
}>;

export const updateSchedule = (id: string, body: ScheduleEdit): Promise<Schedule> => apiSend("PATCH", path(id), body, scheduleSchema);
export const publishSchedule = (id: string): Promise<Schedule> => apiSend("POST", path(id, "/publish"), undefined, scheduleSchema);
export const cancelSchedule = (id: string, reason: string): Promise<Schedule> => apiSend("POST", path(id, "/cancel"), { reason }, scheduleSchema);
export async function deleteSchedule(id: string): Promise<void> {
  await apiSend("DELETE", path(id), undefined, deletedSchema);
}
