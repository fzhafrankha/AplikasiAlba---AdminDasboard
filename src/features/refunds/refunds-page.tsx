"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { DataTable } from "@/components/data-table";
import { ErrorState } from "@/components/error-state";
import { Money } from "@/components/money";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

import { formatWhen, REFUND_STATUS_LABELS, statusLabel } from "./labels";
import { RefundDetailPanel } from "./refund-detail-panel";
import { useRefunds } from "./queries";
import { type Refund, parseRefundStatus, type RefundStatus, REFUND_STATUSES } from "./schemas";

const FIRST_PAGE = 1;

export function RefundsPage(): React.JSX.Element {
  const searchParams = useSearchParams();
  const [status, setStatus] = useState<RefundStatus | "">(() => parseRefundStatus(searchParams.get("status")));
  const [page, setPage] = useState(FIRST_PAGE);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const { data, error, refetch } = useRefunds(status, page);

  const selected = data?.items.find((r) => r.id === selectedId);

  function changeStatus(next: string): void {
    setStatus(parseRefundStatus(next));
    setPage(FIRST_PAGE);
    setSelectedId(null);
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Pengembalian Dana</h1>
      <div className="flex flex-col gap-1.5 sm:max-w-xs">
        <Label htmlFor="refund-status">Status</Label>
        <select
          id="refund-status"
          value={status}
          onChange={(e) => changeStatus(e.target.value)}
          className="h-8 rounded-lg border border-input bg-background px-2 text-sm"
        >
          <option value="">Semua</option>
          {REFUND_STATUSES.map((s) => (
            <option key={s} value={s}>
              {REFUND_STATUS_LABELS[s]}
            </option>
          ))}
        </select>
      </div>

      {notice ? (
        <p role="status" className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
          {notice}
        </p>
      ) : null}
      {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}

      {data ? (
        <DataTable<Refund>
          caption="Daftar refund"
          rows={data.items}
          meta={data.meta}
          onPage={(p) => {
            setPage(p);
            setSelectedId(null);
          }}
          rowKey={(r) => r.id}
          emptyMessage="Tidak ada refund."
          columns={[
            { key: "created", header: "Dibuat", cell: (r) => formatWhen(r.created_at) },
            { key: "booking", header: "Booking", cell: (r) => <span title={r.booking_id}>{r.booking_id.slice(0, 8)}</span> },
            { key: "amount", header: "Jumlah", cell: (r) => <Money amount={r.amount} currency={r.currency} /> },
            { key: "reason", header: "Alasan", cell: (r) => r.reason ?? "-" },
            { key: "status", header: "Status", cell: (r) => statusLabel(r.status) },
            { key: "account", header: "Rekening", cell: (r) => (r.account_provided ? "Ada" : "Belum diisi") },
            {
              key: "actions",
              header: "Aksi",
              cell: (r) => (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={`Detail refund ${r.id}`}
                  onClick={() => {
                    setNotice(null);
                    setSelectedId(r.id);
                  }}
                >
                  Detail
                </Button>
              ),
            },
          ]}
        />
      ) : error ? null : (
        <p className="text-sm text-muted-foreground">Memuat refund…</p>
      )}

      {selected ? (
        <RefundDetailPanel
          key={selected.id}
          refund={selected}
          onClose={() => setSelectedId(null)}
          onCompleted={() => {
            setSelectedId(null);
            setNotice("Refund berhasil diselesaikan.");
          }}
        />
      ) : null}
    </div>
  );
}
