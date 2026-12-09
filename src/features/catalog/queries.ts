import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { z } from "zod";

import { apiGet, apiList, apiSend, type ListResult } from "@/lib/api-client";

import type { CrowdSlot } from "./crowd";
import {
  countryDetailSchema,
  type CountryDetail,
  countrySummarySchema,
  type CountrySummary,
  deletedSchema,
  destinationDetailSchema,
  type DestinationDetail,
  destinationSummarySchema,
  type DestinationSummary,
  placeDetailSchema,
  type PlaceDetail,
  placeSummarySchema,
  type PlaceSummary,
} from "./schemas";

export const CATALOG_KEY = ["admin", "catalog"] as const;

const id = (value: string): string => encodeURIComponent(value);

// ---- reads (public catalog endpoints, allowlisted GET) ----

// GET /countries is NOT paginated (a plain array, no meta): ~250 seeded rows, filtered client-side.
export const fetchCountries = (): Promise<CountrySummary[]> => apiGet("countries", z.array(countrySummarySchema));

export function useCountries(): UseQueryResult<CountrySummary[]> {
  return useQuery({ queryKey: [...CATALOG_KEY, "countries"], queryFn: fetchCountries });
}

export function useCountry(countryId: string): UseQueryResult<CountryDetail> {
  return useQuery({ queryKey: [...CATALOG_KEY, "country", countryId], queryFn: () => apiGet(`countries/${id(countryId)}`, countryDetailSchema) });
}

export function useDestinations(countryId: string, page: number, perPage?: number): UseQueryResult<ListResult<DestinationSummary>> {
  return useQuery({
    queryKey: [...CATALOG_KEY, "destinations", countryId, page, perPage ?? null],
    queryFn: () => apiList("destinations", destinationSummarySchema, { country_id: countryId, page, per_page: perPage }),
  });
}

export function useDestination(destinationId: string): UseQueryResult<DestinationDetail> {
  return useQuery({
    queryKey: [...CATALOG_KEY, "destination", destinationId],
    queryFn: () => apiGet(`destinations/${id(destinationId)}`, destinationDetailSchema),
  });
}

export function usePlaces(destinationId: string, page: number): UseQueryResult<ListResult<PlaceSummary>> {
  return useQuery({
    queryKey: [...CATALOG_KEY, "places", destinationId, page],
    queryFn: () => apiList(`destinations/${id(destinationId)}/tourist-places`, placeSummarySchema, { page }),
    enabled: destinationId !== "",
  });
}

export function usePlace(placeId: string): UseQueryResult<PlaceDetail> {
  return useQuery({ queryKey: [...CATALOG_KEY, "place", placeId], queryFn: () => apiGet(`tourist-places/${id(placeId)}`, placeDetailSchema) });
}

// ---- writes (admin/**, permission catalog.write) ----

export type CountryBody = Partial<{
  name: string;
  official_name: string;
  iso_code: string;
  iso2: string;
  flag_url: string;
  languages: string[];
  currency: string;
  timezone: string;
  climate_info: string;
  culture_notes: string;
  transportation_info: string;
  local_regulations: string;
  safety_info: string;
  emergency_numbers: Record<string, string>;
}>;

export type DestinationBody = Partial<{
  country_id: string;
  name: string;
  description: string;
  transportation_info: string;
  photo_url: string;
  latitude: number;
  longitude: number;
  tags: string[];
  popularity_score: number;
}>;

export type PlaceBody = Partial<{
  destination_id: string;
  name: string;
  category: string;
  description: string;
  photos: string[];
  address: string;
  latitude: number;
  longitude: number;
  rating: number;
  website: string;
  contact_phone: string;
  estimated_cost: number;
  cost_currency: string;
  google_place_id: string;
}>;

export const createCountry = (body: CountryBody): Promise<CountryDetail> => apiSend("POST", "admin/countries", body, countryDetailSchema);
export const updateCountry = (countryId: string, body: CountryBody): Promise<CountryDetail> =>
  apiSend("PATCH", `admin/countries/${id(countryId)}`, body, countryDetailSchema);

export const createDestination = (body: DestinationBody): Promise<DestinationDetail> =>
  apiSend("POST", "admin/destinations", body, destinationDetailSchema);
export const updateDestination = (destinationId: string, body: DestinationBody): Promise<DestinationDetail> =>
  apiSend("PATCH", `admin/destinations/${id(destinationId)}`, body, destinationDetailSchema);
export async function deleteDestination(destinationId: string): Promise<void> {
  await apiSend("DELETE", `admin/destinations/${id(destinationId)}`, undefined, deletedSchema);
}

export const createPlace = (body: PlaceBody): Promise<PlaceDetail> => apiSend("POST", "admin/tourist-places", body, placeDetailSchema);
export const updatePlace = (placeId: string, body: PlaceBody): Promise<PlaceDetail> =>
  apiSend("PATCH", `admin/tourist-places/${id(placeId)}`, body, placeDetailSchema);
export async function deletePlace(placeId: string): Promise<void> {
  await apiSend("DELETE", `admin/tourist-places/${id(placeId)}`, undefined, deletedSchema);
}

// PUT replaces the WHOLE weekly set; an empty list clears it (the backend then marks the source unavailable).
export const setCrowdPatterns = (placeId: string, patterns: CrowdSlot[]): Promise<PlaceDetail> =>
  apiSend("PUT", `admin/tourist-places/${id(placeId)}/crowd-patterns`, { patterns }, placeDetailSchema);

