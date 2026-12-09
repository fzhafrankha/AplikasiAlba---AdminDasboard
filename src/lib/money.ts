import Decimal from "decimal.js";

import { publicConfig } from "@/config/public";

// Own constructor so the precision setting never leaks into other Decimal users.
const Money = Decimal.clone({ precision: publicConfig.moneyDecimalPrecision });

const AMOUNT_PATTERN = /^-?\d+(\.\d+)?$/;
const ZERO_DECIMAL = new Set<string>(publicConfig.moneyZeroDecimalCurrencies);

// Amounts are decimal strings end to end; they are never converted to a JS number.
export function addMoney(a: string, b: string): string {
  return new Money(a).plus(b).toFixed();
}

export function groupByCurrency<T extends { currency: string }>(rows: T[]): Record<string, T[]> {
  const groups: Record<string, T[]> = {};
  for (const row of rows) (groups[row.currency] ??= []).push(row);
  return groups;
}

// Totals per currency. Never adds across currencies.
export function sumByCurrency<T extends { currency: string }>(
  rows: T[],
  pick: (row: T) => string,
): Record<string, string> {
  const sums: Record<string, string> = {};
  for (const row of rows) sums[row.currency] = addMoney(sums[row.currency] ?? "0", pick(row));
  return sums;
}

// "Rp 1.500.000" / "USD 12,50". Intl formats the decimal string directly (exact, no float);
// shortcut: needs a runtime with Intl.NumberFormat v3 string support (Workers/V8, evergreen browsers).
export function formatMoney(amount: string, currency: string): string {
  const symbol = publicConfig.moneySymbols[currency] ?? currency;
  if (!AMOUNT_PATTERN.test(amount)) return `${symbol} ${amount}`;
  const digits = ZERO_DECIMAL.has(currency) ? 0 : publicConfig.moneyDefaultFractionDigits;
  const formatter = new Intl.NumberFormat(publicConfig.moneyLocale, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  const negative = amount.startsWith("-");
  const text = formatter.format((negative ? amount.slice(1) : amount) as `${number}`);
  return `${negative ? "-" : ""}${symbol} ${text}`;
}
