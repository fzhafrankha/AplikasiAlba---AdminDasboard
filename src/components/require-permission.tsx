"use client";

import type { ReactNode } from "react";

import { type Permission, useCan, useSession } from "@/lib/permissions";

import { ForbiddenNotice } from "./forbidden-notice";
import { PageSkeleton } from "./page-skeleton";

// Stricter gate for part of an area (e.g. settings.write, admins.manage) on top of the shell's
// area gate. Children mount only when the admin holds at least one of `anyOf`, so they fire no
// requests before or while forbidden.
export function RequirePermission({
  anyOf,
  fallback,
  children,
}: {
  anyOf: Permission[];
  fallback?: ReactNode;
  children: ReactNode;
}): React.JSX.Element | null {
  const { status } = useSession();
  const allowed = useCan(...anyOf);
  if (status === "loading") return <PageSkeleton />;
  if (allowed) return <>{children}</>;
  // error / unauthenticated: the shell shows its own state; never mount children here.
  return status === "ready" ? <>{fallback ?? <ForbiddenNotice />}</> : null;
}
