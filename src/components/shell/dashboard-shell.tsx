"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useEffect } from "react";

import { ErrorState } from "@/components/error-state";
import { useSession, SessionProvider } from "@/lib/permissions";
import { QueryProvider } from "@/lib/query";
import { startSessionRefresh } from "@/lib/refresh";

import { AreaGate } from "./area-gate";
import { Header } from "./header";
import { Sidebar } from "./sidebar";

function Skeleton(): React.JSX.Element {
  return (
    <div role="status" aria-label="Memuat" className="flex flex-1 animate-pulse flex-col gap-4 p-4 md:p-6">
      <div className="h-8 w-48 max-w-full rounded bg-muted" />
      <div className="h-32 w-full rounded bg-muted" />
    </div>
  );
}

function Frame({ children, forbidden }: { children: ReactNode; forbidden: ReactNode }): React.JSX.Element {
  const session = useSession();
  const router = useRouter();
  const unauthenticated = session.status === "unauthenticated";

  useEffect(() => {
    if (unauthenticated) router.replace("/login");
  }, [unauthenticated, router]);

  if (session.status === "error") {
    return (
      <div className="p-4 md:p-6">
        <ErrorState error={session.error ?? new Error("Gagal memuat sesi.")} onRetry={session.reload} />
      </div>
    );
  }
  if (session.status !== "ready") return <Skeleton />;

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header />
        <main className="min-w-0 flex-1 p-4 md:p-6">
          <AreaGate forbidden={forbidden}>{children}</AreaGate>
        </main>
      </div>
    </div>
  );
}

export function DashboardShell({ children, forbidden }: { children: ReactNode; forbidden: ReactNode }): React.JSX.Element {
  useEffect(() => startSessionRefresh(), []);

  return (
    <QueryProvider>
      <SessionProvider>
        <Frame forbidden={forbidden}>{children}</Frame>
      </SessionProvider>
    </QueryProvider>
  );
}
