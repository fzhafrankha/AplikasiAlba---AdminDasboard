"use client";

import Link from "next/link";
import { useState } from "react";

import { ErrorState } from "@/components/error-state";
import { Money } from "@/components/money";
import { Button } from "@/components/ui/button";
import { useCan } from "@/lib/permissions";

import { isCancellable } from "./cancel";
import { CancelBookingPanel } from "./cancel-booking";
import { BOOKING_STATUS_LABELS, CANCELLED_BY_LABELS, formatWhen, labelFor, PAYMENT_STATUS_LABELS } from "./labels";
import { useBooking } from "./queries";
import type { Booking } from "./schemas";

function Row({ label, children }: { label: string; children: React.ReactNode }): React.JSX.Element {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  );
}

function Facts({ booking }: { booking: Booking }): React.JSX.Element {
  const { schedule, traveller } = booking;
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
      <Row label="Status">{labelFor(BOOKING_STATUS_LABELS, booking.status)}</Row>
      <Row label="Status pembayaran">{labelFor(PAYMENT_STATUS_LABELS, booking.payment_status)}</Row>
      <Row label="Jumlah peserta">{booking.participant_count}</Row>
      <Row label="Harga per peserta">
        <Money amount={booking.unit_price} currency={booking.currency} />
      </Row>
      <Row label="Total">
        <Money amount={booking.total_price} currency={booking.currency} />
      </Row>
      <Row label="Dibuat">{formatWhen(booking.created_at)}</Row>
      {booking.hold_expires_at ? <Row label="Batas pembayaran">{formatWhen(booking.hold_expires_at)}</Row> : null}
      {booking.confirmed_at ? <Row label="Dikonfirmasi">{formatWhen(booking.confirmed_at)}</Row> : null}
      {booking.completed_at ? <Row label="Selesai">{formatWhen(booking.completed_at)}</Row> : null}
      {booking.cancelled_at ? <Row label="Dibatalkan">{formatWhen(booking.cancelled_at)}</Row> : null}
      {booking.cancelled_by ? <Row label="Dibatalkan oleh">{labelFor(CANCELLED_BY_LABELS, booking.cancelled_by)}</Row> : null}
      {booking.cancelled_reason ? <Row label="Alasan pembatalan">{booking.cancelled_reason}</Row> : null}
      {traveller ? (
        <Row label="Traveller">
          <span>{traveller.name}</span> <span className="text-xs text-muted-foreground">({traveller.id})</span>
        </Row>
      ) : null}
      {schedule ? (
        <>
          <Row label="Jadwal tour">{schedule.title}</Row>
          <Row label="Tujuan">{schedule.destination_name ?? "-"}</Row>
          <Row label="Tanggal">
            {schedule.date}, {schedule.start_time}-{schedule.end_time}
          </Row>
          {schedule.guide ? <Row label="Tour guide">{schedule.guide.name}</Row> : null}
        </>
      ) : null}
      <Row label="ID jadwal">{booking.tour_schedule_id}</Row>
    </dl>
  );
}

export function BookingDetailPage({ id }: { id: string }): React.JSX.Element {
  const canCancel = useCan("bookings.cancel");
  const { data, error, refetch } = useBooking(id);
  const [cancelling, setCancelling] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-4">
      <Link href="/bookings" className="text-sm text-primary underline">
        Kembali ke daftar pemesanan
      </Link>
      <h1 className="break-all text-xl font-semibold">Booking {id}</h1>
      {notice ? (
        <p role="status" className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
          {notice}
        </p>
      ) : null}
      {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
      {data ? (
        <>
          <Facts booking={data} />
          {canCancel && isCancellable(data.status) && !cancelling ? (
            <div>
              <Button type="button" variant="destructive" onClick={() => setCancelling(true)}>
                Batalkan booking
              </Button>
            </div>
          ) : null}
          {canCancel && cancelling && isCancellable(data.status) ? (
            <CancelBookingPanel
              key={data.id}
              booking={data}
              onClose={() => setCancelling(false)}
              onCancelled={() => {
                setCancelling(false);
                setNotice("Booking dibatalkan. Traveller sudah diberi tahu.");
              }}
            />
          ) : null}
        </>
      ) : error ? null : (
        <p className="text-sm text-muted-foreground">Memuat booking…</p>
      )}
    </div>
  );
}
