import type { LucideIcon } from "lucide-react";

import type { Permission } from "@/lib/permissions";

export type FeatureGroup = "ringkasan" | "keuangan" | "operasional" | "dukungan" | "konten" | "sistem";

export interface FeatureManifest {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
  group: FeatureGroup;
  // The area opens when the admin holds at least one of these ("all": every admin).
  anyOf: Permission[] | "all";
}
