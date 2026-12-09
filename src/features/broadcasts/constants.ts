// internal/notification/broadcast.go BroadcastRequest: title `min=1,max=100`, body `min=1,max=500` (counted in runes)
export const TITLE_MAX_LENGTH = 100;
export const BODY_MAX_LENGTH = 500;

export const BROADCAST_STATUSES = ["queued", "sending", "sent", "failed"] as const;
export type BroadcastStatus = (typeof BROADCAST_STATUSES)[number];
// Only these statuses can still change: the list is polled while at least one row has one of them.
export const ACTIVE_STATUSES: readonly string[] = ["queued", "sending"];

// Audience.Roles binding: `oneof=traveller tour_guide`
export const AUDIENCE_ROLES = ["traveller", "tour_guide"] as const;
export type AudienceRole = (typeof AUDIENCE_ROLES)[number];

export const FIRST_PAGE = 1;

export const HTTP_SERVER_ERROR = 500;
export const AMBIGUOUS_SEND_MESSAGE = "Pengiriman mungkin sudah masuk antrean. Periksa riwayat sebelum mengirim ulang.";
