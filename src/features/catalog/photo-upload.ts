import { z } from "zod";

import { apiSend } from "@/lib/api-client";

import {
  BROWSER_MANAGED_HEADERS,
  PHOTO_ALLOWED_TYPES,
  PHOTO_KEY_PREFIX,
  PHOTO_MAX_BYTES,
  PHOTO_PURPOSE,
  STORAGE_PUBLIC_BASE_URL,
} from "./constants";
import { UserFacingError } from "./user-facing-error";

export class PhotoUploadError extends UserFacingError {
  constructor(message: string) {
    super(message);
    this.name = "PhotoUploadError";
  }
}

// Same rules as the backend (internal/upload catalog_photo). Checked first so a bad file never costs a presign.
export function validatePhotoFile(file: { type: string; size: number }): string | null {
  if (!PHOTO_ALLOWED_TYPES.includes(file.type)) return "Tipe file tidak didukung. Gunakan JPG, PNG, atau WebP.";
  if (file.size <= 0) return "File kosong.";
  if (file.size > PHOTO_MAX_BYTES) return `Ukuran foto maksimal ${PHOTO_MAX_BYTES / (1024 * 1024)} MB.`;
  return null;
}

const LOCAL_HOSTS: readonly string[] = ["localhost", "127.0.0.1", "[::1]", "::1"];

// Fail closed: a missing, relative or localhost photo base must never be stored on a record (the backend's
// `url` binding would accept a localhost URL and the image would be broken for every traveller). Returns
// an Indonesian problem text or null. `page` is the admin page's own location.
export function photoBaseProblem(base: string, page: { hostname: string; protocol: string }): string | null {
  const unusable = "Alamat publik penyimpanan foto belum diatur dengan benar (NEXT_PUBLIC_TREVORA_STORAGE_PUBLIC_URL). Foto tidak bisa diunggah; data tetap bisa disimpan tanpa foto.";
  let url: URL;
  try {
    url = new URL(base);
  } catch {
    return unusable;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return unusable;
  if (url.protocol === "http:" && page.protocol === "https:") return unusable;
  if (LOCAL_HOSTS.includes(url.hostname) && !LOCAL_HOSTS.includes(page.hostname)) return unusable;
  return null;
}

// Public URL of an uploaded catalog photo: public base + key. Null for any key that is not a
// catalog photo key, so a wrong response can never produce a URL to somewhere else.
export function catalogPhotoUrl(fileKey: string): string | null {
  if (!fileKey.startsWith(PHOTO_KEY_PREFIX) || fileKey.includes("..") || fileKey.includes("//")) return null;
  return `${STORAGE_PUBLIC_BASE_URL.replace(/\/+$/, "")}/${fileKey}`;
}

const presignSchema = z.object({
  file_key: z.string().min(1),
  upload_url: z.string().refine((u) => /^https?:\/\//.test(u), "bad url"),
  method: z.literal("PUT"),
  headers: z.record(z.string(), z.string()),
});

// Presign through the BFF, then PUT the file DIRECTLY to storage (never through the BFF, no cookies).
// Resolves with the public URL to store on the entity; any failure throws and yields no URL at all.
// The file name and the browser-reported type are never trusted for anything but the checks above.
export async function uploadCatalogPhoto(file: File): Promise<string> {
  const invalid = validatePhotoFile(file);
  if (invalid) throw new PhotoUploadError(invalid);
  // Checked BEFORE presign and PUT so a misconfigured base leaves no orphaned object behind.
  const baseProblem = photoBaseProblem(STORAGE_PUBLIC_BASE_URL, globalThis.location);
  if (baseProblem) throw new PhotoUploadError(baseProblem);
  const presign = await apiSend(
    "POST",
    "uploads/presign",
    { purpose: PHOTO_PURPOSE, content_type: file.type, size_bytes: file.size },
    presignSchema,
  );
  const publicUrl = catalogPhotoUrl(presign.file_key);
  if (publicUrl === null) throw new PhotoUploadError("Server mengembalikan lokasi foto yang tidak dikenal. Unggahan dibatalkan.");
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
    throw new PhotoUploadError(
      "Gagal mengunggah foto ke penyimpanan (mungkin diblokir CORS atau penyimpanan bermasalah). Data tetap bisa disimpan tanpa foto.",
    );
  }
  return publicUrl;
}
