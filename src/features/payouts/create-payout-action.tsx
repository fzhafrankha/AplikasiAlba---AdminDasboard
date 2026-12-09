"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { Money } from "@/components/money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorMessage } from "@/lib/errors";
import { useSubmitOnce } from "@/lib/use-submit-once";

import { shortId } from "./labels";
import { createPayout, PAYOUTS_KEY } from "./queries";
import { type AvailableBalance, NOTE_MAX_LENGTH } from "./schemas";

// Bundles ALL available earnings of one guide in one currency into a pending payout.
export function CreatePayoutAction({
  balance,
  onDone,
}: {
  balance: AvailableBalance;
  onDone: (message: string) => void;
}): React.JSX.Element {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const name = balance.guide_name || shortId(balance.tourguide_id);
  const noteId = `payout-note-${balance.tourguide_id}-${balance.currency}`;

  const { run, pending } = useSubmitOnce(async (): Promise<void> => {
    setError(null);
    const trimmed = note.trim();
    if (trimmed.length > NOTE_MAX_LENGTH) return setError(`Catatan maksimal ${NOTE_MAX_LENGTH} karakter.`);
    try {
      await createPayout({
        tourguide_id: balance.tourguide_id,
        currency: balance.currency,
        ...(trimmed === "" ? {} : { note: trimmed }),
      });
    } catch (err) {
      return setError(errorMessage(err));
    }
    // Close the confirmation right away: a late second click must not offer a second payout.
    setOpen(false);
    setNote("");
    await queryClient.invalidateQueries({ queryKey: PAYOUTS_KEY });
    onDone("Payout berhasil dibuat.");
  });

  if (!open) {
    return (
      <Button type="button" variant="outline" size="sm" aria-label={`Buat payout ${name} ${balance.currency}`} onClick={() => setOpen(true)}>
        Buat payout
      </Button>
    );
  }
  return (
    <div className="flex max-w-xs flex-col gap-2">
      <p className="text-sm">
        Semua saldo tersedia <Money amount={balance.amount} currency={balance.currency} /> ({balance.earnings_count} pendapatan)
        akan dibundel menjadi satu payout untuk {name}.
      </p>
      <Label htmlFor={noteId}>Catatan (opsional)</Label>
      <Input id={noteId} value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off" />
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={pending} onClick={() => void run()}>
          Ya, buat payout
        </Button>
        <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => setOpen(false)}>
          Batal
        </Button>
      </div>
    </div>
  );
}
