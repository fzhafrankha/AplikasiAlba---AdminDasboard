"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { ConfirmBar } from "./confirm-bar";
import { Field, InlineError, TextArea } from "./form-controls";
import { PAYMENT_LIMITS } from "./limits";
import { type RefundBody, validateNote, validateRefund, validateRejectReason } from "./validation";

export type Job =
  | { kind: "approve"; note: string }
  | { kind: "reject"; reason: string }
  | { kind: "refund"; body: RefundBody };

// Resolves true when the backend accepted the job (so the panel may clear its form).
export type Submit = (job: Job) => Promise<boolean | undefined>;

const CHECK_LABEL = "Nominal, nama pengirim, dan tanggal sudah dicocokkan dengan mutasi rekening";

function ApprovePanel({ submit, pending }: { submit: Submit; pending: boolean }): React.JSX.Element {
  const [checked, setChecked] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | undefined>();

  async function onSubmit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    const result = validateNote(note);
    if (!result.ok) return setError(result.error);
    setError(undefined);
    await submit({ kind: "approve", note: result.value });
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="flex flex-col gap-3" noValidate>
      <h3 className="font-medium">Setujui</h3>
      <Field id="approve-note" label="Catatan (opsional)" error={error} hint={`Maksimal ${PAYMENT_LIMITS.noteMax} karakter.`}>
        <TextArea id="approve-note" value={note} onChange={(e) => setNote(e.target.value)} aria-invalid={error ? true : undefined} />
      </Field>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-0.5 size-4" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
        <span>{CHECK_LABEL}</span>
      </label>
      <Button type="submit" disabled={!checked || pending} className="w-fit">
        Setujui pembayaran
      </Button>
    </form>
  );
}

function RejectPanel({ submit, pending }: { submit: Submit; pending: boolean }): React.JSX.Element {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [confirmed, setConfirmed] = useState<string | null>(null);

  function ask(event: React.FormEvent): void {
    event.preventDefault();
    const result = validateRejectReason(reason);
    if (!result.ok) {
      setConfirmed(null);
      return setError(result.error);
    }
    setError(undefined);
    setConfirmed(result.value);
  }

  async function confirm(): Promise<void> {
    if (confirmed === null) return;
    const ok = await submit({ kind: "reject", reason: confirmed });
    if (ok) setReason("");
    setConfirmed(null);
  }

  return (
    <form onSubmit={ask} className="flex flex-col gap-3" noValidate>
      <h3 className="font-medium">Tolak</h3>
      <Field
        id="reject-reason"
        label="Alasan penolakan"
        error={error}
        hint={`${PAYMENT_LIMITS.rejectReason.min}-${PAYMENT_LIMITS.rejectReason.max} karakter. Alasan dikirim ke traveller.`}
      >
        <TextArea id="reject-reason" value={reason} onChange={(e) => {
            setReason(e.target.value);
            setConfirmed(null); // the confirmation must always show what will be sent
          }} aria-invalid={error ? true : undefined} />
      </Field>
      <Button type="submit" variant="destructive" disabled={pending} className="w-fit">
        Tolak pembayaran
      </Button>
      {confirmed !== null ? (
        <ConfirmBar
          title="Konfirmasi penolakan"
          message={`Pembayaran akan ditolak dan booking kembali ke status menunggu pembayaran. Alasan yang dikirim ke traveller: "${confirmed}". Lanjutkan?`}
          confirmLabel="Ya, tolak pembayaran"
          pending={pending}
          onConfirm={() => void confirm()}
          onCancel={() => setConfirmed(null)}
        />
      ) : null}
    </form>
  );
}

export function ReviewPanel({ submit, pending }: { submit: Submit; pending: boolean }): React.JSX.Element {
  return (
    <section aria-label="Tinjau pembayaran" className="grid grid-cols-1 gap-6 rounded-lg border p-4 md:grid-cols-2">
      <ApprovePanel submit={submit} pending={pending} />
      <RejectPanel submit={submit} pending={pending} />
    </section>
  );
}

