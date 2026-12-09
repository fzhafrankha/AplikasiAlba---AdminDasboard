"use client";

import { type UseQueryResult, useQuery } from "@tanstack/react-query";

import { publicConfig } from "@/config/public";
import { ApiError, request } from "@/lib/api";
import type { ListResult } from "@/lib/api-client";

import { type AuditFilters, toQuery } from "./filters";
import { type AuditLog, auditPageSchema } from "./schemas";

export const AUDIT_KEY = ["admin", "audit"] as const;
const BAD_SHAPE_STATUS = 502;

// Not apiList: it rejects `data: null`, which is how an empty (filtered) page arrives. Same transport (`request`).
async function fetchAuditPage(filters: AuditFilters): Promise<ListResult<AuditLog>> {
  const params = toQuery(filters, false);
  params.set("page", String(filters.page));
  params.set("per_page", String(publicConfig.pageSize));
  const res = await request(`/api/bff/admin/audit-logs?${params.toString()}`);
  const parsed = auditPageSchema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) {
    throw new ApiError(BAD_SHAPE_STATUS, "BAD_RESPONSE_SHAPE", "Data dari server tidak sesuai format yang diharapkan.", parsed.error.issues);
  }
  return { items: parsed.data.data ?? [], meta: parsed.data.meta };
}

// No refetchInterval: the audit log is read on demand ("Terapkan" / "Muat ulang").
export function useAuditLogs(filters: AuditFilters, enabled: boolean): UseQueryResult<ListResult<AuditLog>, Error> {
  return useQuery({
    queryKey: [...AUDIT_KEY, toQuery(filters, true).toString()],
    queryFn: () => fetchAuditPage(filters),
    enabled,
  });
}
