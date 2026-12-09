import { CreditCard } from "lucide-react";

import type { FeatureManifest } from "../types";

export const manifest: FeatureManifest = {
  id: "payments",
  label: "Pembayaran",
  href: "/payments",
  icon: CreditCard,
  group: "keuangan",
  anyOf: ["payments.read"],
};
