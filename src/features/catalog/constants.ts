// Backend limits and fixed values for the catalog area (internal/country, internal/upload).

export const FIRST_PAGE = 1;

// Pickers (destination of a place, country of a destination) load one page of this size.
export const PICKER_PAGE_SIZE = 100;

// Crowd pattern grid (country.CrowdSlot: day_of_week 0..6 with 0 = Sunday, hour 0..23, level 0..100).
export const DAYS_IN_WEEK = 7;
export const HOURS_IN_DAY = 24;
export const CROWD_MAX_SLOTS = DAYS_IN_WEEK * HOURS_IN_DAY;
export const CROWD_LEVEL_MIN = 0;
export const CROWD_LEVEL_MAX = 100;
export const DAY_LABELS: readonly string[] = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

// Backend crowd_data_source values (country.CrowdEstimated / CrowdUnavailable / CrowdActual).
export const CROWD_SOURCE_LABELS: Readonly<Record<string, string>> = {
  estimated: "Perkiraan",
  unavailable: "Tidak tersedia",
  actual: "Data aktual",
};

// Photo upload (internal/upload: purpose catalog_photo, public/catalog, 5 MB, jpeg/png/webp).
export const PHOTO_PURPOSE = "catalog_photo";
export const PHOTO_ALLOWED_TYPES: readonly string[] = ["image/jpeg", "image/png", "image/webp"];
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const PHOTO_KEY_PREFIX = "public/catalog/";
// The presign response carries no public URL (only the S3 endpoint URL, which is not public on R2).
// The public base is the backend's R2_PUBLIC_BASE_URL; inlined at build time like wsBaseUrl.
export const STORAGE_PUBLIC_BASE_URL = process.env.NEXT_PUBLIC_TREVORA_STORAGE_PUBLIC_URL ?? "http://localhost:9000/trevora";
// Forbidden request headers: the browser sets them itself from the body.
export const BROWSER_MANAGED_HEADERS: ReadonlySet<string> = new Set(["content-length", "host"]);

// Request limits (country.CountryRequest / DestinationRequest / TouristPlaceRequest).
export const LIMITS = {
  countryName: 100,
  officialName: 200,
  isoCode: 3,
  iso2: 2,
  url: 512,
  longText: 10000,
  languages: 30,
  destinationName: 100,
  tags: 20,
  tag: 30,
  placeName: 150,
  category: 50,
  address: 255,
  photos: 20,
  contactPhone: 50,
  googlePlaceId: 255,
  ratingMax: 5,
  currency: 3,
  latitude: 90,
  longitude: 180,
} as const;
