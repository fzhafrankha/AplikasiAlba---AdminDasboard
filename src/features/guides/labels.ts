import type { VerificationStatus } from "./constants";

export const VERIFICATION_LABELS: Readonly<Record<VerificationStatus, string>> = {
  unsubmitted: "Belum mengajukan",
  pending: "Menunggu review",
  verified: "Terverifikasi",
  rejected: "Ditolak",
};

export const DOCUMENT_TYPE_LABELS: Readonly<Record<string, string>> = {
  id_card: "Kartu identitas",
  certificate: "Sertifikat",
  other: "Dokumen lain",
};

function lookup(map: Readonly<Record<string, string>>, key: string): string {
  return Object.hasOwn(map, key) ? (map[key] as string) : key;
}

export const statusLabel = (status: string): string => lookup(VERIFICATION_LABELS, status);
export const documentTypeLabel = (type: string): string => lookup(DOCUMENT_TYPE_LABELS, type);

export function formatWhen(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
}

// "12.5" -> "12,5%" (Indonesian decimal comma, no float math).
export function formatPercent(rate: string): string {
  return `${rate.replace(".", ",")}%`;
}
