import type { CountrySummary } from "./schemas";

export const countryOptions = (countries: readonly CountrySummary[]): { value: string; label: string }[] =>
  countries.map((c) => ({ value: c.id, label: `${c.name} (${c.iso_code})` }));

export const countryNameMap = (countries: readonly CountrySummary[] | undefined): Map<string, string> =>
  new Map((countries ?? []).map((c) => [c.id, `${c.name} (${c.iso_code})`]));
