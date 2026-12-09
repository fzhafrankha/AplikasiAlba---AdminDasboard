import { isValidDate, todayUtc } from "./dates";
import { DEFAULT_PURPOSE, LIMITS, OFFICIAL_SOURCE_PREFIX, REQUIRED_DOCUMENTS, TRAVEL_PURPOSES } from "./constants";
import type { VisaBody } from "./queries";
import type { Visa } from "./schemas";

// Pure form logic (text state -> checked request body). Nothing is sent when a check fails.

export type VisaForm = {
  destination_country_id: string;
  nationality_country_id: string;
  travel_purpose: string;
  visa_required: "" | "true" | "false";
  visa_type: string;
  max_stay_days: string;
  required_documents: string[];
  application_process: string;
  fees: string;
  min_passport_validity_months: string;
  official_source_url: string;
  last_verified_at: string;
};

export type Built = { ok: true; body: VisaBody } | { ok: false; message: string };
const fail = (message: string): Built => ({ ok: false, message });
const DIGITS = /^\d+$/;

// Edit prefills the CURRENT verification date: an edit must not silently claim a re-verification.
export function visaFormFrom(v?: Visa, now: Date = new Date()): VisaForm {
  return {
    destination_country_id: v?.destination_country_id ?? "",
    nationality_country_id: v?.nationality_country_id ?? "",
    travel_purpose: v?.travel_purpose ?? DEFAULT_PURPOSE,
    visa_required: v === undefined ? "" : v.visa_required ? "true" : "false",
    visa_type: v?.visa_type ?? "",
    max_stay_days: v?.max_stay_days === null || v === undefined ? "" : String(v.max_stay_days),
    required_documents: v?.required_documents ?? [],
    application_process: v?.application_process ?? "",
    fees: v?.fees ?? "",
    min_passport_validity_months: v === undefined ? "" : String(v.min_passport_validity_months),
    official_source_url: v?.official_source_url ?? "",
    last_verified_at: v?.last_verified_at ?? todayUtc(now),
  };
}

// The backend binding is `url,startswith=https://` (case-sensitive): http:// answers 400 VALIDATION_ERROR and
// only an EMPTY value answers OFFICIAL_SOURCE_REQUIRED. Both are checked here before any request.
function sourceProblem(url: string): string | null {
  if (!url.startsWith(OFFICIAL_SOURCE_PREFIX) || url.length > LIMITS.sourceUrl) {
    return `Sumber resmi wajib berupa tautan yang diawali ${OFFICIAL_SOURCE_PREFIX} (maksimal ${LIMITS.sourceUrl} karakter).`;
  }
  try {
    return new URL(url).hostname === "" ? "Tautan sumber resmi tidak valid." : null;
  } catch {
    return "Tautan sumber resmi tidak valid.";
  }
}

const sameSet = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x) => b.includes(x));

export function buildVisaBody(form: VisaForm, current?: Visa, now: Date = new Date()): Built {
  const create = current === undefined;
  const url = form.official_source_url.trim();
  if (create) {
    if (form.destination_country_id === "") return fail("Pilih negara tujuan.");
    if (form.nationality_country_id === "") return fail("Pilih kewarganegaraan.");
    if (form.visa_required === "") return fail("Pilih status visa (wajib visa atau bebas visa).");
  }
  if (!(TRAVEL_PURPOSES as readonly string[]).includes(form.travel_purpose)) return fail("Tujuan perjalanan tidak valid.");
  const urlProblem = sourceProblem(url);
  if (urlProblem) return fail(urlProblem);
  if (!isValidDate(form.last_verified_at)) return fail("Tanggal verifikasi harus berformat YYYY-MM-DD.");
  if (form.last_verified_at > todayUtc(now)) return fail("Tanggal verifikasi tidak boleh di masa depan.");
  if (form.visa_type.length > LIMITS.visaType) return fail(`Jenis visa maksimal ${LIMITS.visaType} karakter.`);
  if (form.fees.length > LIMITS.fees) return fail(`Biaya maksimal ${LIMITS.fees} karakter.`);
  if (form.application_process.length > LIMITS.applicationProcess) return fail(`Proses pengajuan maksimal ${LIMITS.applicationProcess} karakter.`);
  const stay = form.max_stay_days.trim();
  if (stay !== "" && (!DIGITS.test(stay) || Number(stay) > LIMITS.maxStayDays)) return fail(`Lama tinggal maksimal harus bilangan bulat 0 sampai ${LIMITS.maxStayDays} hari.`);
  const months = form.min_passport_validity_months.trim();
  if (months !== "" && (!DIGITS.test(months) || Number(months) > LIMITS.minPassportMonths)) {
    return fail(`Masa berlaku paspor minimal harus bilangan bulat 0 sampai ${LIMITS.minPassportMonths} bulan.`);
  }
  const documents = REQUIRED_DOCUMENTS.filter((d) => form.required_documents.includes(d));

  const body: VisaBody = {};
  const visaType = form.visa_type.trim();
  const fees = form.fees.trim();
  const process = form.application_process.trim();
  if (create) {
    body.destination_country_id = form.destination_country_id;
    body.nationality_country_id = form.nationality_country_id;
    body.visa_required = form.visa_required === "true";
    body.travel_purpose = form.travel_purpose;
    if (visaType !== "") body.visa_type = visaType;
    if (stay !== "") body.max_stay_days = Number(stay);
    if (documents.length > 0) body.required_documents = documents;
    if (process !== "") body.application_process = process;
    if (fees !== "") body.fees = fees;
    if (months !== "") body.min_passport_validity_months = Number(months);
  } else {
    // visa_required is a select on create and a checkbox-like select on edit; the country pair is immutable (PATCH ignores it).
    if (form.visa_required !== "" && (form.visa_required === "true") !== current.visa_required) body.visa_required = form.visa_required === "true";
    if (form.travel_purpose !== current.travel_purpose) body.travel_purpose = form.travel_purpose;
    if (visaType !== (current.visa_type ?? "")) body.visa_type = visaType;
    if (stay !== "" && Number(stay) !== current.max_stay_days) body.max_stay_days = Number(stay);
    if (!sameSet(documents, current.required_documents)) body.required_documents = documents;
    if (process !== (current.application_process ?? "")) body.application_process = process;
    if (fees !== (current.fees ?? "")) body.fees = fees;
    if (months !== "" && Number(months) !== current.min_passport_validity_months) body.min_passport_validity_months = Number(months);
  }
  if (url !== (current?.official_source_url ?? "")) body.official_source_url = url;
  if (!create && Object.keys(body).length === 0 && form.last_verified_at === current.last_verified_at) return fail("Tidak ada perubahan untuk disimpan.");
  if (create) body.official_source_url = url;
  // Always sent: the backend otherwise resets last_verified_at to today on every PATCH.
  body.last_verified_at = form.last_verified_at;
  return { ok: true, body };
}
