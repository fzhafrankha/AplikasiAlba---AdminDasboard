"use client";

import { notFound, usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { canOpen, resolveArea } from "@/features/registry";
import { useSession } from "@/lib/permissions";

// Fails closed. A page renders only when its path belongs to a registered area (manifest) the
// admin may open. No permission, or an undecodable path -> `forbidden`. A first segment that is
// no manifest -> notFound(), so a route added under (dashboard) without a manifest can never show
// content. "/" passes through (it redirects to /overview).
export function AreaGate({ children, forbidden }: { children: ReactNode; forbidden: ReactNode }): React.JSX.Element {
  const pathname = usePathname();
  const { permissions } = useSession();
  const match = resolveArea(pathname);
  if (match.kind === "root") return <>{children}</>;
  if (match.kind === "unknown") notFound();
  if (match.kind === "malformed") return <>{forbidden}</>;
  return canOpen(match.feature, (p) => permissions.has(p)) ? <>{children}</> : <>{forbidden}</>;
}
