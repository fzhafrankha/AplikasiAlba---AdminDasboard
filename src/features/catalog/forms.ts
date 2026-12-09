import { LIMITS } from "./constants";
import type { CountryBody, DestinationBody, PlaceBody } from "./queries";
import type { CountryDetail, DestinationDetail, PlaceDetail } from "./schemas";

// Pure form logic: text state -> validated request body. Nothing is sent when a check fails, and an
// edit sends ONLY the fields that changed (the backend PATCH is partial; "" clears a text field).

export type Built<T> = { ok: true; body: T } | { ok: false; message: string };

const NO_CHANGE = "Tidak ada perubahan untuk disimpan.";
const fail = (message: string): { ok: false; message: string } => ({ ok: false, message });
const DECIMAL = /^-?\d+(\.\d+)?$/;
const DIGITS = /^\d+$/;

function validUrl(value: string): boolean {
  if (value.length > LIMITS.url) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

// Optional decimal within [min, max]; null = blank (omit), undefined = invalid.
function optionalNumber(text: string, min: number, max: number): number | null | undefined {
  const t = text.trim();
  if (t === "") return null;
  if (!DECIMAL.test(t)) return undefined;
  const n = Number(t);
  return n >= min && n <= max ? n : undefined;
}

const splitList = (text: string): string[] =>
  text
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part !== "");

const sameNumber = (text: string, current: string | null): boolean => (text.trim() === "" ? current === null : current !== null && Number(text) === Number(current));

// ---- country ----

export type CountryForm = {
  name: string;
  official_name: string;
  iso_code: string;
  iso2: string;
  flag_url: string;
  currency: string;
  timezone: string;
  languages: string;
  climate_info: string;
  culture_notes: string;
  transportation_info: string;
  local_regulations: string;
  safety_info: string;
  emergency_numbers: string;
};

export const COUNTRY_TEXT_FIELDS = ["climate_info", "culture_notes", "transportation_info", "local_regulations", "safety_info"] as const;

export function countryFormFrom(c?: CountryDetail): CountryForm {
  return {
    name: c?.name ?? "",
    official_name: c?.official_name ?? "",
    iso_code: c?.iso_code ?? "",
    iso2: c?.iso2 ?? "",
    flag_url: c?.flag_url ?? "",
    currency: c?.currency ?? "",
    timezone: c?.timezone ?? "",
    languages: (c?.languages ?? []).join(", "),
    climate_info: c?.climate_info ?? "",
    culture_notes: c?.culture_notes ?? "",
    transportation_info: c?.transportation_info ?? "",
    local_regulations: c?.local_regulations ?? "",
    safety_info: c?.safety_info ?? "",
    emergency_numbers: Object.entries(c?.emergency_numbers ?? {}).map(([k, v]) => `${k}: ${v}`).join("\n"),
  };
}

function parseEmergency(text: string): Record<string, string> | null {
  const out: Record<string, string> = {};
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line === "") continue;
    const at = line.indexOf(":");
    const label = at < 0 ? "" : line.slice(0, at).trim();
    const number = at < 0 ? "" : line.slice(at + 1).trim();
    if (label === "" || number === "") return null;
    out[label] = number;
  }
  return out;
}

export function buildCountryBody(form: CountryForm, current?: CountryDetail): Built<CountryBody> {
  const name = form.name.trim();
  const isoCode = form.iso_code.trim().toUpperCase();
  const iso2 = form.iso2.trim().toUpperCase();
  const currency = form.currency.trim().toUpperCase();
  const officialName = form.official_name.trim();
  const flagUrl = form.flag_url.trim();
  if (name.length < 1 || name.length > LIMITS.countryName) return fail(`Nama negara wajib diisi (maksimal ${LIMITS.countryName} karakter).`);
  if (!/^[A-Z]{3}$/.test(isoCode)) return fail("Kode ISO harus 3 huruf (contoh: JPN).");
  if (!/^[A-Z]{2}$/.test(iso2)) return fail("Kode ISO2 harus 2 huruf (contoh: JP).");
  if (officialName.length > LIMITS.officialName) return fail(`Nama resmi maksimal ${LIMITS.officialName} karakter.`);
  if (flagUrl !== "" && !validUrl(flagUrl)) return fail("URL bendera harus berupa URL http(s) yang valid.");
  // Required (create and edit): an empty value passes the backend's omitempty binding and is stored as "",
  // which silently changes how schedule and crowd hours are read (timezone) or priced (currency).
  if (!/^[A-Z]{3}$/.test(currency)) return fail("Mata uang wajib diisi dengan kode 3 huruf (contoh: JPY).");
  if (form.timezone.trim() === "") return fail("Zona waktu wajib diisi (contoh: Asia/Tokyo).");
  const languages = splitList(form.languages);
  if (languages.length > LIMITS.languages) return fail(`Bahasa maksimal ${LIMITS.languages} item.`);
  const emergency = parseEmergency(form.emergency_numbers);
  if (emergency === null) return fail('Nomor darurat: satu per baris dengan format "Nama: nomor".');
  for (const field of COUNTRY_TEXT_FIELDS) {
    if (form[field].length > LIMITS.longText) return fail(`Teks maksimal ${LIMITS.longText} karakter.`);
  }

  const next: Record<string, unknown> = {
    name, iso_code: isoCode, iso2, official_name: officialName, flag_url: flagUrl, currency, timezone: form.timezone.trim(),
    languages, emergency_numbers: emergency,
  };
  for (const field of COUNTRY_TEXT_FIELDS) next[field] = form[field].trim();

  const before = countryFormFrom(current);
  const prev: Record<string, unknown> = {
    name: before.name, iso_code: before.iso_code, iso2: before.iso2, official_name: before.official_name, flag_url: before.flag_url,
    currency: before.currency, timezone: before.timezone, languages: splitList(before.languages), emergency_numbers: parseEmergency(before.emergency_numbers),
  };
  for (const field of COUNTRY_TEXT_FIELDS) prev[field] = before[field].trim();

  const body: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(next)) {
    const isEmpty = value === "" || (Array.isArray(value) && value.length === 0) || (typeof value === "object" && !Array.isArray(value) && value !== null && Object.keys(value).length === 0);
    if (current === undefined) {
      if (!isEmpty) body[key] = value;
    } else if (JSON.stringify(value) !== JSON.stringify(prev[key])) {
      body[key] = value;
    }
  }
  if (current !== undefined && Object.keys(body).length === 0) return fail(NO_CHANGE);
  return { ok: true, body: body as CountryBody };
}

