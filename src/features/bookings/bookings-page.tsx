"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";

import { DataTable } from "@/components/data-table";
import { ErrorState } from "@/components/error-state";
import { Money } from "@/components/money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { type BookingFilters, EMPTY_FILTERS, parseBookingFilters } from "./filters";
import { BOOKING_STATUS_LABELS, formatWhen, labelFor, PAYMENT_STATUS_LABELS } from "./labels";
import { useBookings } from "./queries";
import { type Booking, BOOKING_STATUSES } from "./schemas";

const FIRST_PAGE = 1;

const TEXT_FILTERS = [
  { key: "traveller_id", label: "ID traveller" },
  { key: "tourguide_id", label: "ID tour guide" },
  { key: "tour_schedule_id", label: "ID jadwal tour" },
] as const;
const DATE_FILTERS = [
  { key: "date_from", label: "Tanggal dibuat dari" },
  { key: "date_to", label: "Tanggal dibuat sampai" },
] as const;

const selectClass = "h-8 rounded-lg border border-input bg-background px-2 text-sm";

// What the backend would silently ignore must not look like an applied filter.
function invalidFields(draft: BookingFilters): string[] {
  const clean = parseBookingFilters(new URLSearchParams({ ...draft }));
  return [...TEXT_FILTERS, ...DATE_FILTERS].filter(({ key }) => clean[key] !== draft[key].trim()).map(({ label }) => label);
}

export function BookingsPage(): React.JSX.Element {
  const searchParams = useSearchParams();
  const [draft, setDraft] = useState<BookingFilters>(() => parseBookingFilters(searchParams));
  const [applied, setApplied] = useState<BookingFilters>(draft);
  const [page, setPage] = useState(FIRST_PAGE);
  const [formError, setFormError] = useState<string | null>(null);
  const { data, error, refetch } = useBookings(applied, page);

  function apply(next: BookingFilters): void {
    setApplied(parseBookingFilters(new URLSearchParams({ ...next })));
    setPage(FIRST_PAGE);
  }
  function onSubmit(event: FormEvent): void {
    event.preventDefault();
    const bad = invalidFields(draft);
    if (bad.length > 0) return setFormError(`Isian tidak valid: ${bad.join(", ")}.`);
    setFormError(null);
    apply(draft);
  }
  function reset(): void {
    setDraft(EMPTY_FILTERS);
    setFormError(null);
    apply(EMPTY_FILTERS);
  }
  const set = (key: keyof BookingFilters, value: string): void => setDraft((d) => ({ ...d, [key]: value }));

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Pemesanan</h1>
      <form aria-label="Filter pemesanan" onSubmit={onSubmit} noValidate className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="booking-status">Status</Label>
          <select id="booking-status" value={draft.status} onChange={(e) => set("status", e.target.value)} className={selectClass}>
            <option value="">Semua</option>
            {BOOKING_STATUSES.map((s) => (
              <option key={s} value={s}>
                {labelFor(BOOKING_STATUS_LABELS, s)}
              </option>
            ))}
          </select>
        </div>
        {TEXT_FILTERS.map(({ key, label }) => (
          <div key={key} className="flex flex-col gap-1.5">
            <Label htmlFor={`booking-${key}`}>{label}</Label>
            <Input id={`booking-${key}`} value={draft[key]} onChange={(e) => set(key, e.target.value)} autoComplete="off" />
          </div>
        ))}
        {DATE_FILTERS.map(({ key, label }) => (
          <div key={key} className="flex flex-col gap-1.5">
            <Label htmlFor={`booking-${key}`}>{label}</Label>
            <Input id={`booking-${key}`} type="date" value={draft[key]} onChange={(e) => set(key, e.target.value)} />
          </div>
        ))}
        <div className="flex items-end gap-2">
          <Button type="submit">Terapkan</Button>
          <Button type="button" variant="outline" onClick={reset}>
            Reset
          </Button>
        </div>
      </form>
      {formError ? (
        <p role="alert" className="text-sm text-destructive">
          {formError}
        </p>
      ) : null}

      {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
      {data ? (
        <DataTable<Booking>
          caption="Daftar pemesanan"
          rows={data.items}
          meta={data.meta}
          onPage={setPage}
          rowKey={(b) => b.id}
          emptyMessage="Tidak ada pemesanan."
          columns={[
            { key: "created", header: "Dibuat", cell: (b) => formatWhen(b.created_at) },
            { key: "traveller", header: "Traveller", cell: (b) => b.traveller?.name ?? "-" },
            {
              key: "schedule",
              header: "Jadwal tour",
              cell: (b) => (
                <>
                  <div>{b.schedule?.title ?? "-"}</div>
                  {b.schedule ? <div className="text-xs text-muted-foreground">{b.schedule.date}</div> : null}
                </>
              ),
            },
            { key: "participants", header: "Peserta", cell: (b) => b.participant_count },
            { key: "total", header: "Total", cell: (b) => <Money amount={b.total_price} currency={b.currency} /> },
            { key: "status", header: "Status", cell: (b) => labelFor(BOOKING_STATUS_LABELS, b.status) },
            { key: "payment", header: "Pembayaran", cell: (b) => labelFor(PAYMENT_STATUS_LABELS, b.payment_status) },
            {
              key: "actions",
              header: "Aksi",
              cell: (b) => (
                <Link href={`/bookings/${b.id}`} aria-label={`Detail booking ${b.id}`} className="text-primary underline">
                  Detail
                </Link>
              ),
            },
          ]}
        />
      ) : error ? null : (
        <p className="text-sm text-muted-foreground">Memuat pemesanan…</p>
      )}
    </div>
  );
}
