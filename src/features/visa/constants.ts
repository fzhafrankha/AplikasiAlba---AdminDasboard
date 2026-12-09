// Backend values and limits (internal/visa AdminRequest).

export const FIRST_PAGE = 1;
export const LIST_PATH = "/visa";

// A rule not re-verified for this many days is highlighted as stale.
export const VISA_STALE_DAYS = 180;

export const TRAVEL_PURPOSES = ["tourism", "business", "study", "work", "transit", "family"] as const;
export type TravelPurpose = (typeof TRAVEL_PURPOSES)[number];
export const DEFAULT_PURPOSE: TravelPurpose = "tourism";
export const PURPOSE_LABELS: Readonly<Record<TravelPurpose, string>> = {
  tourism: "Wisata",
  business: "Bisnis",
  study: "Studi",
  work: "Kerja",
  transit: "Transit",
  family: "Keluarga",
};

export const REQUIRED_DOCUMENTS = [
  "passport", "visa", "flight_ticket", "hotel_booking", "travel_insurance", "identity_card", "photo", "bank_statement", "other",
] as const;
export const DOCUMENT_LABELS: Readonly<Record<(typeof REQUIRED_DOCUMENTS)[number], string>> = {
  passport: "Paspor",
  visa: "Visa",
  flight_ticket: "Tiket pesawat",
  hotel_booking: "Pemesanan hotel",
  travel_insurance: "Asuransi perjalanan",
  identity_card: "Kartu identitas",
  photo: "Pas foto",
  bank_statement: "Rekening koran",
  other: "Lainnya",
};

export const OFFICIAL_SOURCE_PREFIX = "https://";
export const LIMITS = {
  sourceUrl: 512,
  visaType: 50,
  maxStayDays: 3650,
  fees: 100,
  applicationProcess: 10000,
  minPassportMonths: 24,
} as const;

export const MS_PER_DAY = 24 * 60 * 60 * 1000;
