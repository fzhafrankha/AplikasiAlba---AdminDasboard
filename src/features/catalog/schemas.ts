import { z } from "zod";

// Shapes copied from internal/country/dto.go. Go slices and maps may marshal as null; decimals
// (shopspring) are quoted strings and stay strings.
const text = z.string().nullable();
const list = z.array(z.string()).nullish().transform((v) => v ?? []);
const decimal = z.union([z.string(), z.number()]).nullable().transform((v) => (v === null ? null : String(v)));
const stringMap = z.record(z.string(), z.string()).nullish().transform((v) => v ?? {});

export const countrySummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  iso_code: z.string(),
  iso2: z.string(),
  flag_url: text,
  flag_emoji: text,
});
export type CountrySummary = z.infer<typeof countrySummarySchema>;

export const countryDetailSchema = countrySummarySchema.extend({
  official_name: text,
  calling_code: text,
  languages: list,
  currency: text,
  timezone: text,
  climate_info: text,
  culture_notes: text,
  transportation_info: text,
  local_regulations: text,
  safety_info: text,
  emergency_numbers: stringMap,
});
export type CountryDetail = z.infer<typeof countryDetailSchema>;

export const destinationSummarySchema = z.object({
  id: z.string(),
  country_id: z.string(),
  name: z.string(),
  photo_url: text,
  tags: list,
  latitude: decimal,
  longitude: decimal,
  popularity_score: z.number(),
});
export type DestinationSummary = z.infer<typeof destinationSummarySchema>;

export const destinationDetailSchema = destinationSummarySchema.extend({
  description: text,
  transportation_info: text,
  timezone: text,
});
export type DestinationDetail = z.infer<typeof destinationDetailSchema>;

export const placeSummarySchema = z.object({
  id: z.string(),
  destination_id: z.string(),
  name: z.string(),
  category: text,
  photo: text,
  rating: decimal,
  latitude: decimal,
  longitude: decimal,
  crowd_source: z.string(),
});
export type PlaceSummary = z.infer<typeof placeSummarySchema>;

export const placeDetailSchema = placeSummarySchema.extend({
  description: text,
  photos: list,
  address: text,
  website: text,
  contact_phone: text,
  estimated_cost: decimal,
  cost_currency: text,
  google_place_id: text,
  crowd: z.object({ source: z.string(), label: z.string() }),
});
export type PlaceDetail = z.infer<typeof placeDetailSchema>;

export const deletedSchema = z.object({ deleted: z.boolean() });
