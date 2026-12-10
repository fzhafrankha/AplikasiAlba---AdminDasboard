"use client";

import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { z } from "zod";

import { ApiError, request } from "./api";

// Names from the backend (internal/platform/authn/permissions.go, docs 03-api/08-admin.md).
export const ALL_PERMISSIONS = [
  "users.read", "users.write", "admins.manage",
  "guides.read", "guides.verify", "guides.commission",
  "schedules.read", "schedules.write",
  "catalog.write", "visa.read", "visa.write",
  "bookings.read", "bookings.cancel", "trips.read",
  "bank_accounts.write", "payments.read", "payments.write", "refunds.write", "payouts.write", "revenue.read",
  "documents.read", "documents.review",
  "support.chat", "broadcasts.write", "settings.write", "audit.read",
] as const;

export type Permission = (typeof ALL_PERMISSIONS)[number];

const KNOWN = new Set<string>(ALL_PERMISSIONS);
const SESSION_URL = "/api/auth/session";

// The backend omits admin_roles/permissions when empty, hence the defaults.
const sessionUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  role: z.string(),
  admin_roles: z.array(z.string()).default([]),
  permissions: z.array(z.string()).default([]),
});
const sessionSchema = z.object({ data: z.object({ user: sessionUserSchema }) });

export type SessionUser = z.output<typeof sessionUserSchema>;

export type SessionState = {
  // "error": the session could not be loaded for a reason other than being signed out (retry with reload()).
  status: "loading" | "ready" | "unauthenticated" | "error";
  user: SessionUser | null;
  permissions: ReadonlySet<Permission>;
  adminRoles: readonly string[];
  error: Error | null;
  reload: () => void;
};

type Loaded = Omit<SessionState, "reload">;

const LOADING: Loaded = { status: "loading", user: null, permissions: new Set(), adminRoles: [], error: null };
const UNAUTHENTICATED: Loaded = { ...LOADING, status: "unauthenticated" };

const SessionContext = createContext<SessionState | null>(null);

function toState(user: SessionUser): Loaded {
  const permissions = new Set<Permission>();
  // Unknown names (a newer backend) are ignored, not an error.
  for (const name of user.permissions) if (KNOWN.has(name)) permissions.add(name as Permission);
  return { ...LOADING, status: "ready", user, permissions, adminRoles: user.admin_roles };
}

function toFailure(err: unknown): Loaded {
  // Only a definite "not signed in" answer is unauthenticated; everything else may be transient.
  if (err instanceof ApiError && (err.status === 401 || err.status === 403)) return UNAUTHENTICATED;
  return { ...LOADING, status: "error", error: err instanceof Error ? err : new Error("Gagal memuat sesi.") };
}

// Loads /api/auth/session once (again on reload()). Any failure leaves the session without
// permissions (fail closed); request() already sends a dead session to /login.
export function SessionProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [state, setState] = useState<Loaded>(LOADING);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    request(SESSION_URL)
      .then((res) => res.json() as Promise<unknown>)
      .then((body) => {
        const parsed = sessionSchema.safeParse(body);
        if (cancelled) return;
        setState(parsed.success ? toState(parsed.data.data.user) : toFailure(new Error("Respons sesi tidak valid.")));
      })
      .catch((err: unknown) => {
        if (!cancelled) setState(toFailure(err));
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const reload = useCallback((): void => {
    // A ready session stays on screen while it is re-read, so the page is not unmounted.
    setState((current) => (current.status === "ready" ? current : LOADING));
    setAttempt((n) => n + 1);
  }, []);

  return <SessionContext value={{ ...state, reload }}>{children}</SessionContext>;
}

export function useSession(): SessionState {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside <SessionProvider>");
  return ctx;
}

// True when the admin holds at least one of `perms`. False while loading and with no perms given.
export function useCan(...perms: Permission[]): boolean {
  const { status, permissions } = useSession();
  return status === "ready" && perms.some((p) => permissions.has(p));
}
