"use client";

import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo } from "react";

import { DataTable } from "@/components/data-table";
import { ErrorState } from "@/components/error-state";

import { AuditFilterForm } from "./audit-filters";
import { type AuditFilters, isValid, readFilters, toQuery, validateFilters } from "./filters";
import { AUDIT_KEY, useAuditLogs } from "./queries";
import type { AuditLog } from "./schemas";
import { TruncatedText } from "./truncated-text";

const DASH = "-";

function Time({ iso }: { iso: string }): React.JSX.Element {
  const date = new Date(iso);
  const local = Number.isNaN(date.getTime()) ? null : new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "medium" }).format(date);
  return (
    <time dateTime={iso} className="flex flex-col">
      <span className="break-all">{iso}</span>
      {local ? <span className="text-xs text-muted-foreground">{local} (lokal)</span> : null}
    </time>
  );
}

function metadataText(metadata: unknown): string | null {
  return metadata === null || metadata === undefined ? null : JSON.stringify(metadata);
}

export function AuditPage(): React.JSX.Element {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();

  const search = params.toString();
  const applied = useMemo(() => readFilters(new URLSearchParams(search)), [search]);
  const valid = isValid(validateFilters(applied));
  const { data, error, refetch } = useAuditLogs(applied, valid);
  const fetching = useIsFetching({ queryKey: AUDIT_KEY }) > 0;

  const go = (f: AuditFilters): void => {
    const qs = toQuery(f, true).toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Log Audit</h1>
      {/* key: remount from the URL whenever it changes, so the draft never drifts from what is applied */}
      <AuditFilterForm
        key={search}
        initial={applied}
        onApply={go}
        onReload={() => void queryClient.invalidateQueries({ queryKey: AUDIT_KEY })}
        busy={fetching}
      />
      {/* Data first: a failed reload keeps the last good rows under a banner. */}
      {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
      {data ? (
        <DataTable<AuditLog>
          caption="Log audit"
          rows={data.items}
          meta={data.meta}
          onPage={(page) => go({ ...applied, page })}
          rowKey={(l) => l.id}
          emptyMessage="Tidak ada log yang cocok."
          columns={[
            { key: "time", header: "Waktu", cell: (l) => <Time iso={l.created_at} /> },
            { key: "actor", header: "Pelaku", cell: (l) => <span className="break-all">{l.actor_user_id ?? DASH}</span> },
            { key: "action", header: "Aksi", cell: (l) => <TruncatedText text={l.action} /> },
            {
              key: "target",
              header: "Target",
              cell: (l) =>
                l.target_type === null && l.target_id === null ? (
                  DASH
                ) : (
                  <div className="break-all">
                    {l.target_type !== null ? <div>{l.target_type}</div> : null}
                    {l.target_id !== null ? <div className="text-xs text-muted-foreground">{l.target_id}</div> : null}
                  </div>
                ),
            },
            { key: "ip", header: "IP", cell: (l) => l.ip ?? DASH },
            { key: "request", header: "Request ID", cell: (l) => <span className="break-all">{l.request_id ?? DASH}</span> },
            { key: "metadata", header: "Metadata", cell: (l) => { const m = metadataText(l.metadata); return m === null ? DASH : <TruncatedText text={m} />; } },
          ]}
        />
      ) : valid && !error ? (
        <p role="status" className="text-sm text-muted-foreground">Memuat log audit…</p>
      ) : null}
    </section>
  );
}
