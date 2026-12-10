import type { Permission } from "@/lib/permissions";

import { manifest as overview } from "./overview/manifest";
import { manifest as payments } from "./payments/manifest";
import { manifest as bankAccounts } from "./bank-accounts/manifest";
import { manifest as refunds } from "./refunds/manifest";
import { manifest as payouts } from "./payouts/manifest";
import { manifest as revenue } from "./revenue/manifest";
import { manifest as users } from "./users/manifest";
import { manifest as guides } from "./guides/manifest";
import { manifest as schedules } from "./schedules/manifest";
import { manifest as bookings } from "./bookings/manifest";
import { manifest as documents } from "./documents/manifest";
import { manifest as support } from "./support/manifest";
import { manifest as broadcasts } from "./broadcasts/manifest";
import { manifest as catalog } from "./catalog/manifest";
import { manifest as visa } from "./visa/manifest";
import { manifest as settings } from "./settings/manifest";
import { manifest as audit } from "./audit/manifest";
import { manifest as account } from "./account/manifest";
import type { FeatureGroup, FeatureManifest } from "./types";

export type { FeatureGroup, FeatureManifest } from "./types";

// Sidebar order. To add an area: create its manifest.ts and add it here.
export const features: FeatureManifest[] = [
  overview,
  payments,
  bankAccounts,
  refunds,
  payouts,
  revenue,
  users,
  guides,
  schedules,
  bookings,
  documents,
  support,
  broadcasts,
  catalog,
  visa,
  settings,
  audit,
  account,
];

export const FEATURE_GROUPS: readonly { id: FeatureGroup; label: string }[] = [
  { id: "ringkasan", label: "Ringkasan" },
  { id: "keuangan", label: "Keuangan" },
  { id: "operasional", label: "Operasional" },
  { id: "dukungan", label: "Dukungan" },
  { id: "konten", label: "Konten" },
  { id: "sistem", label: "Sistem" },
];

export function canOpen(feature: FeatureManifest, can: (p: Permission) => boolean): boolean {
  return feature.anyOf === "all" || feature.anyOf.some(can);
}

export function visibleFeatures(can: (p: Permission) => boolean): FeatureManifest[] {
  return features.filter((f) => canOpen(f, can));
}

export type AreaMatch =
  | { kind: "root" }
  | { kind: "area"; feature: FeatureManifest }
  | { kind: "unknown" }
  | { kind: "malformed" };

// Which area a path belongs to, by its first segment. The segment is normalized before the
// comparison (empty segments dropped, percent-decoded, lowercased) so "//payments", "/Payments"
// and "/%70ayments" cannot slip past the gate. "unknown" (no manifest) and "malformed" (undecodable)
// are for the caller to deny.
export function resolveArea(pathname: string): AreaMatch {
  const first = pathname.split("/").find((segment) => segment !== "");
  if (first === undefined) return { kind: "root" };
  let name: string;
  try {
    name = decodeURIComponent(first).toLowerCase();
  } catch {
    return { kind: "malformed" };
  }
  const feature = features.find((f) => f.href === `/${name}`);
  return feature ? { kind: "area", feature } : { kind: "unknown" };
}
