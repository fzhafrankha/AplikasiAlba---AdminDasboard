"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import { DataTable, type Column } from "@/components/data-table";
import { ErrorState } from "@/components/error-state";
import { Money } from "@/components/money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { manifest } from "./manifest";
import { amountDifference, isZeroAmount } from "./amounts";
import { Field, SELECT_CLASS } from "./form-controls";
import { buildHref, parseFilters } from "./filters";
import { formatDateTime, statusLabel } from "./labels";
import { PAYMENT_STATUSES, QUEUE_STATUS } from "./limits";
import { type PaymentFilters, usePayments } from "./queries";
import type { Payment } from "./schemas";

function FilterForm({ filters, onApply }: { filters: PaymentFilters; onApply: (next: PaymentFilters) => void }): React.JSX.Element {
  const [status, setStatus] = useState(filters.status);
  const [from, setFrom] = useState(filters.date_from);
  const [to, setTo] = useState(filters.date_to);
  return (
    <form
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end"
      onSubmit={(event) => {
        event.preventDefault();
        onApply({ status, date_from: from, date_to: to, page: 1 });
      }}
    >
      <Field id="filter-status" label="Status">
        <select id="filter-status" className={SELECT_CLASS} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Semua status</option>
          {PAYMENT_STATUSES.map((value) => (
            <option key={value} value={value}>
              {statusLabel(value)}
            </option>
          ))}
        </select>
      </Field>
      <Field id="filter-from" label="Dari tanggal">
        <Input id="filter-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
      </Field>
      <Field id="filter-to" label="Sampai tanggal">
        <Input id="filter-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
      </Field>
      <Button type="submit" className="lg:w-fit">
        Terapkan
      </Button>
    </form>
  );
}

function transferredCell(row: Payment): React.JSX.Element {
  const differs = !isZeroAmount(amountDifference(row.transferred_amount, row.amount));
  return (
    <div className="flex flex-col items-start gap-1">
      <Money amount={row.transferred_amount} currency={row.currency} />
      {differs ? <span className="rounded bg-amber-500/15 px-1.5 text-xs text-amber-700 dark:text-amber-300">Berbeda dari tagihan</span> : null}
    </div>
  );
}

const COLUMNS: Column<Payment>[] = [
  { key: "submitted_at", header: "Diajukan", cell: (row) => formatDateTime(row.submitted_at) },
  {
    key: "sender",
    header: "Pengirim",
    cell: (row) => (
      <div className="flex flex-col">
        <span>{row.sender_name}</span>
        <span className="text-xs text-muted-foreground">{row.sender_bank}</span>
      </div>
    ),
  },
  { key: "amount", header: "Tagihan", cell: (row) => <Money amount={row.amount} currency={row.currency} /> },
  { key: "transferred", header: "Ditransfer", cell: transferredCell },
  { key: "status", header: "Status", cell: (row) => statusLabel(row.status) },
  {
    key: "actions",
    header: "Aksi",
    cell: (row) => (
      <Link href={`${manifest.href}/${encodeURIComponent(row.id)}`} className="text-primary underline-offset-4 hover:underline">
        Lihat detail
      </Link>
    ),
  },
];

export function PaymentsPage(): React.JSX.Element {
  const router = useRouter();
  const params = useSearchParams();
  const filters = parseFilters(new URLSearchParams(params.toString()));
  const { data, error, refetch, isFetching } = usePayments(filters);
  const go = (next: PaymentFilters): void => router.replace(buildHref(manifest.href, next));

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Pembayaran</h1>
        <Button type="button" variant="outline" size="sm" disabled={isFetching} onClick={() => void refetch()}>
          Muat ulang
        </Button>
      </div>
      <FilterForm key={buildHref("", filters)} filters={filters} onApply={go} />
      {filters.status === QUEUE_STATUS ? (
        <p className="text-sm text-muted-foreground">
          Antrean verifikasi: diurutkan dari yang paling lama menunggu (urutan dari server).
        </p>
      ) : null}
      {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
      {data ? (
        <DataTable
          caption="Daftar pembayaran"
          emptyMessage="Tidak ada pembayaran."
          columns={COLUMNS}
          rows={data.items}
          meta={data.meta}
          rowKey={(row) => row.id}
          onPage={(page) => go({ ...filters, page })}
        />
      ) : error ? null : (
        <p className="text-sm text-muted-foreground">Memuat pembayaran…</p>
      )}
    </div>
  );
}
