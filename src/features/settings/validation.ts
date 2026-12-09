import {
  COMMISSION_MAX,
  COMMISSION_MIN,
  CURRENCIES_MAX_COUNT,
  CURRENCIES_MIN_COUNT,
  CURRENCY_CODE_PATTERN,
  HOLD_HOURS_MAX,
  HOLD_HOURS_MIN,
  MIN_HOURS_FLOOR,
  PERCENT_MAX,
  PERCENT_MIN,
  TIERS_MIN_COUNT,
} from "./constants";

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };
export type RefundTier = { min_hours_before: number; percent: number };
export type TierDraft = { minHours: string; percent: string };

const DECIMAL = /^\d+(\.\d+)?$/;
const INTEGER = /^\d+$/;
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

export function parseCommission(text: string): Parsed<number> {
  const t = text.trim();
  const rangeError = `Komisi harus berupa angka ${COMMISSION_MIN} sampai ${COMMISSION_MAX}.`;
  if (!DECIMAL.test(t)) return fail(rangeError);
  const n = Number(t);
  return n >= COMMISSION_MIN && n <= COMMISSION_MAX ? { ok: true, value: n } : fail(rangeError);
}

export function parseHoldHours(text: string): Parsed<number> {
  const t = text.trim();
  const rangeError = `Lama penahanan harus bilangan bulat ${HOLD_HOURS_MIN} sampai ${HOLD_HOURS_MAX} jam.`;
  if (!INTEGER.test(t)) return fail(rangeError);
  const n = Number(t);
  return n >= HOLD_HOURS_MIN && n <= HOLD_HOURS_MAX ? { ok: true, value: n } : fail(rangeError);
}

export function parseCurrencies(text: string): Parsed<string[]> {
  const codes = text.split(/[\s,;]+/).filter((c) => c !== "");
  if (codes.length < CURRENCIES_MIN_COUNT) return fail(`Isi minimal ${CURRENCIES_MIN_COUNT} mata uang.`);
  if (codes.length > CURRENCIES_MAX_COUNT) return fail(`Maksimal ${CURRENCIES_MAX_COUNT} mata uang.`);
  const bad = codes.find((c) => !CURRENCY_CODE_PATTERN.test(c));
  if (bad !== undefined) return fail(`Kode "${bad}" tidak valid: gunakan 3 huruf kapital (ISO 4217), contoh IDR.`);
  const dup = codes.find((c, i) => codes.indexOf(c) !== i);
  if (dup !== undefined) return fail(`Kode "${dup}" duplikat.`);
  return { ok: true, value: codes };
}

// Descending by min_hours_before; rows that are not numbers yet keep their order at the end.
export function sortTierDrafts(rows: TierDraft[]): TierDraft[] {
  const key = (r: TierDraft): number => (INTEGER.test(r.minHours.trim()) ? Number(r.minHours) : Number.NEGATIVE_INFINITY);
  return [...rows].sort((a, b) => key(b) - key(a));
}

export function toTierDrafts(tiers: readonly RefundTier[]): TierDraft[] {
  return sortTierDrafts(tiers.map((t) => ({ minHours: String(t.min_hours_before), percent: String(t.percent) })));
}

export function parseTiers(rows: TierDraft[]): Parsed<RefundTier[]> {
  if (rows.length < TIERS_MIN_COUNT) return fail(`Kebijakan refund harus punya minimal satu tier.`);
  const tiers: RefundTier[] = [];
  for (const [i, row] of rows.entries()) {
    const n = i + 1;
    const hours = row.minHours.trim();
    const percent = row.percent.trim();
    if (!INTEGER.test(hours) || Number(hours) < MIN_HOURS_FLOOR) {
      return fail(`Tier ${n}: jam minimal harus bilangan bulat ${MIN_HOURS_FLOOR} atau lebih.`);
    }
    if (!DECIMAL.test(percent) || Number(percent) < PERCENT_MIN || Number(percent) > PERCENT_MAX) {
      return fail(`Tier ${n}: persen refund harus ${PERCENT_MIN} sampai ${PERCENT_MAX}.`);
    }
    tiers.push({ min_hours_before: Number(hours), percent: Number(percent) });
  }
  const dup = tiers.find((t, i) => tiers.findIndex((o) => o.min_hours_before === t.min_hours_before) !== i);
  if (dup) return fail(`Jam minimal ${dup.min_hours_before} muncul lebih dari sekali (duplikat).`);
  if (!tiers.some((t) => t.min_hours_before === MIN_HOURS_FLOOR)) {
    return fail(`Wajib ada tier dengan jam minimal ${MIN_HOURS_FLOOR} jam (berlaku bila pembatalan sangat dekat dengan keberangkatan).`);
  }
  return { ok: true, value: tiers.sort((a, b) => b.min_hours_before - a.min_hours_before) };
}
