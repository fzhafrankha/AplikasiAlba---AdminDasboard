import { Landmark } from "lucide-react";

import type { FeatureManifest } from "../types";

export const manifest: FeatureManifest = {
  id: "bank-accounts",
  label: "Rekening Bank",
  href: "/bank-accounts",
  icon: Landmark,
  group: "keuangan",
  anyOf: ["bank_accounts.write"],
};
