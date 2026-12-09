import Decimal from "decimal.js";

import { publicConfig } from "@/config/public";

// Own constructor so the precision setting never leaks into other Decimal users.
const PreciseDecimal = Decimal.clone({ precision: publicConfig.moneyDecimalPrecision });

const AMOUNT_PATTERN = /^-?\d+(\.\d+)?$/;
const ZERO_DECIMAL = new Set<string>(publicConfig.moneyZeroDecimalCurrencies);

// Amounts are decimal strings end to end; they are never converted to a JS number.
export function addMoney(a: string, b: string): string {
  // decimal.js would also accept "0x10", "1e3", "NaN" and "Infinity"; money never should.
  for (const value of [a, b]) {
    if (!AMOUNT_PATTERN.test(value)) throw new Error(`Jumlah uang tidak valid: "${value}"`);
  }
  return new PreciseDecimal(a).plus(b).toFixed();
}

export function groupByCurrency<T extends { currency: string }>(rows: T[]): Record<string, T[]> {
  // A Map (then fromEntries) keeps currencies like "__proto__" or "constructor" harmless.
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const group = groups.get(row.currency);
    if (group) group.push(row);
    else groups.set(row.currency, [row]);
  }
  return Object.fromEntries(groups);
}

// Totals per currency. Never adds across currencies.
export function sumByCurrency<T extends { currency: string }>(
  rows: T[],
  pick: (row: T) => string,
): Record<string, string> {
  const sums = new Map<string, string>();
  for (const row of rows) sums.set(row.currency, addMoney(sums.get(row.currency) ?? "0", pick(row)));
  return Object.fromEntries(sums);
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
  // "-0" and amounts that round to zero must not show a minus sign.
  const showMinus = negative && /[1-9]/.test(text);
  return `${showMinus ? "-" : ""}${symbol} ${text}`;
}
