"use client";

import { type UseQueryResult, useQuery } from "@tanstack/react-query";

import { apiGet, apiList, apiSend, type ListResult, type QueryParams } from "@/lib/api-client";

import {
  activitySchema, meViewSchema, type MeView, type UserActivity, type UserView, userViewSchema,
} from "./schemas";

// Namespaced ["admin", "<area>", ...]; invalidate USERS_KEY to refresh list, detail and activity.
export const USERS_KEY = ["admin", "users"] as const;

export type UserFilters = { role: string; status: string; search: string; page: number };

const BASE = "admin/users";
const userPath = (id: string, suffix = ""): string => `${BASE}/${encodeURIComponent(id)}${suffix}`;

export function useUsers(filters: UserFilters): UseQueryResult<ListResult<UserView>, Error> {
  const query: QueryParams = {
    role: filters.role,
    status: filters.status,
    search: filters.search,
    page: filters.page,
  };
  return useQuery({
    queryKey: [...USERS_KEY, "list", filters],
    queryFn: () => apiList(BASE, userViewSchema, query),
  });
}

export function useUser(id: string): UseQueryResult<MeView, Error> {
  return useQuery({ queryKey: [...USERS_KEY, "detail", id], queryFn: () => apiGet(userPath(id), meViewSchema) });
}

export function useUserActivity(id: string): UseQueryResult<UserActivity, Error> {
  return useQuery({
    queryKey: [...USERS_KEY, "activity", id],
    queryFn: () => apiGet(userPath(id, "/activity"), activitySchema),
  });
}

export type CreateBody = { role: string; admin_roles?: string[]; name: string; email: string; password: string };

export const createUser = (body: CreateBody): Promise<UserView> => apiSend("POST", BASE, body, userViewSchema);
export const updateUser = (id: string, body: { name?: string; status?: string }): Promise<UserView> =>
  apiSend("PATCH", userPath(id), body, userViewSchema);
export const changeUserRole = (id: string, body: { role: string; admin_roles?: string[] }): Promise<UserView> =>
  apiSend("PATCH", userPath(id, "/role"), body, userViewSchema);
export const setAdminRoles = (id: string, adminRoles: string[]): Promise<UserView> =>
  apiSend("PATCH", userPath(id, "/admin-roles"), { admin_roles: adminRoles }, userViewSchema);
