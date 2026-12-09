import { useQuery, type UseQueryResult } from "@tanstack/react-query";

import { apiGet, apiList, apiSend, type ListResult } from "@/lib/api-client";

import type { VerificationStatus } from "./constants";
import {
  commissionResultSchema, type Guide, guideSchema, type Kyc, kycSchema, type VerifyResult, verifyResultSchema,
} from "./schemas";

export const GUIDES_KEY = ["admin", "guides"] as const;
// Owned by the overview area (queue counts); a verify changes the pending-KYC count shown there.
export const OVERVIEW_KEY = ["admin", "overview"] as const;

const guidePath = (id: string): string => `admin/tourguides/${encodeURIComponent(id)}`;

// The list holds no KYC and is not audited per row, so it uses the normal cache.
export function useGuides(status: VerificationStatus | "", page: number): UseQueryResult<ListResult<Guide>> {
  return useQuery({
    queryKey: [...GUIDES_KEY, { status, page }],
    queryFn: () => apiList("admin/tourguides", guideSchema, { verification_status: status, page }),
  });
}

// Deliberately NOT a react-query query: the backend audits every call (admin.view_guide_kyc) and the
// answer carries presigned document urls and the decrypted bank account, so nothing may cache it.
// Called only from the SensitiveReveal click handler.
export function fetchGuideKyc(id: string): Promise<Kyc> {
  return apiGet(guidePath(id), kycSchema);
}

export function verifyGuide(id: string, body: { verification_status: "verified" | "rejected"; note: string }): Promise<VerifyResult> {
  return apiSend("PATCH", `${guidePath(id)}/verify`, body, verifyResultSchema);
}

// rate: percent 0-100, or null to go back to the platform default.
export async function setCommission(id: string, rate: number | null): Promise<void> {
  await apiSend("PATCH", `${guidePath(id)}/commission`, { commission_rate: rate }, commissionResultSchema);
}
