"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

import { ConfirmBox } from "./confirm-box";
import { NOTE_MAX_LENGTH } from "./constants";
import { Feedback } from "./feedback";
import { formatWhen } from "./labels";
import { GUIDES_KEY, OVERVIEW_KEY, verifyGuide } from "./queries";
import type { Guide } from "./schemas";
import { useAction } from "./use-action";
import { validateVerification } from "./validation";

type Decision = "verified" | "rejected";

const CONFIRM: Record<Decision, { title: string; label: string; description: (name: string) => string }> = {
  verified: {
    title: "Verifikasi tour guide ini?",
    label: "Ya, verifikasi",
    description: (name) => `${name} akan bisa mempublikasikan jadwal tour dan muncul di pencarian.`,
  },
  rejected: {
    title: "Tolak verifikasi tour guide ini?",
    label: "Ya, tolak",
    description: (name) => `${name} akan menerima notifikasi berisi catatan penolakan dan harus mengajukan ulang.`,
  },
};

export function VerifyForm({ guide, onDone }: { guide: Guide; onDone: (message: string) => void }): React.JSX.Element {
  const [note, setNote] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<Decision | null>(null);
  const action = useAction(
    (status: Decision, text: string) => verifyGuide(guide.id, { verification_status: status, note: text }),
    [GUIDES_KEY, OVERVIEW_KEY],
    (result, status) =>
      status === "verified"
        ? `${guide.name} berhasil diverifikasi${result.verified_at ? ` (${formatWhen(result.verified_at)})` : ""}.`
        : `Verifikasi ${guide.name} ditolak.`,
    onDone,
  );
  const unsubmitted = guide.verification_status === "unsubmitted";

  function choose(status: Decision): void {
    const problem = validateVerification(status, note);
    setFieldError(problem);
    setConfirming(problem === null ? status : null);
  }

  async function confirm(status: Decision): Promise<void> {
    if ((await action.run(status, note.trim())) !== undefined) setConfirming(null);
  }

  return (
    <section aria-label="Verifikasi tour guide" className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">Verifikasi</h3>
      {unsubmitted ? (
        <p className="text-sm text-muted-foreground">Tour guide belum mengajukan dokumen verifikasi, jadi belum bisa diverifikasi atau ditolak.</p>
      ) : (
        <p className="text-xs text-muted-foreground">Buka dokumen KYC di atas dan periksa sebelum memutuskan.</p>
      )}
      <Label htmlFor={`note-${guide.id}`}>Catatan (wajib saat menolak, maks. {NOTE_MAX_LENGTH} karakter)</Label>
      <textarea
        id={`note-${guide.id}`}
        value={note}
        onChange={(e) => {
          setNote(e.target.value);
          setFieldError(null);
        }}
        rows={3}
        className="rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm"
        disabled={unsubmitted}
      />
      {fieldError ? (
        <p role="alert" className="text-sm text-destructive">
          {fieldError}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" disabled={unsubmitted || action.pending} onClick={() => choose("verified")}>
          Verifikasi
        </Button>
        <Button type="button" size="sm" variant="destructive" disabled={unsubmitted || action.pending} onClick={() => choose("rejected")}>
          Tolak
        </Button>
      </div>
      {confirming ? (
        <ConfirmBox
          title={CONFIRM[confirming].title}
          description={CONFIRM[confirming].description(guide.name)}
          confirmLabel={CONFIRM[confirming].label}
          pending={action.pending}
          onConfirm={() => void confirm(confirming)}
          onCancel={() => setConfirming(null)}
        />
      ) : null}
      <Feedback error={action.error} notice={null} />
    </section>
  );
}
