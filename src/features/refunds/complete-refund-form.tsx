"use client";

import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorMessage } from "@/lib/errors";
import { useSubmitOnce } from "@/lib/use-submit-once";

import { PROOF_ALLOWED_TYPES, ProofUploadError, uploadProof, validateProofFile } from "./proof-upload";
import { completeRefund, REFUNDS_KEY } from "./queries";
import { REFERENCE_MAX_LENGTH } from "./schemas";

// Records that the admin transferred the money. Proof is optional; a failed upload never blocks
// completing (remove the file and submit again).
export function CompleteRefundForm({ refundId, onDone }: { refundId: string; onDone: () => void }): React.JSX.Element {
  const queryClient = useQueryClient();
  const [reference, setReference] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [proofError, setProofError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // A proof that already reached storage is reused if completing fails and is retried.
  const uploaded = useRef<{ file: File; key: string } | null>(null);

  function pickFile(next: File | null): void {
    setProofError(null);
    const invalid = next ? validateProofFile(next) : null;
    if (invalid) {
      setProofError(invalid);
      clearFile();
      return;
    }
    setFile(next);
  }
  function clearFile(): void {
    setFile(null);
    uploaded.current = null;
    if (fileInput.current) fileInput.current.value = "";
  }

  const { run, pending } = useSubmitOnce(async (): Promise<void> => {
    setFieldError(null);
    setProofError(null);
    setSubmitError(null);
    const ref = reference.trim();
    if (ref === "") return setFieldError("Nomor referensi wajib diisi.");
    if (ref.length > REFERENCE_MAX_LENGTH) return setFieldError(`Nomor referensi maksimal ${REFERENCE_MAX_LENGTH} karakter.`);

    let proofKey: string | undefined;
    if (file) {
      try {
        proofKey = uploaded.current?.file === file ? uploaded.current.key : await uploadProof(file);
        uploaded.current = { file, key: proofKey };
      } catch (err) {
        return setProofError(err instanceof ProofUploadError ? err.message : errorMessage(err));
      }
    }
    try {
      await completeRefund(refundId, proofKey ? { reference: ref, proof_file_key: proofKey } : { reference: ref });
    } catch (err) {
      return setSubmitError(errorMessage(err));
    }
    await queryClient.invalidateQueries({ queryKey: REFUNDS_KEY });
    // A completed refund changes payment refunded amounts and the overview counters.
    void queryClient.invalidateQueries({ queryKey: ["admin", "overview"] }); // owner: overview
    void queryClient.invalidateQueries({ queryKey: ["admin", "payments"] }); // owner: payments
    onDone();
  });

  function onSubmit(event: FormEvent): void {
    event.preventDefault();
    void run();
  }

  return (
    <form aria-label="Selesaikan refund" onSubmit={onSubmit} className="flex max-w-md flex-col gap-3" noValidate>
      <p className="text-sm text-muted-foreground">
        Transfer dana ke rekening tujuan terlebih dahulu, lalu catat nomor referensinya di sini. Tindakan ini tidak dapat dibatalkan.
      </p>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`ref-${refundId}`}>Nomor referensi transfer</Label>
        <Input id={`ref-${refundId}`} value={reference} onChange={(e) => setReference(e.target.value)} autoComplete="off" />
        {fieldError ? (
          <p role="alert" className="text-sm text-destructive">
            {fieldError}
          </p>
        ) : null}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`proof-${refundId}`}>Bukti transfer (opsional)</Label>
        <input
          ref={fileInput}
          id={`proof-${refundId}`}
          type="file"
          accept={PROOF_ALLOWED_TYPES.join(",")}
          onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
          className="text-sm"
        />
        {file ? (
          <div className="flex items-center gap-2 text-sm">
            <span className="min-w-0 truncate">{file.name}</span>
            <Button type="button" variant="ghost" size="sm" onClick={clearFile}>
              Hapus file bukti
            </Button>
          </div>
        ) : null}
        {proofError ? (
          <p role="alert" className="text-sm text-destructive">
            {proofError}
          </p>
        ) : null}
      </div>
      {submitError ? (
        <p role="alert" className="text-sm text-destructive">
          {submitError}
        </p>
      ) : null}
      <Button type="submit" disabled={pending}>
        {pending ? "Memproses…" : "Tandai sudah ditransfer"}
      </Button>
    </form>
  );
}
