import { CalendarDays } from "lucide-react";

import type { FeatureManifest } from "../types";

export const manifest: FeatureManifest = {
  id: "schedules",
  label: "Jadwal Tour",
  href: "/schedules",
  icon: CalendarDays,
  group: "operasional",
  anyOf: ["schedules.read"],
};
