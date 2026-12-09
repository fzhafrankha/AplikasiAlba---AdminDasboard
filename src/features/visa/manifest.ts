import { Stamp } from "lucide-react";

import type { FeatureManifest } from "../types";

export const manifest: FeatureManifest = {
  id: "visa",
  label: "Visa",
  href: "/visa",
  icon: Stamp,
  group: "konten",
  anyOf: ["visa.read"],
};
