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

// "/payments/abc" -> the payments manifest; unknown or root paths -> undefined.
export function featureForPath(pathname: string): FeatureManifest | undefined {
  const segment = pathname.split("/")[1] ?? "";
  return features.find((f) => f.href === `/${segment}`);
}
