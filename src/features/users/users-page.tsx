"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useState } from "react";

import { DataTable, type Column } from "@/components/data-table";
import { ErrorState } from "@/components/error-state";
import { Button } from "@/components/ui/button";
import { useCan, useSession } from "@/lib/permissions";

import { CreateUserForm } from "./create-user-form";
import { formatDateTime, labelFor, ROLE_LABELS, STATUS_LABELS, ADMIN_ROLE_LABELS } from "./labels";
import { useUsers } from "./queries";
import type { CreateKind, UserView } from "./schemas";
import { UserFiltersBar, type FilterChange } from "./user-filters";
import { buildQuery, parseFilters } from "./url-filters";

export function UsersPage(): React.JSX.Element {
  const params = useSearchParams();
  const pathname = usePathname();
  const { replace } = useRouter();
  const session = useSession();
  const canWrite = useCan("users.write");
  const canManageAdmins = useCan("admins.manage");
  const [creating, setCreating] = useState<CreateKind | null>(null);

  const filters = parseFilters(params);
  const { data, error, refetch, isFetching } = useUsers(filters);
  const selfId = session.user?.id;

  const update = useCallback(
    (changes: FilterChange) => {
      const query = buildQuery(params, changes);
      replace(query === "" ? pathname : `${pathname}?${query}`);
    },
    [params, pathname, replace],
  );

  const columns: Column<UserView>[] = [
    {
      key: "name",
      header: "Nama",
      cell: (u) => (
        <span className="flex flex-wrap items-center gap-1.5">
          <Link href={`/users/${encodeURIComponent(u.id)}`} className="font-medium underline-offset-4 hover:underline">
            {u.name}
          </Link>
          {u.id === selfId ? <span className="text-xs text-muted-foreground">(Anda)</span> : null}
        </span>
      ),
    },
    { key: "email", header: "Email", cell: (u) => <span className="break-all">{u.email}</span> },
    {
      key: "role",
      header: "Role",
      cell: (u) => (
        <span className="flex flex-wrap items-center gap-1">
          <span>{labelFor(ROLE_LABELS, u.role)}</span>
          {u.admin_roles.map((r) => (
            <span key={r} className="rounded bg-muted px-1.5 py-0.5 text-xs">
              {labelFor(ADMIN_ROLE_LABELS, r)}
            </span>
          ))}
        </span>
      ),
    },
    { key: "status", header: "Status", cell: (u) => labelFor(STATUS_LABELS, u.status) },
    { key: "mfa", header: "MFA", cell: (u) => (u.mfa_enabled ? "Aktif" : "Belum") },
    { key: "created", header: "Dibuat", cell: (u) => formatDateTime(u.created_at) },
  ];

  return (
    <section className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Pengguna</h1>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" disabled={isFetching} onClick={() => void refetch()}>
            Muat ulang
          </Button>
          {canWrite ? (
            <Button type="button" onClick={() => setCreating("user")}>
              Tambah pengguna
            </Button>
          ) : null}
          {canManageAdmins ? (
            <Button type="button" onClick={() => setCreating("admin")}>
              Tambah admin
            </Button>
          ) : null}
        </div>
      </div>

      {creating !== null ? <CreateUserForm key={creating} kind={creating} onClose={() => setCreating(null)} /> : null}

      <UserFiltersBar filters={filters} onChange={update} />

      {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
      {data ? (
        <DataTable
          caption="Daftar pengguna"
          emptyMessage="Tidak ada pengguna yang cocok."
          columns={columns}
          rows={data.items}
          meta={data.meta}
          rowKey={(u) => u.id}
          onPage={(page) => update({ page })}
        />
      ) : error ? null : (
        <p role="status" className="text-sm text-muted-foreground">
          Memuat pengguna…
        </p>
      )}
    </section>
  );
}
