"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { canOpen, featureForPath } from "@/features/registry";
import { useSession } from "@/lib/permissions";

// Renders `forbidden` instead of the page when the admin lacks the permission of the area the
// path belongs to (first segment, so sub-routes are covered). Unknown paths pass through to Next's not-found.
export function AreaGate({ children, forbidden }: { children: ReactNode; forbidden: ReactNode }): React.JSX.Element {
  const pathname = usePathname();
  const { permissions } = useSession();
  const feature = featureForPath(pathname);
  if (feature && !canOpen(feature, (p) => permissions.has(p))) return <>{forbidden}</>;
  return <>{children}</>;
}
