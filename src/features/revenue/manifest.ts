import { TrendingUp } from "lucide-react";

import type { FeatureManifest } from "../types";

export const manifest: FeatureManifest = {
  id: "revenue",
  label: "Pendapatan",
  href: "/revenue",
  icon: TrendingUp,
  group: "keuangan",
  anyOf: ["revenue.read"],
};
