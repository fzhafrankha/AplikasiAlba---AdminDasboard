"use client";

import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useId, useState } from "react";

import { Money } from "@/components/money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorMessage } from "@/lib/errors";
import { useSubmitOnce } from "@/lib/use-submit-once";

import {
  buildCancelBody,
  isPaidCancellable,
  percentFor,
  REASON_MAX_LENGTH,
  REFUND_PERCENT_MAX,
} from "./cancel";
import { BOOKINGS_KEY, cancelBooking, useRefundPolicy } from "./queries";
import type { Booking, RefundTier } from "./schemas";

const ADMIN_DEFAULT_PERCENT = 100; // backend: refundPercent(..., ByAdmin) is "admin_cancelled:100%"

function tierLines(tiers: readonly RefundTier[]): string[] {
  const sorted = [...tiers].sort((a, b) => b.min_hours_before - a.min_hours_before);
  return sorted.map((t, i) => {
    if (t.min_hours_before > 0) return `${t.min_hours_before} jam atau lebih sebelum tour: ${t.percent}%`;
    const higher = sorted[i - 1];
    return higher ? `Kurang dari ${higher.min_hours_before} jam sebelum tour: ${t.percent}%` : `Kapan saja: ${t.percent}%`;
  });
}

function PolicyReference({ booking }: { booking: Booking }): React.JSX.Element {
  const { data, isError, isPending } = useRefundPolicy(true);
  if (isPending) return <p className="text-sm text-muted-foreground">Memuat kebijakan refund…</p>;
  if (isError || !data) {
    return <p className="text-sm text-muted-foreground">Kebijakan refund tidak dapat dimuat. Pembatalan tetap dapat dilanjutkan.</p>;
  }
  const now = booking.schedule ? percentFor(data, booking.schedule.starts_at, new Date()) : null;
  return (
    <div className="flex flex-col gap-1 text-sm">
      <p className="font-medium">Kebijakan refund untuk pembatalan oleh traveller</p>
      <p className="text-muted-foreground">
        Hanya acuan untuk mengisi persentase manual; pembatalan oleh admin tidak memakai tingkatan ini.
      </p>
      <ul className="list-disc pl-5">
        {tierLines(data).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {now !== null ? <p className="text-muted-foreground">Jika traveller membatalkan sekarang: {now}%.</p> : null}
    </div>
  );
}

// The confirm step itself: shows what will happen, takes the reason and the optional refund
// override, and only the final button sends the request (once, through useSubmitOnce).
export function CancelBookingPanel({
  booking,
  onClose,
  onCancelled,
}: {
  booking: Booking;
  onClose: () => void;
  onCancelled: () => void;
}): React.JSX.Element {
  const queryClient = useQueryClient();
  const titleId = useId();
  const [reason, setReason] = useState("");
  const [refundPercent, setRefundPercent] = useState("");
  const [error, setError] = useState<string | null>(null);
  const paid = isPaidCancellable(booking.status);

  const parsed = buildCancelBody({ reason: "xxx", refundPercent, allowOverride: paid });
  const effective = parsed.ok ? (parsed.body.refund_percent ?? ADMIN_DEFAULT_PERCENT) : null;

  const { run, pending } = useSubmitOnce(async (): Promise<void> => {
    setError(null);
    const result = buildCancelBody({ reason, refundPercent, allowOverride: paid });
    if (!result.ok) return setError(result.error);
    try {
      await cancelBooking(booking.id, result.body);
    } catch (err) {
      return setError(errorMessage(err));
    }
    await queryClient.invalidateQueries({ queryKey: BOOKINGS_KEY });
    // Cancelling rejects pending proofs and may create a refund: other areas' cached data is stale now.
    void queryClient.invalidateQueries({ queryKey: ["admin", "payments"] }); // owner: payments
    void queryClient.invalidateQueries({ queryKey: ["admin", "refunds"] }); // owner: refunds
    void queryClient.invalidateQueries({ queryKey: ["admin", "overview"] }); // owner: overview
    onCancelled();
  });

  function onSubmit(event: FormEvent): void {
    event.preventDefault();
    void run();
  }

  return (
    <form
      role="alertdialog"
      aria-labelledby={titleId}
      onSubmit={onSubmit}
      noValidate
      className="flex max-w-xl flex-col gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-4"
    >
      <h2 id={titleId} className="text-base font-semibold">
        Batalkan booking ini?
      </h2>
      {paid ? (
        <div className="flex flex-col gap-2 text-sm">
          <p>
            Refund default pembatalan oleh admin: {ADMIN_DEFAULT_PERCENT}% dari pembayaran (total booking{" "}
            <Money amount={booking.total_price} currency={booking.currency} />).
          </p>
          <p>
            Kursi dilepas dan traveller menerima notifikasi. Sebuah refund berstatus menunggu dibuat tanpa rekening tujuan: traveller
            melengkapi rekening, lalu admin keuangan mentransfer manual lewat menu Pengembalian Dana.
          </p>
          <PolicyReference booking={booking} />
        </div>
      ) : (
        <p className="text-sm">
          Booking ini belum dibayar. Pembatalan melepas kursi dan menolak bukti transfer yang sedang diperiksa. Tidak ada refund. Traveller
          menerima notifikasi.
        </p>
      )}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="cancel-reason">Alasan pembatalan</Label>
        <Input
          id="cancel-reason"
          value={reason}
          maxLength={REASON_MAX_LENGTH + 50}
          onChange={(e) => setReason(e.target.value)}
          autoComplete="off"
        />
        <p className="text-xs text-muted-foreground">Wajib, 3-{REASON_MAX_LENGTH} karakter. Dicatat di audit dan pada refund.</p>
      </div>

      {paid ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cancel-refund-percent">Persentase refund (opsional, 0-{REFUND_PERCENT_MAX})</Label>
          <Input
            id="cancel-refund-percent"
            type="text"
            inputMode="numeric"
            value={refundPercent}
            onChange={(e) => setRefundPercent(e.target.value)}
            autoComplete="off"
            className="sm:max-w-32"
          />
          <p className="text-xs text-muted-foreground">
            Kosongkan untuk memakai default ({ADMIN_DEFAULT_PERCENT}%). Isi 0 untuk membatalkan tanpa refund.
          </p>
          {effective !== null ? (
            <p className="text-sm font-medium">
              Refund yang dibuat: {effective}%{effective === 0 ? " (tidak ada refund yang dicatat)" : ""}
            </p>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="destructive" size="sm" disabled={pending}>
          {pending ? "Memproses…" : "Ya, batalkan booking"}
        </Button>
        <Button type="button" variant="outline" size="sm" disabled={pending} onClick={onClose} autoFocus>
          Batal
        </Button>
      </div>
    </form>
  );
}
