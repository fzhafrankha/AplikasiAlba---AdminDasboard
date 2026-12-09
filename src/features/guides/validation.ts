import { COMMISSION_MAX, COMMISSION_MAX_DECIMALS, COMMISSION_MIN, NOTE_MAX_LENGTH } from "./constants";

// null = valid. Checked before any request is made.
export function validateVerification(status: "verified" | "rejected", note: string): string | null {
  const trimmed = note.trim();
  if (status === "rejected" && trimmed === "") return "Catatan wajib diisi saat menolak verifikasi.";
  if (trimmed.length > NOTE_MAX_LENGTH) return `Catatan maksimal ${NOTE_MAX_LENGTH} karakter.`;
  return null;
}

export type CommissionInput = { ok: true; value: number | null } | { ok: false; message: string };

const NUMBER = /^\d+(?:[.,]\d+)?$/;

// Empty = null (reset to default). "0" is a real 0%. Comma or dot as decimal separator.
export function parseCommission(input: string): CommissionInput {
  const text = input.trim();
  if (text === "") return { ok: true, value: null };
  const range = `Komisi harus berupa angka ${COMMISSION_MIN} sampai ${COMMISSION_MAX}.`;
  if (!NUMBER.test(text)) return { ok: false, message: range };
  const normalized = text.replace(",", ".");
  const decimals = normalized.split(".")[1] ?? "";
  if (decimals.length > COMMISSION_MAX_DECIMALS) return { ok: false, message: `Komisi maksimal ${COMMISSION_MAX_DECIMALS} angka desimal.` };
  const value = Number(normalized);
  if (value < COMMISSION_MIN || value > COMMISSION_MAX) return { ok: false, message: range };
  return { ok: true, value };
}
