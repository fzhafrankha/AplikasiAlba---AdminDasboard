import { LayoutDashboard } from "lucide-react";

import type { FeatureManifest } from "../types";

export const manifest: FeatureManifest = {
  id: "overview",
  label: "Ringkasan",
  href: "/overview",
  icon: LayoutDashboard,
  group: "ringkasan",
  anyOf: "all",
};
