"use client";

import { DataTable } from "@/components/data-table";
import { ErrorState } from "@/components/error-state";
import { Label } from "@/components/ui/label";

import { BROADCAST_STATUSES, type BroadcastStatus } from "./constants";
import { audienceLabel, formatWhen, STATUS_LABELS, statusLabel } from "./labels";
import { useBroadcasts } from "./queries";
import { type Broadcast, parseStatus } from "./schemas";

export function BroadcastList({
  status,
  page,
  onStatus,
  onPage,
}: {
  status: BroadcastStatus | "";
  page: number;
  onStatus: (s: BroadcastStatus | "") => void;
  onPage: (p: number) => void;
}): React.JSX.Element {
  const { data, error, refetch } = useBroadcasts(status, page);

  return (
    <section className="flex flex-col gap-3" aria-label="Riwayat broadcast">
      <h2 className="text-base font-semibold">Riwayat broadcast</h2>
      <div className="flex flex-col gap-1.5 sm:max-w-xs">
        <Label htmlFor="broadcast-status">Status</Label>
        <select
          id="broadcast-status"
          value={status}
          onChange={(e) => onStatus(parseStatus(e.target.value))}
          className="h-8 rounded-lg border border-input bg-background px-2 text-sm"
        >
          <option value="">Semua</option>
          {BROADCAST_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </select>
      </div>
      {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
      {data ? (
        <DataTable<Broadcast>
          caption="Daftar broadcast"
          rows={data.items}
          meta={data.meta}
          onPage={onPage}
          rowKey={(b) => b.id}
          emptyMessage="Belum ada broadcast."
          columns={[
            { key: "created", header: "Dibuat", cell: (b) => formatWhen(b.created_at) },
            {
              key: "message",
              header: "Pesan",
              cell: (b) => (
                <div className="max-w-xs break-words">
                  <div className="font-medium">{b.title}</div>
                  <div className="line-clamp-3 whitespace-pre-wrap text-muted-foreground">{b.body}</div>
                </div>
              ),
            },
            { key: "audience", header: "Penerima", cell: (b) => <span className="break-all">{audienceLabel(b.audience)}</span> },
            { key: "status", header: "Status", cell: (b) => statusLabel(b.status) },
            { key: "progress", header: "Terkirim", cell: (b) => `${b.sent_count} / ${b.recipient_count}` },
            { key: "error", header: "Kesalahan", cell: (b) => <span className="break-words">{b.error ?? "-"}</span> },
          ]}
        />
      ) : error ? null : (
        <p role="status" className="text-sm text-muted-foreground">Memuat broadcast…</p>
      )}
    </section>
  );
}
