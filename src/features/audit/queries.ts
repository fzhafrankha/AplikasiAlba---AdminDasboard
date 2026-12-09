"use client";

import { type UseQueryResult, useQuery } from "@tanstack/react-query";

import { apiList, type ListResult } from "@/lib/api-client";

import { type AuditFilters, toQuery } from "./filters";
import { type AuditLog, auditLogSchema } from "./schemas";

export const AUDIT_KEY = ["admin", "audit"] as const;

// No refetchInterval: the audit log is read on demand ("Terapkan" / "Muat ulang").
export function useAuditLogs(filters: AuditFilters, enabled: boolean): UseQueryResult<ListResult<AuditLog>, Error> {
  const query = toQuery(filters, false);
  return useQuery({
    queryKey: [...AUDIT_KEY, toQuery(filters, true).toString()],
    queryFn: () => apiList("admin/audit-logs", auditLogSchema, { ...Object.fromEntries(query.entries()), page: filters.page }),
    enabled,
  });
}
