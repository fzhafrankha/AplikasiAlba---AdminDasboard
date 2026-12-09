import { DISPLAY_LOCALE, DISPLAY_TIME_ZONE } from "./constants";
import type { Message } from "./schemas";

export const ROLE_LABELS: Readonly<Record<string, string>> = { traveller: "Traveller", tour_guide: "Tour guide" };

const dateTime = new Intl.DateTimeFormat(DISPLAY_LOCALE, {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: DISPLAY_TIME_ZONE,
});

export function formatDateTime(iso: string | null): string {
  if (iso === null) return "-";
  const t = Date.parse(iso);
  return Number.isNaN(t) ? "-" : dateTime.format(t);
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
