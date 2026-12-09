import type { StoredAudience } from "./schemas";

export const STATUS_LABELS: Readonly<Record<string, string>> = {
  queued: "Antre",
  sending: "Mengirim",
  sent: "Terkirim",
  failed: "Gagal",
};

const ROLE_LABELS: Readonly<Record<string, string>> = { traveller: "Traveller", tour_guide: "Tour guide" };

export function statusLabel(status: string): string {
  return Object.hasOwn(STATUS_LABELS, status) ? STATUS_LABELS[status] : status;
}

export function audienceLabel(a: StoredAudience | null): string {
  if (!a) return "-";
  if (a.roles && a.roles.length > 0) return `Peran: ${a.roles.map((r) => ROLE_LABELS[r] ?? r).join(", ")}`;
  if (a.segment === "trip_country") return `Trip ke negara ${a.country_id ?? "?"}`;
  if (a.segment === "schedule_participants") return `Peserta jadwal ${a.tour_schedule_id ?? "?"}`;
  if (a.segment === "destination_guides") return `Guide destinasi ${a.destination_id ?? "?"}`;
  return "-";
}

export function formatWhen(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(d);
}