// ---- destination ----

export type DestinationForm = {
  country_id: string;
  name: string;
  description: string;
  transportation_info: string;
  latitude: string;
  longitude: string;
  tags: string;
  popularity_score: string;
};

export function destinationFormFrom(d?: DestinationDetail, countryId = ""): DestinationForm {
  return {
    country_id: d?.country_id ?? countryId,
    name: d?.name ?? "",
    description: d?.description ?? "",
    transportation_info: d?.transportation_info ?? "",
    latitude: d?.latitude ?? "",
    longitude: d?.longitude ?? "",
    tags: (d?.tags ?? []).join(", "),
    popularity_score: d ? String(d.popularity_score) : "",
  };
}

// hasNewPhoto: a file was chosen; the caller adds photo_url after the upload succeeded.
export function buildDestinationBody(form: DestinationForm, current: DestinationDetail | undefined, hasNewPhoto: boolean): Built<DestinationBody> {
  const name = form.name.trim();
  if (form.country_id === "") return fail("Pilih negara.");
  if (name.length < 1 || name.length > LIMITS.destinationName) return fail(`Nama destinasi wajib diisi (maksimal ${LIMITS.destinationName} karakter).`);
  if (form.description.length > LIMITS.longText || form.transportation_info.length > LIMITS.longText) return fail(`Teks maksimal ${LIMITS.longText} karakter.`);
  const latitude = optionalNumber(form.latitude, -LIMITS.latitude, LIMITS.latitude);
  const longitude = optionalNumber(form.longitude, -LIMITS.longitude, LIMITS.longitude);
  if (latitude === undefined) return fail(`Latitude harus angka antara -${LIMITS.latitude} dan ${LIMITS.latitude}.`);
  if (longitude === undefined) return fail(`Longitude harus angka antara -${LIMITS.longitude} dan ${LIMITS.longitude}.`);
  const tags = splitList(form.tags).map((t) => t.toLowerCase());
  if (tags.length > LIMITS.tags || tags.some((t) => t.length > LIMITS.tag)) return fail(`Tag maksimal ${LIMITS.tags} item, masing-masing ${LIMITS.tag} karakter.`);
  const scoreText = form.popularity_score.trim();
  if (scoreText !== "" && !DIGITS.test(scoreText)) return fail("Skor popularitas harus bilangan bulat 0 atau lebih.");

  const body: DestinationBody = {};
  const set = <K extends keyof DestinationBody>(key: K, value: DestinationBody[K], changed: boolean): void => {
    if (changed) body[key] = value;
  };
  const create = current === undefined;
  set("country_id", form.country_id, create || form.country_id !== current.country_id);
  set("name", name, create || name !== current.name);
  const description = form.description.trim();
  set("description", description, create ? description !== "" : description !== (current.description ?? ""));
  const transport = form.transportation_info.trim();
  set("transportation_info", transport, create ? transport !== "" : transport !== (current.transportation_info ?? ""));
  if (latitude !== null) set("latitude", latitude, create || !sameNumber(form.latitude, current.latitude));
  if (longitude !== null) set("longitude", longitude, create || !sameNumber(form.longitude, current.longitude));
  set("tags", tags, create ? tags.length > 0 : JSON.stringify(tags) !== JSON.stringify(current.tags));
  if (scoreText !== "") set("popularity_score", Number(scoreText), create || Number(scoreText) !== current.popularity_score);

  if (!create && !hasNewPhoto && Object.keys(body).length === 0) return fail(NO_CHANGE);
  return { ok: true, body };
}

// ---- tourist place ----

