"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";

import { ErrorState } from "@/components/error-state";
import { Money } from "@/components/money";
import { SensitiveReveal } from "@/components/sensitive-reveal";
import { ApiError } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { useCan } from "@/lib/permissions";
import { useSubmitOnce } from "@/lib/use-submit-once";

import { amountDifference, isZeroAmount } from "./amounts";
import { InlineError } from "./form-controls";
import { formatDateTime, statusLabel } from "./labels";
import { QUEUE_STATUS, REFUNDABLE_STATUSES } from "./limits";
import { manifest } from "./manifest";
import { ProofView } from "./proof-view";
import { approvePayment, fetchProofUrl, PAYMENTS_KEY, refundPayment, rejectPayment, usePayment } from "./queries";
import { type Job, RefundPanel, ReviewPanel } from "./review-panels";
import type { Payment } from "./schemas";

// The payment changed under the admin (someone else reviewed it): reload instead of showing stale actions.
const STALE_CODES = new Set(["PAYMENT_NOT_UNDER_REVIEW", "PAYMENT_NOT_REFUNDABLE", "PAYMENT_NOT_FOUND"]);

// The overview queue cards count payments and refunds; its query key belongs to another area.
const OVERVIEW_KEY = ["admin", "overview"] as const;

// Commission is only meaningful once money was received; rejected payments carry zeros.
const COMMISSION_STATUSES = ["paid", "partially_refunded", "refunded"];
const REFUNDS_KEY = ["admin", "refunds"] as const; // refunds area (another area's key)

const SUCCESS_TEXT: Record<Job["kind"], string> = {
  approve: "Pembayaran disetujui.",
  reject: "Pembayaran ditolak.",
  refund: "Permintaan refund dibuat.",
};

type Notice = { kind: "success" | "error"; text: string };

function Row({ label, children }: { label: string; children: React.ReactNode }): React.JSX.Element {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:justify-between sm:gap-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-sm font-medium sm:text-right">{children}</dd>
    </div>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }): React.JSX.Element {
  return (
    <section aria-label={label} className="flex min-w-0 flex-col gap-3 rounded-lg border p-4">
      <h2 className="font-medium">{label}</h2>
      <dl className="flex flex-col gap-2">{children}</dl>
    </section>
  );
}

function MismatchWarning({ payment }: { payment: Payment }): React.JSX.Element | null {
  // An approval prompt: only while the payment still awaits verification.
  if (payment.status !== QUEUE_STATUS) return null;
  const diff = amountDifference(payment.transferred_amount, payment.amount);
  if (isZeroAmount(diff)) return null;
  return (
    <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
      Nominal transfer tidak sama dengan tagihan. Tagihan <Money amount={payment.amount} currency={payment.currency} />, ditransfer{" "}
      <Money amount={payment.transferred_amount} currency={payment.currency} /> (selisih <Money amount={diff} currency={payment.currency} />
      ). Cocokkan dengan mutasi rekening sebelum menyetujui.
    </p>
  );
}

function ReviewFacts({ payment }: { payment: Payment }): React.JSX.Element | null {
  if (payment.reviewed_at === null && payment.paid_at === null) return null;
  const { currency } = payment;
  const showCommission = COMMISSION_STATUSES.includes(payment.status);
  return (
    <Section label="Hasil peninjauan">
      {payment.reviewed_at ? <Row label="Ditinjau">{formatDateTime(payment.reviewed_at)}</Row> : null}
      {payment.reviewed_by ? <Row label="Ditinjau oleh (ID)">{payment.reviewed_by}</Row> : null}
      {payment.review_note ? <Row label="Catatan">{payment.review_note}</Row> : null}
      {payment.paid_at ? <Row label="Dibayar">{formatDateTime(payment.paid_at)}</Row> : null}
      {showCommission && payment.commission_rate ? <Row label="Komisi">{payment.commission_rate}%</Row> : null}
      {showCommission && payment.commission_amount ? (
        <Row label="Jumlah komisi">
          <Money amount={payment.commission_amount} currency={currency} />
        </Row>
      ) : null}
      {showCommission && payment.payout_amount ? (
        <Row label="Untuk tour guide">
          <Money amount={payment.payout_amount} currency={currency} />
        </Row>
      ) : null}
      {!isZeroAmount(payment.refunded_amount) ? (
        <Row label="Sudah direfund">
          <Money amount={payment.refunded_amount} currency={currency} />
        </Row>
      ) : null}
    </Section>
  );
}

