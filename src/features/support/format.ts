import { DISPLAY_LOCALE } from "./constants";
import type { Message } from "./schemas";

export const ROLE_LABELS: Readonly<Record<string, string>> = { traveller: "Traveller", tour_guide: "Tour guide" };

// No timeZone option on purpose: times are shown in the browser's local zone, like the other areas.
const DATE_TIME_OPTIONS: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };

export function formatDateTime(iso: string | null): string {
  if (iso === null) return "-";
  const t = Date.parse(iso);
  return Number.isNaN(t) ? "-" : new Intl.DateTimeFormat(DISPLAY_LOCALE, DATE_TIME_OPTIONS).format(t);
}

// One-line description of a message for the inbox list. Text is shown as is (rendered as plain text).
export function previewOf(m: Pick<Message, "type" | "content">): string {
  switch (m.type) {
    case "text":
      return m.content ?? "";
    case "image":
      return "Lampiran gambar";
    case "document":
      return "Lampiran dokumen";
    case "location":
      return "Lokasi dibagikan";
    case "booking_reference":
      return "Referensi booking";
    default:
      return "Pesan";
  }
}