// Built from the same snapshot that is sent, so the confirmation cannot differ from the request.
function refundSummary(body: RefundBody): string {
  const { bank_name: bank, account_number: number, account_holder: holder, swift_code: swift } = body.refund_account;
  return `Ajukan refund ${body.percent}% dari nominal tagihan ke rekening ${bank} nomor ${number} a.n. ${holder}${swift ? ` (SWIFT ${swift})` : ""}. Alasan: "${body.reason}". Tindakan ini tidak dapat dibatalkan dari halaman ini.`;
}

const EMPTY_REFUND = { percent: "", reason: "", bank_name: "", account_number: "", account_holder: "", swift_code: "" };

export function RefundPanel({ submit, pending }: { submit: Submit; pending: boolean }): React.JSX.Element {
  const [form, setForm] = useState(EMPTY_REFUND);
  const [error, setError] = useState<string | undefined>();
  const [confirmed, setConfirmed] = useState<RefundBody | null>(null);
  const set = (key: keyof typeof EMPTY_REFUND) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setForm((prev) => ({ ...prev, [key]: e.target.value }));
    setConfirmed(null); // any edit invalidates the pending confirmation: re-press "Ajukan refund"
  };

  function ask(event: React.FormEvent): void {
    event.preventDefault();
    const result = validateRefund({
      percent: form.percent,
      reason: form.reason,
      account: { bank_name: form.bank_name, account_number: form.account_number, account_holder: form.account_holder, swift_code: form.swift_code },
    });
    if (!result.ok) {
      setConfirmed(null);
      return setError(result.error);
    }
    setError(undefined);
    setConfirmed(result.value);
  }

  async function confirm(): Promise<void> {
    if (confirmed === null) return;
    const ok = await submit({ kind: "refund", body: confirmed });
    if (ok) setForm(EMPTY_REFUND);
    setConfirmed(null);
  }

  return (
    <form onSubmit={ask} aria-label="Refund langsung" className="flex flex-col gap-3 rounded-lg border p-4" noValidate>
      <h2 className="font-medium">Refund langsung</h2>
      <p className="text-sm text-muted-foreground">
        Membuat permintaan refund dari nominal tagihan. Transfer refund diselesaikan di menu Pengembalian Dana.
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field id="refund-percent" label="Persentase refund (%)" hint="Bilangan bulat 1-100.">
          <Input id="refund-percent" inputMode="numeric" value={form.percent} onChange={set("percent")} />
        </Field>
        <Field id="refund-reason" label="Alasan refund" hint={`${PAYMENT_LIMITS.refundReason.min}-${PAYMENT_LIMITS.refundReason.max} karakter.`}>
          <Input id="refund-reason" value={form.reason} onChange={set("reason")} />
        </Field>
        <Field id="refund-bank" label="Nama bank tujuan">
          <Input id="refund-bank" value={form.bank_name} onChange={set("bank_name")} autoComplete="off" />
        </Field>
        <Field id="refund-number" label="Nomor rekening tujuan">
          <Input id="refund-number" value={form.account_number} onChange={set("account_number")} autoComplete="off" />
        </Field>
        <Field id="refund-holder" label="Nama pemilik rekening tujuan">
          <Input id="refund-holder" value={form.account_holder} onChange={set("account_holder")} autoComplete="off" />
        </Field>
        <Field id="refund-swift" label="Kode SWIFT (opsional)">
          <Input id="refund-swift" value={form.swift_code} onChange={set("swift_code")} autoComplete="off" />
        </Field>
      </div>
      {error ? <InlineError message={error} /> : null}
      <Button type="submit" variant="outline" disabled={pending} className="w-fit">
        Ajukan refund
      </Button>
      {confirmed !== null ? (
        <ConfirmBar
          title="Konfirmasi refund"
          message={refundSummary(confirmed)}
          confirmLabel="Ya, ajukan refund"
          pending={pending}
          onConfirm={() => void confirm()}
          onCancel={() => setConfirmed(null)}
        />
      ) : null}
    </form>
  );
}
