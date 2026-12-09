import { PAYMENT_LIMITS } from "./limits";

export type RefundAccountInput = { bank_name: string; account_number: string; account_holder: string; swift_code: string };
export type RefundInput = { percent: string; reason: string; account: RefundAccountInput };
export type RefundBody = {
  percent: number;
  reason: string;
  refund_account: { bank_name: string; account_number: string; account_holder: string; swift_code?: string };
};
export type Validated<T> = { ok: true; value: T } | { ok: false; error: string };

const WHOLE_NUMBER = /^\d+$/;

// Approve note: optional, trimmed, at most noteMax characters.
export function validateNote(raw: string): Validated<string> {
  const note = raw.trim();
  if (note.length > PAYMENT_LIMITS.noteMax) return { ok: false, error: `Catatan maksimal ${PAYMENT_LIMITS.noteMax} karakter.` };
  return { ok: true, value: note };
}

export function validateReason(raw: string, limits: { min: number; max: number }, label: string): Validated<string> {
  const reason = raw.trim();
  if (reason.length < limits.min) return { ok: false, error: `${label} minimal ${limits.min} karakter.` };
  if (reason.length > limits.max) return { ok: false, error: `${label} maksimal ${limits.max} karakter.` };
  return { ok: true, value: reason };
}

export function validateRejectReason(raw: string): Validated<string> {
  return validateReason(raw, PAYMENT_LIMITS.rejectReason, "Alasan penolakan");
}

function required(value: string, max: number, label: string): Validated<string> {
  const text = value.trim();
  if (text === "") return { ok: false, error: `${label} wajib diisi.` };
  if (text.length > max) return { ok: false, error: `${label} maksimal ${max} karakter.` };
  return { ok: true, value: text };
}

// Direct refund: whole percent 1-100, reason, and the destination account (all required but SWIFT).
export function validateRefund(input: RefundInput): Validated<RefundBody> {
  const { min, max } = PAYMENT_LIMITS.refundPercent;
  const percentText = input.percent.trim();
  const percent = Number(percentText);
  if (!WHOLE_NUMBER.test(percentText) || percent < min || percent > max) {
    return { ok: false, error: `Persentase refund harus bilangan bulat ${min}-${max}.` };
  }
  const reason = validateReason(input.reason, PAYMENT_LIMITS.refundReason, "Alasan refund");
  if (!reason.ok) return reason;
  const limits = PAYMENT_LIMITS.refundAccount;
  const bank = required(input.account.bank_name, limits.bankName, "Nama bank tujuan");
  if (!bank.ok) return bank;
  const number = required(input.account.account_number, limits.accountNumber, "Nomor rekening tujuan");
  if (!number.ok) return number;
  const holder = required(input.account.account_holder, limits.accountHolder, "Nama pemilik rekening tujuan");
  if (!holder.ok) return holder;
  const swift = input.account.swift_code.trim();
  if (swift.length > limits.swiftCode) return { ok: false, error: `Kode SWIFT maksimal ${limits.swiftCode} karakter.` };
  return {
    ok: true,
    value: {
      percent,
      reason: reason.value,
      refund_account: {
        bank_name: bank.value,
        account_number: number.value,
        account_holder: holder.value,
        ...(swift === "" ? {} : { swift_code: swift }),
      },
    },
  };
}
