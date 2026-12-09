import { Users } from "lucide-react";

import type { FeatureManifest } from "../types";

export const manifest: FeatureManifest = {
  id: "users",
  label: "Pengguna",
  href: "/users",
  icon: Users,
  group: "operasional",
  anyOf: ["users.read"],
};
