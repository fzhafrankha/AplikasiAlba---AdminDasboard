import { Wallet } from "lucide-react";

import type { FeatureManifest } from "../types";

export const manifest: FeatureManifest = {
  id: "payouts",
  label: "Pencairan Dana",
  href: "/payouts",
  icon: Wallet,
  group: "keuangan",
  anyOf: ["payouts.write"],
};
