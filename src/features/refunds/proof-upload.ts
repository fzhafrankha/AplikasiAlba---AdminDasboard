import { z } from "zod";

import { apiSend } from "@/lib/api-client";

// Mirrors the backend rule for purpose=refund_proof (internal/upload: docTypes, maxSize 10 MB).
// Checked client-side first so a bad file never costs a presign request.
export const PROOF_ALLOWED_TYPES: readonly string[] = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
export const PROOF_MAX_BYTES = 10 * 1024 * 1024;
export const PROOF_PURPOSE = "refund_proof";
// Forbidden request headers: the browser sets them itself from the body.
const BROWSER_MANAGED_HEADERS = new Set(["content-length", "host"]);

export class ProofUploadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProofUploadError";
  }
}

export function validateProofFile(file: { type: string; size: number }): string | null {
  if (!PROOF_ALLOWED_TYPES.includes(file.type)) return "Tipe file tidak didukung. Gunakan JPG, PNG, WebP, atau PDF.";
  if (file.size <= 0) return "File kosong.";
  if (file.size > PROOF_MAX_BYTES) return `Ukuran file maksimal ${PROOF_MAX_BYTES / (1024 * 1024)} MB.`;
  return null;
}

const presignSchema = z.object({
  file_key: z.string().min(1),
  upload_url: z.string().refine((u) => /^https?:\/\//.test(u), "bad url"),
  method: z.literal("PUT"),
  headers: z.record(z.string(), z.string()),
});

// Presign through the BFF, then PUT the file DIRECTLY to storage (never through the BFF).
// Returns the file key to send as proof_file_key. The upload url is never logged or stored.
export async function uploadProof(file: File): Promise<string> {
  const invalid = validateProofFile(file);
  if (invalid) throw new ProofUploadError(invalid);
  const presign = await apiSend(
    "POST",
    "uploads/presign",
    { purpose: PROOF_PURPOSE, content_type: file.type, size_bytes: file.size },
    presignSchema,
  );
  const headers = new Headers();
  for (const [name, value] of Object.entries(presign.headers)) {
    if (!BROWSER_MANAGED_HEADERS.has(name.toLowerCase())) headers.set(name, value);
  }
  let ok = false;
  try {
    const res = await fetch(presign.upload_url, { method: presign.method, headers, body: file, credentials: "omit" });
    ok = res.ok;
  } catch {
    ok = false;
  }
  if (!ok) {
    throw new ProofUploadError(
      "Gagal mengunggah bukti ke penyimpanan (mungkin diblokir CORS atau penyimpanan bermasalah). Coba lagi, atau hapus file untuk menyelesaikan tanpa bukti.",
    );
  }
  return presign.file_key;
}
