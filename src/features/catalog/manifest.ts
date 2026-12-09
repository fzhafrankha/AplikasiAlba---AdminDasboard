import { Package } from "lucide-react";

import type { FeatureManifest } from "../types";

export const manifest: FeatureManifest = {
  id: "catalog",
  label: "Katalog",
  href: "/catalog",
  icon: Package,
  group: "konten",
  anyOf: ["catalog.write"],
};
