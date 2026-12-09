import { Ticket } from "lucide-react";

import type { FeatureManifest } from "../types";

export const manifest: FeatureManifest = {
  id: "bookings",
  label: "Pemesanan",
  href: "/bookings",
  icon: Ticket,
  group: "operasional",
  anyOf: ["bookings.read"],
};
