import { FileCheck } from "lucide-react";

import type { FeatureManifest } from "../types";

export const manifest: FeatureManifest = {
  id: "documents",
  label: "Dokumen",
  href: "/documents",
  icon: FileCheck,
  group: "operasional",
  anyOf: ["documents.read"],
};
