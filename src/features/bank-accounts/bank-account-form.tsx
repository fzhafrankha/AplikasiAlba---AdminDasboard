"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorMessage } from "@/lib/errors";
import { useSubmitOnce } from "@/lib/use-submit-once";

import { Field, InlineError, TextArea } from "../payments/form-controls";
import { createBankAccount, updateBankAccount } from "./queries";
import {
  BANK_ACCOUNT_LIMITS,
  type BankAccount,
  type BankAccountFormInput,
  type BankAccountFormValues,
  type FormErrors,
  validateBankAccountForm,
} from "./schemas";

const CURRENCY_LIST_ID = "supported-currencies";

function initial(account: BankAccount | undefined): BankAccountFormInput {
  return {
    bank_name: account?.bank_name ?? "",
    account_number: account?.account_number ?? "",
    account_holder: account?.account_holder ?? "",
    currency: account?.currency ?? "",
    swift_code: account?.swift_code ?? "",
    notes: account?.notes ?? "",
    display_order: String(account?.display_order ?? 0),
    is_active: account?.is_active ?? true,
  };
}

// PATCH is partial: send only what differs from the stored account (currency is fixed on edit).
function changedFields(account: BankAccount, values: BankAccountFormValues): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (values.bank_name !== account.bank_name) body.bank_name = values.bank_name;
  if (values.account_number !== account.account_number) body.account_number = values.account_number;
  if (values.account_holder !== account.account_holder) body.account_holder = values.account_holder;
  if (values.swift_code !== (account.swift_code ?? "")) body.swift_code = values.swift_code;
  if (values.notes !== (account.notes ?? "")) body.notes = values.notes;
  if (values.display_order !== account.display_order) body.display_order = values.display_order;
  if (values.is_active !== account.is_active) body.is_active = values.is_active;
  return body;
}

function createBody(values: BankAccountFormValues): Record<string, unknown> {
  return {
    bank_name: values.bank_name,
    account_number: values.account_number,
    account_holder: values.account_holder,
    currency: values.currency,
    ...(values.swift_code === "" ? {} : { swift_code: values.swift_code }),
    ...(values.notes === "" ? {} : { notes: values.notes }),
    display_order: values.display_order,
    is_active: values.is_active,
  };
}

export function BankAccountForm({
  account,
  currencies,
  onSaved,
  onCancel,
}: {
  account?: BankAccount;
  currencies: string[];
  onSaved: (message: string) => void;
  onCancel: () => void;
}): React.JSX.Element {
  const editing = account !== undefined;
  const [form, setForm] = useState<BankAccountFormInput>(() => initial(account));
  const [errors, setErrors] = useState<FormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);

  const { run, pending } = useSubmitOnce(async (values: BankAccountFormValues): Promise<void> => {
    setServerError(null);
    try {
      if (account) {
        const body = changedFields(account, values);
        if (Object.keys(body).length === 0) return setServerError("Tidak ada perubahan.");
        await updateBankAccount(account.id, body);
      } else {
        await createBankAccount(createBody(values));
      }
      onSaved(editing ? "Rekening diperbarui." : "Rekening ditambahkan.");
    } catch (err) {
      setServerError(errorMessage(err));
    }
  });

  const text = (key: keyof BankAccountFormInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }));

  function onSubmit(event: React.FormEvent): void {
    event.preventDefault();
    const result = validateBankAccountForm(form);
    if (!result.ok) return setErrors(result.errors);
    setErrors({});
    void run(result.values);
  }

  const invalid = (key: keyof BankAccountFormInput): true | undefined => (errors[key] ? true : undefined);
  return (
    <form onSubmit={onSubmit} noValidate aria-label={editing ? "Ubah rekening" : "Tambah rekening"} className="flex flex-col gap-4 rounded-lg border p-4">
      <h2 className="font-medium">{editing ? "Ubah rekening" : "Rekening baru"}</h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field id="ba-bank" label="Nama bank" error={errors.bank_name}>
          <Input id="ba-bank" value={form.bank_name} onChange={text("bank_name")} aria-invalid={invalid("bank_name")} />
        </Field>
        <Field id="ba-number" label="Nomor rekening" error={errors.account_number} hint="Spasi dihapus otomatis.">
          <Input id="ba-number" value={form.account_number} onChange={text("account_number")} autoComplete="off" aria-invalid={invalid("account_number")} />
        </Field>
        <Field id="ba-holder" label="Nama pemilik rekening" error={errors.account_holder}>
          <Input id="ba-holder" value={form.account_holder} onChange={text("account_holder")} aria-invalid={invalid("account_holder")} />
        </Field>
        <Field
          id="ba-currency"
          label="Mata uang"
          error={errors.currency}
          hint={editing ? "Mata uang tidak dapat diubah setelah rekening dibuat." : "Kode ISO 4217, 3 huruf kapital."}
        >
          <Input
            id="ba-currency"
            list={CURRENCY_LIST_ID}
            maxLength={3}
            value={form.currency}
            disabled={editing}
            onChange={(e) => setForm((prev) => ({ ...prev, currency: e.target.value.toUpperCase() }))}
            aria-invalid={invalid("currency")}
          />
          <datalist id={CURRENCY_LIST_ID}>
            {currencies.map((code) => (
              <option key={code} value={code} />
            ))}
          </datalist>
        </Field>
        <Field id="ba-swift" label="Kode SWIFT (opsional)" error={errors.swift_code}>
          <Input id="ba-swift" value={form.swift_code} onChange={text("swift_code")} aria-invalid={invalid("swift_code")} />
        </Field>
        <Field id="ba-order" label="Urutan tampil" error={errors.display_order} hint="Angka kecil tampil lebih dulu.">
          <Input id="ba-order" inputMode="numeric" value={form.display_order} onChange={text("display_order")} aria-invalid={invalid("display_order")} />
        </Field>
      </div>
      <Field id="ba-notes" label="Catatan (opsional)" error={errors.notes} hint={`Maksimal ${BANK_ACCOUNT_LIMITS.notesMax} karakter.`}>
        <TextArea id="ba-notes" value={form.notes} onChange={text("notes")} aria-invalid={invalid("notes")} />
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="size-4" checked={form.is_active} onChange={(e) => setForm((prev) => ({ ...prev, is_active: e.target.checked }))} />
        Aktif (tampil sebagai tujuan transfer untuk traveller)
      </label>
      {serverError ? <InlineError message={serverError} /> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          Simpan
        </Button>
        <Button type="button" variant="outline" disabled={pending} onClick={onCancel}>
          Batal
        </Button>
      </div>
    </form>
  );
}
