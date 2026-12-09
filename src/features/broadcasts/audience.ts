import { AUDIENCE_ROLES, type AudienceRole } from "./constants";

export type AudienceKind = "roles" | "trip_country" | "schedule_participants" | "destination_guides";

// The request body: exactly ONE of these shapes (the backend rejects both/neither with INVALID_AUDIENCE).
export type Audience =
  | { roles: AudienceRole[] }
  | { segment: "trip_country"; country_id: string }
  | { segment: "schedule_participants"; tour_schedule_id: string }
  | { segment: "destination_guides"; destination_id: string };

export type AudienceDraft = { kind: AudienceKind; roles: Record<AudienceRole, boolean>; id: string };

export const EMPTY_AUDIENCE: AudienceDraft = { kind: "roles", roles: { traveller: false, tour_guide: false }, id: "" };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const ID_FIELD_LABELS = {
  trip_country: "ID negara (UUID)",
  schedule_participants: "ID jadwal tur (UUID)",
  destination_guides: "ID destinasi (UUID)",
} as const;

export type AudienceResult = { ok: true; value: Audience } | { ok: false; error: string };

// Builds the body from the chosen kind ONLY, so a leftover value of another kind can never be sent.
export function buildAudience(draft: AudienceDraft): AudienceResult {
  if (draft.kind === "roles") {
    const roles = AUDIENCE_ROLES.filter((r) => draft.roles[r]);
    return roles.length > 0 ? { ok: true, value: { roles } } : { ok: false, error: "Pilih minimal satu peran." };
  }
  const id = draft.id.trim();
  if (!UUID_PATTERN.test(id)) return { ok: false, error: `${ID_FIELD_LABELS[draft.kind]} harus berupa UUID yang valid.` };
  switch (draft.kind) {
    case "trip_country":
      return { ok: true, value: { segment: "trip_country", country_id: id } };
    case "schedule_participants":
      return { ok: true, value: { segment: "schedule_participants", tour_schedule_id: id } };
    case "destination_guides":
      return { ok: true, value: { segment: "destination_guides", destination_id: id } };
  }
}
