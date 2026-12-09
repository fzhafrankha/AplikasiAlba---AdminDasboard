import { Compass } from "lucide-react";

import type { FeatureManifest } from "../types";

export const manifest: FeatureManifest = {
  id: "guides",
  label: "Tour Guide",
  href: "/guides",
  icon: Compass,
  group: "operasional",
  anyOf: ["guides.read"],
};
