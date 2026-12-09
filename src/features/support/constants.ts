// Tunables and static values for the support chat area (no literals in logic).

// WebSocket reconnect: delay = min(MAX, INITIAL * 2^(failures-1)) scaled by jitter in [JITTER_FLOOR, 1].
export const WS_INITIAL_DELAY_MS = 1000;
export const WS_MAX_DELAY_MS = 10000;
export const WS_MAX_ATTEMPTS = 6; // consecutive failures (no `connected` event) before giving up
export const WS_JITTER_FLOOR = 0.5;
export const WS_NORMAL_CLOSE_CODE = 1000;
export const WS_POLICY_CLOSE_CODE = 1008; // backend "session revoked": reconnecting would be refused
export const WS_START_DELAY_MS = 0; // defers the first connect so a StrictMode remount cancels it

// Messages
export const HISTORY_LIMIT = 30; // backend default; above 100 it falls back to 30
export const MAX_TEXT_LENGTH = 4000; // runes, mirrors chat.maxTextLen
export const CHAT_GC_TIME_MS = 0; // chat contents are private: nothing lingers once unobserved

// Attachments. Mirrors upload purpose chat_attachment (internal/upload: docTypes, maxSize 10 MB).
export const ATTACHMENT_PURPOSE = "chat_attachment";
export const ATTACHMENT_IMAGE_TYPES: readonly string[] = ["image/jpeg", "image/png", "image/webp"];
export const ATTACHMENT_PDF_TYPE = "application/pdf";
export const ATTACHMENT_ACCEPT = [...ATTACHMENT_IMAGE_TYPES, ATTACHMENT_PDF_TYPE].join(",");
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;

// URL params: /support?room=<id>&unanswered=true
export const ROOM_PARAM = "room";
export const UNANSWERED_PARAM = "unanswered";
export const PAGE_PARAM = "page";
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const DISPLAY_TIME_ZONE = "Asia/Jakarta";
export const DISPLAY_LOCALE = "id-ID";
