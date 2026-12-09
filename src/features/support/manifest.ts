import { LifeBuoy } from "lucide-react";

import type { FeatureManifest } from "../types";

export const manifest: FeatureManifest = {
  id: "support",
  label: "Dukungan Chat",
  href: "/support",
  icon: LifeBuoy,
  group: "dukungan",
  anyOf: ["support.chat"],
};
