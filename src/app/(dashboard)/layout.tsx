import type { ReactNode } from "react";

import { DashboardShell } from "@/components/shell/dashboard-shell";

import Forbidden from "./forbidden";

// Every area route renders inside the shell; the shell gates them by permission, so area pages
// never check access themselves.
export default function DashboardLayout({ children }: { children: ReactNode }): React.JSX.Element {
  return <DashboardShell forbidden={<Forbidden />}>{children}</DashboardShell>;
}
