// Shapes copied from internal/country/dto.go (JSON tags) and the service views; ids are UUIDs.
export const JAPAN = { id: "11111111-1111-4111-8111-111111111111", name: "Japan", iso_code: "JPN", iso2: "JP", flag_url: null, flag_emoji: "🇯🇵" };
export const PERU = { id: "22222222-2222-4222-8222-222222222222", name: "Peru", iso_code: "PER", iso2: "PE", flag_url: null, flag_emoji: null };
export const COUNTRIES = [JAPAN, PERU];

export const JAPAN_DETAIL = {
  ...JAPAN,
  official_name: "Nippon-koku",
  calling_code: "+81",
  languages: ["Japanese"],
  currency: "JPY",
  timezone: "Asia/Tokyo",
  climate_info: null,
  culture_notes: null,
  transportation_info: null,
  local_regulations: null,
  safety_info: null,
  emergency_numbers: { police: "110" },
  visa_info: null,
  popular_destinations: [],
};

export const TOKYO = {
  id: "33333333-3333-4333-8333-333333333333",
  country_id: JAPAN.id,
  name: "Tokyo",
  photo_url: null,
  tags: ["city"],
  latitude: "35.6764",
  longitude: "139.6500",
  popularity_score: 90,
};
export const KYOTO = { ...TOKYO, id: "33333333-3333-4333-8333-333333333334", name: "Kyoto", tags: [], latitude: null, longitude: null, popularity_score: 70 };
export const TOKYO_DETAIL = {
  ...TOKYO,
  description: "Capital",
  weather_info: null,
  transportation_info: null,
  country: JAPAN,
  timezone: "Asia/Tokyo",
  tourist_places: [],
  travel: null,
};

export const SENSOJI = {
  id: "44444444-4444-4444-8444-444444444444",
  destination_id: TOKYO.id,
  name: "Senso-ji",
  category: "temple",
  photo: "https://cdn.test/trevora/public/catalog/a/1.jpg",
  rating: "4.5",
  latitude: "35.7148",
  longitude: "139.7967",
  crowd_source: "unavailable",
};
export const UENO = { ...SENSOJI, id: "44444444-4444-4444-8444-444444444445", name: "Ueno Park", category: null, photo: null, rating: null, latitude: null, longitude: null, crowd_source: "estimated" };

const crowdUnavailable = { source: "unavailable", label: "Data Tidak Tersedia", current_level: null, current_percent: null, typical_busyness: null };
// The detail `crowd` block is computed for TODAY only (buildCrowd): a place whose stored crowd_source is
// "estimated" still reports crowd.source "unavailable" on a day without a slot. The two must be able to diverge.
const crowdTodayEmpty = crowdUnavailable;
export const SENSOJI_DETAIL = {
  ...SENSOJI,
  description: null,
  photos: ["https://cdn.test/trevora/public/catalog/a/1.jpg", "https://cdn.test/trevora/public/catalog/a/2.jpg"],
  address: null,
  opening_hours: null,
  website: null,
  contact_phone: null,
  estimated_cost: "500",
  cost_currency: "JPY",
  google_place_id: null,
  crowd: crowdUnavailable,
};
export const UENO_DETAIL = { ...SENSOJI_DETAIL, ...UENO, photos: [], estimated_cost: null, cost_currency: null, crowd: crowdTodayEmpty };

export const PHOTO_KEY = "public/catalog/admin-1/6f1d1c52-0000-4000-8000-000000000001.png";
export const PRESIGN = {
  file_key: PHOTO_KEY,
  upload_url: `http://localhost:9000/trevora/${PHOTO_KEY}?X-Amz-Signature=sig`,
  method: "PUT",
  headers: { "Content-Type": "image/png", "Content-Length": "4" },
  expires_at: "2026-12-09T13:00:00Z",
};
