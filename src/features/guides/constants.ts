export const VERIFICATION_STATUSES = ["unsubmitted", "pending", "verified", "rejected"] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

// Default view of /guides: the KYC review queue.
export const DEFAULT_STATUS: VerificationStatus = "pending";
export const FIRST_PAGE = 1;

// Backend limits (tourguide.VerifyRequest / CommissionRequest).
export const NOTE_MAX_LENGTH = 500;
export const COMMISSION_MIN = 0;
export const COMMISSION_MAX = 100;
export const COMMISSION_MAX_DECIMALS = 2;
