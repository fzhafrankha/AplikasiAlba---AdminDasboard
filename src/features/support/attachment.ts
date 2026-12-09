import { z } from "zod";

import { apiSend } from "@/lib/api-client";

import {
  ATTACHMENT_IMAGE_TYPES,
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_PDF_TYPE,
  ATTACHMENT_PURPOSE,
} from "./constants";

// Forbidden request headers: the browser sets them itself from the body.
const BROWSER_MANAGED_HEADERS = new Set(["content-length", "host"]);

export class AttachmentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AttachmentError";
  }
}

// Checked client-side first so a bad file never costs a presign request.
export function validateAttachment(file: { type: string; size: number }): string | null {
  if (!ATTACHMENT_IMAGE_TYPES.includes(file.type) && file.type !== ATTACHMENT_PDF_TYPE) {
    return "Tipe file tidak didukung. Gunakan JPG, PNG, WebP, atau PDF.";
  }
  if (file.size <= 0) return "File kosong.";
  if (file.size > ATTACHMENT_MAX_BYTES) return `Ukuran file maksimal ${ATTACHMENT_MAX_BYTES / (1024 * 1024)} MB.`;
  return null;
}

// Message type the backend expects for the uploaded file.
export function messageTypeFor(file: { type: string }): "image" | "document" {
  return file.type === ATTACHMENT_PDF_TYPE ? "document" : "image";
}

const presignSchema = z.object({
  file_key: z.string().min(1),
  upload_url: z.string().refine((u) => /^https?:\/\//.test(u), "bad url"),
  method: z.literal("PUT"),
  headers: z.record(z.string(), z.string()),
});

// Presign through the BFF, then PUT the file DIRECTLY to storage (never through the BFF).
// Returns the file key to send as the message content. The upload url is never logged or stored.
export async function uploadAttachment(file: File): Promise<string> {
  const invalid = validateAttachment(file);
  if (invalid) throw new AttachmentError(invalid);
  const presign = await apiSend(
    "POST",
    "uploads/presign",
    { purpose: ATTACHMENT_PURPOSE, content_type: file.type, size_bytes: file.size },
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
    throw new AttachmentError(
      "Gagal mengunggah lampiran ke penyimpanan (mungkin diblokir CORS atau penyimpanan bermasalah). Coba lagi.",
    );
  }
  return presign.file_key;
}
