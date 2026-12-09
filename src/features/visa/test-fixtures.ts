// internal/visa View JSON; ids are UUIDs.
export const JPN = { id: "11111111-1111-4111-8111-111111111111", name: "Japan", iso_code: "JPN", iso2: "JP", flag_url: null, flag_emoji: null };
export const IDN = { id: "22222222-2222-4222-8222-222222222222", name: "Indonesia", iso_code: "IDN", iso2: "ID", flag_url: null, flag_emoji: null };
export const PER = { id: "33333333-3333-4333-8333-333333333333", name: "Peru", iso_code: "PER", iso2: "PE", flag_url: null, flag_emoji: null };
export const COUNTRIES = [JPN, IDN, PER];

const DISCLAIMER = "Informasi visa dikelola admin berdasarkan sumber resmi dan dapat berubah sewaktu-waktu.";
export const OLD_RULE = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
  destination_country_id: JPN.id,
  nationality_country_id: IDN.id,
  travel_purpose: "tourism",
  visa_required: true,
  status: "visa_required",
  visa_type: "e-Visa",
  max_stay_days: 30,
  required_documents: ["passport", "photo"],
  application_process: null,
  fees: "USD 50",
  min_passport_validity_months: 6,
  official_source_url: "https://www.mofa.example.go.jp/visa",
  last_verified_at: "2026-05-01",
  disclaimer: DISCLAIMER,
};
export const FRESH_RULE = {
  ...OLD_RULE,
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
  destination_country_id: PER.id,
  visa_required: false,
  status: "visa_free",
  visa_type: null,
  max_stay_days: null,
  required_documents: [],
  fees: null,
  travel_purpose: "business",
  official_source_url: "https://www.rree.example.gob.pe/visa",
  last_verified_at: "2026-12-01",
};
