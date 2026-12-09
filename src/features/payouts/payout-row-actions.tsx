"use client";

import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorMessage } from "@/lib/errors";
import { useSubmitOnce } from "@/lib/use-submit-once";

import { cancelPayout, markPayoutPaid, PAYOUTS_KEY } from "./queries";
import { NOTE_MAX_LENGTH, type Payout, REFERENCE_MAX_LENGTH } from "./schemas";

type Mode = "idle" | "pay" | "cancel";

// Actions for one PENDING payout: mark paid (reference required) or cancel (confirmed; earnings
// return to available).
export function PayoutRowActions({ payout, onDone }: { payout: Payout; onDone: (message: string) => void }): React.JSX.Element {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<Mode>("idle");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);

  async function finish(message: string): Promise<void> {
    setMode("idle"); // a late second click must not resubmit while the list reloads
    await queryClient.invalidateQueries({ queryKey: PAYOUTS_KEY });
    onDone(message);
  }

  const pay = useSubmitOnce(async (): Promise<void> => {
    setError(null);
    setFieldError(null);
    const ref = reference.trim();
    const trimmedNote = note.trim();
    if (ref === "") return setFieldError("Nomor referensi wajib diisi.");
    if (ref.length > REFERENCE_MAX_LENGTH) return setFieldError(`Nomor referensi maksimal ${REFERENCE_MAX_LENGTH} karakter.`);
    if (trimmedNote.length > NOTE_MAX_LENGTH) return setFieldError(`Catatan maksimal ${NOTE_MAX_LENGTH} karakter.`);
    try {
      await markPayoutPaid(payout.id, { reference: ref, ...(trimmedNote === "" ? {} : { note: trimmedNote }) });
    } catch (err) {
      return setError(errorMessage(err));
    }
    await finish("Payout ditandai dibayar.");
  });

  const cancel = useSubmitOnce(async (): Promise<void> => {
    setError(null);
    try {
      await cancelPayout(payout.id);
    } catch (err) {
      return setError(errorMessage(err));
    }
    await finish("Payout dibatalkan. Saldo kembali tersedia.");
  });

  function reset(): void {
    setMode("idle");
    setError(null);
    setFieldError(null);
  }

  const errorBox = (text: string | null): React.JSX.Element | null =>
    text ? (
      <p role="alert" className="text-sm text-destructive">
        {text}
      </p>
    ) : null;

  if (mode === "pay") {
    return (
      <form
        aria-label={`Tandai dibayar ${payout.id}`}
        noValidate
        className="flex max-w-xs flex-col gap-2"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void pay.run();
        }}
      >
        <Label htmlFor={`pay-ref-${payout.id}`}>Nomor referensi transfer</Label>
        <Input id={`pay-ref-${payout.id}`} value={reference} onChange={(e) => setReference(e.target.value)} autoComplete="off" />
        <Label htmlFor={`pay-note-${payout.id}`}>Catatan (opsional)</Label>
        <Input id={`pay-note-${payout.id}`} value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off" />
        {errorBox(fieldError)}
        {errorBox(error)}
        <div className="flex gap-2">
          <Button type="submit" size="sm" disabled={pay.pending}>
            Simpan pembayaran
          </Button>
          <Button type="button" variant="ghost" size="sm" disabled={pay.pending} onClick={reset}>
            Batal
          </Button>
        </div>
      </form>
    );
  }
  if (mode === "cancel") {
    return (
      <div className="flex max-w-xs flex-col gap-2">
        <p className="text-sm">Payout dibatalkan dan saldo guide kembali tersedia. Lanjutkan?</p>
        {errorBox(error)}
        <div className="flex gap-2">
          <Button type="button" variant="destructive" size="sm" disabled={cancel.pending} onClick={() => void cancel.run()}>
            Ya, batalkan payout
          </Button>
          <Button type="button" variant="ghost" size="sm" disabled={cancel.pending} onClick={reset}>
            Tidak
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" size="sm" aria-label={`Tandai dibayar ${payout.id}`} onClick={() => setMode("pay")}>
        Tandai dibayar
      </Button>
      <Button type="button" variant="outline" size="sm" aria-label={`Batalkan payout ${payout.id}`} onClick={() => setMode("cancel")}>
        Batalkan
      </Button>
    </div>
  );
}
