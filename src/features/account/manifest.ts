import { CircleUser } from "lucide-react";

import type { FeatureManifest } from "../types";

export const manifest: FeatureManifest = {
  id: "account",
  label: "Akun saya",
  href: "/account",
  icon: CircleUser,
  group: "sistem",
  anyOf: "all",
};
