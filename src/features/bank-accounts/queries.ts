import { useQuery, type UseQueryResult } from "@tanstack/react-query";

import { apiGet, apiSend } from "@/lib/api-client";

import {
  type BankAccount,
  bankAccountListSchema,
  bankAccountSchema,
  deleteResultSchema,
  settingsCurrenciesSchema,
} from "./schemas";

export const BANK_ACCOUNTS_KEY = ["admin", "bank-accounts"] as const;
export const BANK_ACCOUNTS_LIST_KEY = [...BANK_ACCOUNTS_KEY, "list"] as const;
const CURRENCIES_KEY = [...BANK_ACCOUNTS_KEY, "supported-currencies"] as const;

export function useBankAccounts(): UseQueryResult<BankAccount[]> {
  return useQuery({ queryKey: BANK_ACCOUNTS_LIST_KEY, queryFn: () => apiGet("admin/bank-accounts", bankAccountListSchema) });
}

// Suggestions for the currency field only; a failure just means no suggestions.
export function useSupportedCurrencies(): UseQueryResult<string[]> {
  return useQuery({
    queryKey: CURRENCIES_KEY,
    queryFn: async () => (await apiGet("admin/settings", settingsCurrenciesSchema)).supported_currencies ?? [],
  });
}

function accountPath(id: string): string {
  return `admin/bank-accounts/${encodeURIComponent(id)}`;
}

export function createBankAccount(body: Record<string, unknown>): Promise<BankAccount> {
  return apiSend("POST", "admin/bank-accounts", body, bankAccountSchema);
}

export function updateBankAccount(id: string, body: Record<string, unknown>): Promise<BankAccount> {
  return apiSend("PATCH", accountPath(id), body, bankAccountSchema);
}

export function deleteBankAccount(id: string): Promise<{ deleted: boolean }> {
  return apiSend("DELETE", accountPath(id), undefined, deleteResultSchema);
}
