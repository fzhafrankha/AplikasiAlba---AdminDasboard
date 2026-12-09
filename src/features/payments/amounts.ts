import { addMoney } from "@/lib/money";

const ZERO_PATTERN = /^-?0(\.0+)?$/;

function negate(amount: string): string {
  return amount.startsWith("-") ? amount.slice(1) : `-${amount}`;
}

// transferred - expected, as an exact decimal string (shared money helper, never a JS number).
export function amountDifference(transferred: string, expected: string): string {
  return addMoney(transferred, negate(expected));
}

export function isZeroAmount(amount: string): boolean {
  return ZERO_PATTERN.test(amount);
}
