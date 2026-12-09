import { Settings } from "lucide-react";

import type { FeatureManifest } from "../types";

export const manifest: FeatureManifest = {
  id: "settings",
  label: "Pengaturan",
  href: "/settings",
  icon: Settings,
  group: "sistem",
  anyOf: "all",
};
