"use client";

import Link from "next/link";

import { ErrorState } from "@/components/error-state";
import { useSession } from "@/lib/permissions";

import { ActivityPanel } from "./activity-panel";
import { ADMIN_ROLE_LABELS, formatDateTime, labelFor, ROLE_LABELS, STATUS_LABELS } from "./labels";
import { ManagePanel } from "./manage-panel";
import { useUser } from "./queries";
import type { MeView } from "./schemas";

function Detail({ label, children }: { label: string; children: React.ReactNode }): React.JSX.Element {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="break-words text-sm">{children}</dd>
    </div>
  );
}

function Summary({ user }: { user: MeView }): React.JSX.Element {
  return (
    <dl className="grid gap-3 rounded-xl p-4 ring-1 ring-foreground/10 sm:grid-cols-2">
      <Detail label="Email">
        <span className="break-all">{user.email}</span> {user.email_verified ? "(terverifikasi)" : "(belum terverifikasi)"}
      </Detail>
      <Detail label="Telepon">{user.phone_number ?? "-"}</Detail>
      <Detail label="Role">
        {labelFor(ROLE_LABELS, user.role)}
        {user.admin_roles.length > 0 ? ` (${user.admin_roles.map((r) => labelFor(ADMIN_ROLE_LABELS, r)).join(", ")})` : ""}
      </Detail>
      <Detail label="Status">{labelFor(STATUS_LABELS, user.status)}</Detail>
      <Detail label="MFA">{user.mfa_enabled ? "Aktif" : "Belum aktif"}</Detail>
      <Detail label="Dibuat">{formatDateTime(user.created_at)}</Detail>
    </dl>
  );
}

export function UserDetailPage({ id }: { id: string }): React.JSX.Element {
  const { data, error, refetch } = useUser(id);
  const selfId = useSession().user?.id;
  return (
    <section className="flex min-w-0 flex-col gap-4">
      <Link href="/users" className="text-sm underline-offset-4 hover:underline">
        &larr; Daftar pengguna
      </Link>
      {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
      {data ? (
        <>
          <h1 className="text-xl font-semibold">{data.name}</h1>
          <Summary user={data} />
          <ManagePanel user={data} selfId={selfId} />
          <ActivityPanel userId={id} />
        </>
      ) : error ? null : (
        <p role="status" className="text-sm text-muted-foreground">Memuat pengguna…</p>
      )}
    </section>
  );
}
