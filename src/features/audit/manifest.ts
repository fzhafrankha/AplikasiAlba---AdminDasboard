import { ScrollText } from "lucide-react";

import type { FeatureManifest } from "../types";

export const manifest: FeatureManifest = {
  id: "audit",
  label: "Log Audit",
  href: "/audit",
  icon: ScrollText,
  group: "sistem",
  anyOf: ["audit.read"],
};
