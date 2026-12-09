"use client";

import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { useSubmitOnce } from "@/lib/use-submit-once";

import { REVIEW_UNCERTAIN_MESSAGE } from "./messages";
import { DOCUMENTS_KEY, reviewDocument } from "./queries";
import { buildReviewBody, type ReviewBody } from "./review";
import { REASON_MAX_LENGTH } from "./schemas";

const HTTP_SERVER_ERROR = 500;

type Decision = "verified" | "rejected";

const DECISIONS: readonly { value: Decision; label: string }[] = [
  { value: "verified", label: "Terverifikasi" },
  { value: "rejected", label: "Tolak" },
];

// Verify or reject. Validation runs before the confirmation step, the confirmation before the
// request, and the request goes through useSubmitOnce (double click = one PATCH).
export function ReviewForm({ documentId, onDone }: { documentId: string; onDone: () => void }): React.JSX.Element {
  const queryClient = useQueryClient();
  const [decision, setDecision] = useState<Decision | "">("");
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState<ReviewBody | null>(null);
  const [error, setError] = useState<string | null>(null);

  function edit(update: () => void): void {
    update();
    setConfirming(null);
    setError(null);
  }

  function onSubmit(event: FormEvent): void {
    event.preventDefault();
    const result = buildReviewBody({ decision, reason });
    if (!result.ok) return setError(result.error);
    setError(null);
    setConfirming(result.body);
  }

  const { run, pending } = useSubmitOnce(async (): Promise<void> => {
    if (!confirming) return;
    setError(null);
    try {
      await reviewDocument(documentId, confirming);
    } catch (err) {
      // 5xx (or no answer at all): the decision may be stored. Never leave "confirm" armed; reload
      // the list so the stored status shows, and make the admin start over from the first button.
      if (!(err instanceof ApiError) || err.status >= HTTP_SERVER_ERROR) {
        setConfirming(null);
        setError(`${REVIEW_UNCERTAIN_MESSAGE} ${errorMessage(err)}`);
        await queryClient.invalidateQueries({ queryKey: DOCUMENTS_KEY });
        return;
      }
      return setError(errorMessage(err));
    }
    await queryClient.invalidateQueries({ queryKey: DOCUMENTS_KEY });
    onDone();
  });

  return (
    <form aria-label="Tinjau dokumen" onSubmit={onSubmit} noValidate className="flex max-w-md flex-col gap-3">
      <fieldset className="flex flex-col gap-1.5">
        <legend className="text-sm font-medium">Keputusan</legend>
        {DECISIONS.map(({ value, label }) => (
          <label key={value} className="flex items-center gap-2 text-sm">
            <input type="radio" name={`decision-${documentId}`} value={value} checked={decision === value} onChange={() => edit(() => setDecision(value))} />
            {label}
          </label>
        ))}
      </fieldset>

      {decision === "rejected" ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`reason-${documentId}`}>Alasan penolakan</Label>
          <textarea
            id={`reason-${documentId}`}
            value={reason}
            rows={3}
            onChange={(e) => edit(() => setReason(e.target.value))}
            className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm"
          />
          <p className="text-xs text-muted-foreground">
            Wajib, maksimal {REASON_MAX_LENGTH} karakter. Traveller akan menerima notifikasi berisi alasan ini dan perlu mengunggah ulang.
          </p>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {confirming ? (
        <div role="alertdialog" aria-label="Konfirmasi keputusan" className="flex flex-col gap-2 rounded-lg border p-3">
          <p className="text-sm">
            Dokumen akan ditandai <strong>{confirming.status === "verified" ? "terverifikasi" : "ditolak"}</strong>. Keputusan ini dicatat di audit.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" disabled={pending} onClick={() => void run()}>
              {pending ? "Memproses…" : "Ya, simpan keputusan"}
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => setConfirming(null)}>
              Batal
            </Button>
          </div>
        </div>
      ) : (
        <div>
          <Button type="submit">Simpan keputusan</Button>
        </div>
      )}
    </form>
  );
}
