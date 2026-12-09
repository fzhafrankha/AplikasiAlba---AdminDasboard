import { RotateCcw } from "lucide-react";

import type { FeatureManifest } from "../types";

export const manifest: FeatureManifest = {
  id: "refunds",
  label: "Pengembalian Dana",
  href: "/refunds",
  icon: RotateCcw,
  group: "keuangan",
  anyOf: ["refunds.write"],
};