export type PlaceForm = {
  destination_id: string;
  name: string;
  category: string;
  description: string;
  address: string;
  latitude: string;
  longitude: string;
  rating: string;
  website: string;
  contact_phone: string;
  estimated_cost: string;
  cost_currency: string;
  google_place_id: string;
};

export function placeFormFrom(destinationId: string, p?: PlaceDetail): PlaceForm {
  return {
    destination_id: p?.destination_id ?? destinationId,
    name: p?.name ?? "",
    category: p?.category ?? "",
    description: p?.description ?? "",
    address: p?.address ?? "",
    latitude: p?.latitude ?? "",
    longitude: p?.longitude ?? "",
    rating: p?.rating ?? "",
    website: p?.website ?? "",
    contact_phone: p?.contact_phone ?? "",
    estimated_cost: p?.estimated_cost ?? "",
    cost_currency: p?.cost_currency ?? "",
    google_place_id: p?.google_place_id ?? "",
  };
}

export type PhotoPlan = { existing: readonly string[]; hasNewPhoto: boolean };
export type BuiltPlace = { ok: true; body: PlaceBody; photosChanged: boolean } | { ok: false; message: string };

// The photos array is replaced as a whole by PATCH, so photosChanged tells the caller to send
// existing + the uploaded URL (the upload happens after this validation passes).
export function buildPlaceBody(form: PlaceForm, current: PlaceDetail | undefined, photos: PhotoPlan): BuiltPlace {
  const name = form.name.trim();
  if (form.destination_id === "") return fail("Pilih destinasi.");
  if (name.length < 1 || name.length > LIMITS.placeName) return fail(`Nama tempat wajib diisi (maksimal ${LIMITS.placeName} karakter).`);
  if (form.category.length > LIMITS.category) return fail(`Kategori maksimal ${LIMITS.category} karakter.`);
  if (form.description.length > LIMITS.longText) return fail(`Deskripsi maksimal ${LIMITS.longText} karakter.`);
  if (form.address.length > LIMITS.address) return fail(`Alamat maksimal ${LIMITS.address} karakter.`);
  if (form.contact_phone.length > LIMITS.contactPhone) return fail(`Telepon maksimal ${LIMITS.contactPhone} karakter.`);
  if (form.google_place_id.length > LIMITS.googlePlaceId) return fail(`Google Place ID maksimal ${LIMITS.googlePlaceId} karakter.`);
  const website = form.website.trim();
  if (website !== "" && !validUrl(website)) return fail("Website harus berupa URL http(s) yang valid.");
  const currency = form.cost_currency.trim();
  if (currency !== "" && !/^[A-Z]{3}$/.test(currency)) return fail("Mata uang biaya harus kode 3 huruf kapital (contoh: JPY).");
  const latitude = optionalNumber(form.latitude, -LIMITS.latitude, LIMITS.latitude);
  const longitude = optionalNumber(form.longitude, -LIMITS.longitude, LIMITS.longitude);
  const rating = optionalNumber(form.rating, 0, LIMITS.ratingMax);
  const cost = optionalNumber(form.estimated_cost, 0, Number.MAX_SAFE_INTEGER);
  if (latitude === undefined) return fail(`Latitude harus angka antara -${LIMITS.latitude} dan ${LIMITS.latitude}.`);
  if (longitude === undefined) return fail(`Longitude harus angka antara -${LIMITS.longitude} dan ${LIMITS.longitude}.`);
  if (rating === undefined) return fail(`Rating harus angka 0 sampai ${LIMITS.ratingMax}.`);
  if (cost === undefined) return fail("Perkiraan biaya harus angka 0 atau lebih.");
  const photoCount = photos.existing.length + (photos.hasNewPhoto ? 1 : 0);
  if (photoCount > LIMITS.photos) return fail(`Foto maksimal ${LIMITS.photos}.`);

  const body: PlaceBody = {};
  const create = current === undefined;
  const text = (key: "category" | "description" | "address" | "contact_phone" | "google_place_id" | "website" | "cost_currency", value: string): void => {
    if (create ? value !== "" : value !== (current[key] ?? "")) body[key] = value;
  };
  if (create || form.destination_id !== current.destination_id) body.destination_id = form.destination_id;
  if (create || name !== current.name) body.name = name;
  text("category", form.category.trim());
  text("description", form.description.trim());
  text("address", form.address.trim());
  text("contact_phone", form.contact_phone.trim());
  text("google_place_id", form.google_place_id.trim());
  text("website", website);
  text("cost_currency", currency);
  if (latitude !== null && (create || !sameNumber(form.latitude, current.latitude))) body.latitude = latitude;
  if (longitude !== null && (create || !sameNumber(form.longitude, current.longitude))) body.longitude = longitude;
  if (rating !== null && (create || !sameNumber(form.rating, current.rating))) body.rating = rating;
  if (cost !== null && (create || !sameNumber(form.estimated_cost, current.estimated_cost))) body.estimated_cost = cost;

  const removed = !create && photos.existing.length !== current.photos.length;
  const photosChanged = photos.hasNewPhoto || removed;
  if (!create && !photosChanged && Object.keys(body).length === 0) return fail(NO_CHANGE);
  return { ok: true, body, photosChanged };
}
