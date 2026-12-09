"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { ErrorState } from "@/components/error-state";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/errors";
import { useSubmitOnce } from "@/lib/use-submit-once";

import { ConfirmBar } from "../payments/confirm-bar";
import { InlineError } from "../payments/form-controls";
import { BankAccountForm } from "./bank-account-form";
import {
  BANK_ACCOUNTS_KEY,
  BANK_ACCOUNTS_LIST_KEY,
  deleteBankAccount,
  updateBankAccount,
  useBankAccounts,
  useSupportedCurrencies,
} from "./queries";
import type { BankAccount } from "./schemas";

type Editor = { kind: "create" } | { kind: "edit"; account: BankAccount } | null;
type Notice = { kind: "success" | "error"; text: string };
type RowJob = { kind: "toggle"; account: BankAccount } | { kind: "delete"; account: BankAccount };

const MSG_REMOVED = "Rekening dihapus.";
const MSG_DEACTIVATED = "Rekening sudah pernah dipakai pembayaran sehingga tidak dihapus; statusnya dinonaktifkan.";
const MSG_UNKNOWN = "Permintaan hapus diterima, tetapi daftar belum bisa dimuat ulang. Muat ulang daftar untuk melihat hasilnya.";

function confirmMessage({ kind, account }: RowJob): string {
  const label = `${account.bank_name} ${account.account_number} (${account.currency})`;
  if (kind === "delete") {
    return `Hapus rekening ${label}? Jika sudah dipakai pembayaran, rekening hanya dinonaktifkan.`;
  }
  return `Nonaktifkan rekening ${label}? Traveller tidak bisa lagi memilih rekening ini, dan bila ini satu-satunya rekening aktif ${account.currency}, pembayaran dalam ${account.currency} tidak punya tujuan transfer sampai ada rekening aktif lain.`;
}

export function BankAccountsPage(): React.JSX.Element {
  const queryClient = useQueryClient();
  const { data, error, refetch } = useBankAccounts();
  const currencies = useSupportedCurrencies().data ?? [];
  const [editor, setEditor] = useState<Editor>(null);
  // Deleting and deactivating (toggle of an active account) both ask first; activating is one click.
  const [confirming, setConfirming] = useState<RowJob | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  // The backend answers {deleted:true} both when it removed the row and when it only deactivated it
  // (account already used by a payment), so the outcome is read from the refetched list.
  async function outcomeOfDelete(id: string): Promise<string> {
    await queryClient.invalidateQueries({ queryKey: BANK_ACCOUNTS_KEY });
    if (queryClient.getQueryState(BANK_ACCOUNTS_LIST_KEY)?.status === "error") return MSG_UNKNOWN;
    const list = queryClient.getQueryData<BankAccount[]>(BANK_ACCOUNTS_LIST_KEY) ?? [];
    return list.some((account) => account.id === id) ? MSG_DEACTIVATED : MSG_REMOVED;
  }

  // One guard for every row action: toggling and deleting can never overlap.
  const row = useSubmitOnce(async (job: RowJob): Promise<void> => {
    setNotice(null);
    try {
      if (job.kind === "toggle") {
        const next = !job.account.is_active;
        await updateBankAccount(job.account.id, { is_active: next });
        await queryClient.invalidateQueries({ queryKey: BANK_ACCOUNTS_KEY });
        setNotice({ kind: "success", text: next ? "Rekening diaktifkan." : "Rekening dinonaktifkan." });
      } else {
        await deleteBankAccount(job.account.id);
        setNotice({ kind: "success", text: await outcomeOfDelete(job.account.id) });
      }
    } catch (err) {
      setNotice({ kind: "error", text: errorMessage(err) });
    }
    setConfirming(null);
  });

  function saved(message: string): void {
    setEditor(null);
    setNotice({ kind: "success", text: message });
    void queryClient.invalidateQueries({ queryKey: BANK_ACCOUNTS_KEY });
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Rekening Bank</h1>
        <Button type="button" disabled={editor?.kind === "create"} onClick={() => setEditor({ kind: "create" })}>
          Tambah rekening
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">Rekening tujuan transfer traveller, semua mata uang. Rekening yang sudah dipakai pembayaran hanya bisa dinonaktifkan.</p>
      {notice?.kind === "success" ? (
        <p role="status" className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm">
          {notice.text}
        </p>
      ) : null}
      {notice?.kind === "error" ? <InlineError message={notice.text} /> : null}
      {editor ? (
        <BankAccountForm
          key={editor.kind === "edit" ? editor.account.id : "create"}
          {...(editor.kind === "edit" ? { account: editor.account } : {})}
          currencies={currencies}
          onSaved={saved}
          onCancel={() => setEditor(null)}
        />
      ) : null}
      {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
      {data ? (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Daftar rekening bank platform</caption>
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                {["Bank", "Nomor rekening", "Atas nama", "Mata uang", "Urutan", "Status", "Aksi"].map((header) => (
                  <th key={header} scope="col" className="px-3 py-2 font-medium">
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">
                    Belum ada rekening.
                  </td>
                </tr>
              ) : (
                data.map((account) => (
                  <tr key={account.id} className="border-t">
                    <td className="px-3 py-2 align-top">
                      <div>{account.bank_name}</div>
                      {account.swift_code ? <div className="text-xs text-muted-foreground">SWIFT {account.swift_code}</div> : null}
                    </td>
                    <td className="px-3 py-2 align-top tabular-nums">{account.account_number}</td>
                    <td className="px-3 py-2 align-top">{account.account_holder}</td>
                    <td className="px-3 py-2 align-top">{account.currency}</td>
                    <td className="px-3 py-2 align-top">{account.display_order}</td>
                    <td className="px-3 py-2 align-top">{account.is_active ? "Aktif" : "Nonaktif"}</td>
                    <td className="px-3 py-2 align-top">
                      <div className="flex flex-wrap gap-1.5">
                        <Button type="button" size="sm" variant="outline" onClick={() => setEditor({ kind: "edit", account })}>
                          Ubah
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={row.pending}
                          onClick={() => (account.is_active ? setConfirming({ kind: "toggle", account }) : void row.run({ kind: "toggle", account }))}
                        >
                          {account.is_active ? "Nonaktifkan" : "Aktifkan"}
                        </Button>
                        <Button type="button" size="sm" variant="destructive" disabled={row.pending} onClick={() => setConfirming({ kind: "delete", account })}>
                          Hapus
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : error ? null : (
        <p className="text-sm text-muted-foreground">Memuat rekening…</p>
      )}
      {confirming ? (
        <ConfirmBar
          title={confirming.kind === "delete" ? "Konfirmasi hapus rekening" : "Konfirmasi nonaktifkan rekening"}
          message={confirmMessage(confirming)}
          confirmLabel={confirming.kind === "delete" ? "Ya, hapus rekening" : "Ya, nonaktifkan rekening"}
          pending={row.pending}
          onConfirm={() => void row.run(confirming)}
          onCancel={() => setConfirming(null)}
        />
      ) : null}
    </div>
  );
}
