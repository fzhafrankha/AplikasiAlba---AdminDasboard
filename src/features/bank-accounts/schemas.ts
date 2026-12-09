import { z } from "zod";

// Mirrors payment.BankAccount (internal/payment/model.go) and BankAccountRequest (bankaccount.go).
export const bankAccountSchema = z.object({
  id: z.string(),
  bank_name: z.string(),
  account_number: z.string(),
  account_holder: z.string(),
  currency: z.string(),
  swift_code: z.string().nullable(),
  notes: z.string().nullable(),
  is_active: z.boolean(),
  display_order: z.number(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type BankAccount = z.output<typeof bankAccountSchema>;

export const bankAccountListSchema = z.array(bankAccountSchema);
// DELETE answers {deleted:true} both when the row is removed and when it is only deactivated.
export const deleteResultSchema = z.object({ deleted: z.boolean() });

// GET /admin/settings is a key -> JSON map; only the currency list is read (as form suggestions).
export const settingsCurrenciesSchema = z.object({ supported_currencies: z.array(z.string()).optional() });

// Backend validation limits (BankAccountRequest binding tags).
export const BANK_ACCOUNT_LIMITS = {
  bankName: { min: 2, max: 100 },
  accountNumber: { min: 4, max: 50 },
  accountHolder: { min: 2, max: 150 },
  swiftMax: 20,
  notesMax: 255,
  displayOrder: { min: 0, max: 1000 },
} as const;

const L = BANK_ACCOUNT_LIMITS;
const CURRENCY_PATTERN = /^[A-Z]{3}$/;
const INTEGER_PATTERN = /^\d+$/;

export type BankAccountFormInput = {
  bank_name: string;
  account_number: string;
  account_holder: string;
  currency: string;
  swift_code: string;
  notes: string;
  display_order: string;
  is_active: boolean;
};
export type BankAccountFormValues = {
  bank_name: string;
  account_number: string;
  account_holder: string;
  currency: string;
  swift_code: string;
  notes: string;
  display_order: number;
  is_active: boolean;
};
export type FormErrors = Partial<Record<keyof BankAccountFormInput, string>>;

function lengthError(value: string, min: number, max: number, label: string): string | undefined {
  if (value.length < min) return `${label} minimal ${min} karakter.`;
  if (value.length > max) return `${label} maksimal ${max} karakter.`;
  return undefined;
}

export function normalizeAccountNumber(raw: string): string {
  return raw.replace(/\s+/g, "");
}

// The backend strips spaces from account numbers, so validate (and send) the stripped form.
export function validateBankAccountForm(
  input: BankAccountFormInput,
): { ok: true; values: BankAccountFormValues } | { ok: false; errors: FormErrors } {
  const values: BankAccountFormValues = {
    bank_name: input.bank_name.trim(),
    account_number: normalizeAccountNumber(input.account_number.trim()),
    account_holder: input.account_holder.trim(),
    currency: input.currency.trim(),
    swift_code: input.swift_code.trim(),
    notes: input.notes.trim(),
    display_order: Number(input.display_order.trim()),
    is_active: input.is_active,
  };
  const errors: FormErrors = {};
  const check = (key: keyof BankAccountFormInput, message: string | undefined): void => {
    if (message) errors[key] = message;
  };
  check("bank_name", lengthError(values.bank_name, L.bankName.min, L.bankName.max, "Nama bank"));
  check("account_number", lengthError(values.account_number, L.accountNumber.min, L.accountNumber.max, "Nomor rekening"));
  check("account_holder", lengthError(values.account_holder, L.accountHolder.min, L.accountHolder.max, "Nama pemilik rekening"));
  if (!CURRENCY_PATTERN.test(values.currency)) check("currency", "Mata uang harus 3 huruf kapital (contoh: IDR).");
  if (values.swift_code.length > L.swiftMax) check("swift_code", `Kode SWIFT maksimal ${L.swiftMax} karakter.`);
  if (values.notes.length > L.notesMax) check("notes", `Catatan maksimal ${L.notesMax} karakter.`);
  const orderText = input.display_order.trim();
  const orderOk = INTEGER_PATTERN.test(orderText) && values.display_order >= L.displayOrder.min && values.display_order <= L.displayOrder.max;
  if (!orderOk) check("display_order", `Urutan tampil harus bilangan bulat ${L.displayOrder.min}-${L.displayOrder.max}.`);
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, values };
}
