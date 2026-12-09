"use client";

import { Money } from "@/components/money";
import { SensitiveReveal } from "@/components/sensitive-reveal";
import { Button } from "@/components/ui/button";
import { useCan } from "@/lib/permissions";

import { CompleteRefundForm } from "./complete-refund-form";
import { formatWhen, statusLabel } from "./labels";
import type { Refund } from "./schemas";

// Master-detail panel for one refund. The destination account and the proof link are revealed
// only on click, straight from the row already fetched (no extra request); resetKey = refund id
// so switching refunds never shows the previous one's data. Mount with key={refund.id}.
export function RefundDetailPanel({
  refund,
  onClose,
  onCompleted,
}: {
  refund: Refund;
  onClose: () => void;
  onCompleted: () => void;
}): React.JSX.Element {
  const canWrite = useCan("refunds.write");
  const pending = refund.status === "pending";

  return (
    <section aria-label={`Detail refund ${refund.id}`} className="flex flex-col gap-4 rounded-lg border p-4">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-base font-semibold">Refund {refund.id}</h2>
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          Tutup
        </Button>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted-foreground">Jumlah</dt>
        <dd><Money amount={refund.amount} currency={refund.currency} /> ({refund.percent}%)</dd>
        <dt className="text-muted-foreground">Status</dt>
        <dd>{statusLabel(refund.status)}</dd>
        <dt className="text-muted-foreground">Booking</dt>
        <dd className="break-all">{refund.booking_id}</dd>
        <dt className="text-muted-foreground">Kebijakan</dt>
        <dd>{refund.policy_tier}</dd>
        {refund.reason ? (
          <>
            <dt className="text-muted-foreground">Alasan</dt>
            <dd>{refund.reason}</dd>
          </>
        ) : null}
        {refund.reference ? (
          <>
            <dt className="text-muted-foreground">Referensi transfer</dt>
            <dd>{refund.reference}</dd>
          </>
        ) : null}
        {refund.completed_at ? (
          <>
            <dt className="text-muted-foreground">Selesai</dt>
            <dd>{formatWhen(refund.completed_at)}</dd>
          </>
        ) : null}
      </dl>

      <div className="flex flex-col gap-1">
        <h3 className="text-sm font-medium">Rekening tujuan</h3>
        {refund.account_provided ? (
          <SensitiveReveal
            label="Tampilkan rekening tujuan"
            resetKey={refund.id}
            load={async () => {
              const { account } = refund.reveal();
              return account ? (
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                  <dt className="text-muted-foreground">Bank</dt>
                  <dd>{account.bank_name}</dd>
                  <dt className="text-muted-foreground">Nomor rekening</dt>
                  <dd>{account.account_number}</dd>
                  <dt className="text-muted-foreground">Atas nama</dt>
                  <dd>{account.account_holder}</dd>
                  {account.swift_code ? (
                    <>
                      <dt className="text-muted-foreground">Kode SWIFT</dt>
                      <dd>{account.swift_code}</dd>
                    </>
                  ) : null}
                </dl>
              ) : (
                <p className="text-sm">Rekening tidak tersedia.</p>
              );
            }}
          />
        ) : (
          <p className="text-sm text-muted-foreground">Traveller belum mengisi rekening tujuan refund.</p>
        )}
      </div>

      {refund.has_proof ? (
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-medium">Bukti transfer</h3>
          <SensitiveReveal
            label="Tampilkan bukti transfer"
            resetKey={refund.id}
            load={async () => {
              const { proofUrl } = refund.reveal();
              return proofUrl ? (
                <a href={proofUrl} target="_blank" rel="noopener noreferrer" className="text-sm text-primary underline">
                  Buka bukti transfer (tautan sementara)
                </a>
              ) : (
                <p className="text-sm">Bukti tidak tersedia.</p>
              );
            }}
          />
        </div>
      ) : null}

      {pending && canWrite && refund.account_provided ? (
        <CompleteRefundForm refundId={refund.id} onDone={onCompleted} />
      ) : null}
    </section>
  );
}