function PaymentView({ payment }: { payment: Payment }): React.JSX.Element {
  const queryClient = useQueryClient();
  const canWrite = useCan("payments.write");
  const [notice, setNotice] = useState<Notice | null>(null);

  // One guard for approve, reject and refund of this payment: they can never overlap.
  const { run, pending } = useSubmitOnce(async (job: Job): Promise<boolean> => {
    setNotice(null);
    try {
      if (job.kind === "approve") await approvePayment(payment.id, job.note);
      else if (job.kind === "reject") await rejectPayment(payment.id, job.reason);
      else await refundPayment(payment.id, job.body);
      setNotice({ kind: "success", text: SUCCESS_TEXT[job.kind] });
      void queryClient.invalidateQueries({ queryKey: OVERVIEW_KEY }); // inactive: only marked stale
      if (job.kind === "refund") void queryClient.invalidateQueries({ queryKey: REFUNDS_KEY });
      await queryClient.invalidateQueries({ queryKey: PAYMENTS_KEY });
      return true;
    } catch (err) {
      setNotice({ kind: "error", text: errorMessage(err) });
      if (err instanceof ApiError && STALE_CODES.has(err.code)) await queryClient.invalidateQueries({ queryKey: PAYMENTS_KEY });
      return false;
    }
  });

  const { bank_account: account } = payment;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Detail pembayaran</h1>
        <Link href={manifest.href} className="text-sm text-primary underline-offset-4 hover:underline">
          Kembali ke daftar
        </Link>
      </div>
      <p className="text-sm text-muted-foreground">
        Status: <strong className="text-foreground">{statusLabel(payment.status)}</strong> · Booking {payment.booking_id} · Diajukan{" "}
        {formatDateTime(payment.submitted_at)}
      </p>
      <MismatchWarning payment={payment} />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Section label="Data transfer">
          <Row label="Tagihan">
            <Money amount={payment.amount} currency={payment.currency} />
          </Row>
          <Row label="Nominal ditransfer">
            <Money amount={payment.transferred_amount} currency={payment.currency} />
          </Row>
          <Row label="Nama pengirim">{payment.sender_name}</Row>
          <Row label="Bank pengirim">{payment.sender_bank}</Row>
          <Row label="Tanggal transfer">{payment.transfer_date}</Row>
        </Section>
        <Section label="Rekening tujuan">
          {account ? (
            <>
              <Row label="Bank">{account.bank_name}</Row>
              <Row label="Nomor rekening">{account.account_number}</Row>
              <Row label="Atas nama">{account.account_holder}</Row>
              <Row label="Mata uang">{account.currency}</Row>
              {account.swift_code ? <Row label="SWIFT">{account.swift_code}</Row> : null}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Rekening tujuan tidak ditemukan.</p>
          )}
        </Section>
      </div>
      <section aria-label="Bukti transfer" className="flex flex-col gap-3 rounded-lg border p-4">
        <h2 className="font-medium">Bukti transfer</h2>
        <SensitiveReveal
          label="Tampilkan bukti transfer"
          resetKey={payment.id}
          load={async () => {
            const url = await fetchProofUrl(payment.id);
            return url ? <ProofView url={url} /> : <p className="text-sm text-muted-foreground">Bukti transfer tidak tersedia.</p>;
          }}
        />
      </section>
      <ReviewFacts payment={payment} />
      {notice?.kind === "success" ? (
        <p role="status" className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm">
          {notice.text}
        </p>
      ) : null}
      {notice?.kind === "error" ? <InlineError message={notice.text} /> : null}
      {canWrite && payment.status === QUEUE_STATUS ? <ReviewPanel submit={run} pending={pending} /> : null}
      {canWrite && REFUNDABLE_STATUSES.includes(payment.status) ? <RefundPanel submit={run} pending={pending} /> : null}
    </div>
  );
}

export function PaymentDetailPage({ id }: { id: string }): React.JSX.Element {
  const { data, error, refetch } = usePayment(id);
  if (data) {
    return (
      <div className="flex flex-col gap-4">
        {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
        <PaymentView key={data.id} payment={data} />
      </div>
    );
  }
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  return <p className="text-sm text-muted-foreground">Memuat pembayaran…</p>;
}
