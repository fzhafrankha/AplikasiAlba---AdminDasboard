"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { DataTable } from "@/components/data-table";
import { ErrorState } from "@/components/error-state";
import { Money } from "@/components/money";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCan } from "@/lib/permissions";

import { AvailableBalances } from "./available-balances";
import { formatWhen, PAYOUT_STATUS_LABELS, shortId, statusLabel } from "./labels";
import { PayoutRowActions } from "./payout-row-actions";
import { usePayouts } from "./queries";
import { isGuideId, type Payout, PAYOUT_STATUSES, parsePayoutStatus, type PayoutStatus } from "./schemas";

const FIRST_PAGE = 1;

export function PayoutsPage(): React.JSX.Element {
  const searchParams = useSearchParams();
  const canWrite = useCan("payouts.write");
  const [status, setStatus] = useState<PayoutStatus | "">(() => parsePayoutStatus(searchParams.get("status")));
  const [guideInput, setGuideInput] = useState(() => searchParams.get("tourguide_id") ?? "");
  const [page, setPage] = useState(FIRST_PAGE);
  const [notice, setNotice] = useState<string | null>(null);

  const trimmedGuide = guideInput.trim();
  const guideValid = trimmedGuide === "" || isGuideId(trimmedGuide);
  const tourguideId = guideValid ? trimmedGuide : ""; // an invalid id is never sent
  const { data, error, refetch } = usePayouts({ status, tourguideId }, page);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-xl font-semibold">Pencairan Dana</h1>
      {notice ? (
        <p role="status" className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
          {notice}
        </p>
      ) : null}

      <AvailableBalances onNotice={setNotice} />

      <section aria-labelledby="payout-list-heading" className="flex flex-col gap-3">
        <h2 id="payout-list-heading" className="text-base font-semibold">
          Daftar payout
        </h2>
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="flex flex-col gap-1.5 sm:w-56">
            <Label htmlFor="payout-status">Status</Label>
            <select
              id="payout-status"
              value={status}
              onChange={(e) => {
                setStatus(parsePayoutStatus(e.target.value));
                setPage(FIRST_PAGE);
              }}
              className="h-8 rounded-lg border border-input bg-background px-2 text-sm"
            >
              <option value="">Semua</option>
              {PAYOUT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {PAYOUT_STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </div>
          <div className="flex min-w-0 flex-col gap-1.5 sm:w-96">
            <Label htmlFor="payout-guide">ID guide</Label>
            <Input
              id="payout-guide"
              value={guideInput}
              placeholder="UUID guide (opsional)"
              aria-invalid={!guideValid}
              onChange={(e) => {
                setGuideInput(e.target.value);
                setPage(FIRST_PAGE);
              }}
              autoComplete="off"
            />
            {guideValid ? null : <p className="text-xs text-destructive">ID guide tidak valid (harus UUID); filter ini tidak dipakai.</p>}
          </div>
        </div>

        {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
        {data ? (
          <DataTable<Payout>
            caption="Daftar payout"
            rows={data.items}
            meta={data.meta}
            onPage={setPage}
            rowKey={(p) => p.id}
            emptyMessage="Tidak ada payout."
            columns={[
              { key: "created", header: "Dibuat", cell: (p) => formatWhen(p.created_at) },
              { key: "guide", header: "Guide", cell: (p) => <span title={p.tourguide_id}>{shortId(p.tourguide_id)}</span> },
              { key: "amount", header: "Jumlah", cell: (p) => <Money amount={p.amount} currency={p.currency} /> },
              { key: "status", header: "Status", cell: (p) => statusLabel(p.status) },
              { key: "reference", header: "Referensi", cell: (p) => p.reference ?? "-" },
              { key: "note", header: "Catatan", cell: (p) => p.note ?? "-" },
              { key: "paid", header: "Dibayar", cell: (p) => (p.paid_at ? formatWhen(p.paid_at) : "-") },
              ...(canWrite
                ? [
                    {
                      key: "actions",
                      header: "Aksi",
                      cell: (p: Payout) => (p.status === "pending" ? <PayoutRowActions payout={p} onDone={setNotice} /> : null),
                    },
                  ]
                : []),
            ]}
          />
        ) : error ? null : (
          <p className="text-sm text-muted-foreground">Memuat payout…</p>
        )}
      </section>
    </div>
  );
}
