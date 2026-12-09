import { Megaphone } from "lucide-react";

import type { FeatureManifest } from "../types";

export const manifest: FeatureManifest = {
  id: "broadcasts",
  label: "Broadcast",
  href: "/broadcasts",
  icon: Megaphone,
  group: "dukungan",
  anyOf: ["broadcasts.write"],
};
