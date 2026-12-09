import { useQuery, type UseQueryResult } from "@tanstack/react-query";

import { apiList, apiSend, type ListResult } from "@/lib/api-client";

import { fetchCountries } from "../catalog/queries";
import type { CountrySummary } from "../catalog/schemas";
import { deletedSchema, type Visa, visaSchema } from "./schemas";

export const VISA_KEY = ["admin", "visa"] as const;

export type VisaFilters = { destination_country_id: string; nationality_country_id: string };

export type VisaBody = Partial<{
  destination_country_id: string;
  nationality_country_id: string;
  travel_purpose: string;
  visa_required: boolean;
  visa_type: string;
  max_stay_days: number;
  required_documents: string[];
  application_process: string;
  fees: string;
  min_passport_validity_months: number;
  official_source_url: string;
  last_verified_at: string;
}>;

// The backend already orders oldest-verified first; the order is kept as received.
export function useVisaRules(filters: VisaFilters, page: number): UseQueryResult<ListResult<Visa>> {
  return useQuery({
    queryKey: [...VISA_KEY, "list", filters, page],
    queryFn: () =>
      apiList("admin/visa-requirements", visaSchema, {
        destination_country_id: filters.destination_country_id,
        nationality_country_id: filters.nationality_country_id,
        page,
      }),
  });
}

// Country names for the pickers and the table (GET /countries, allowlisted read).
export function useVisaCountries(): UseQueryResult<CountrySummary[]> {
  return useQuery({ queryKey: [...VISA_KEY, "countries"], queryFn: fetchCountries });
}

export const createVisa = (body: VisaBody): Promise<Visa> => apiSend("POST", "admin/visa-requirements", body, visaSchema);
export const updateVisa = (id: string, body: VisaBody): Promise<Visa> => apiSend("PATCH", `admin/visa-requirements/${encodeURIComponent(id)}`, body, visaSchema);
// HARD delete: the row is gone for good.
export async function deleteVisa(id: string): Promise<void> {
  await apiSend("DELETE", `admin/visa-requirements/${encodeURIComponent(id)}`, undefined, deletedSchema);
}
