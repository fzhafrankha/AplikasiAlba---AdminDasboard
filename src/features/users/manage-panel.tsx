"use client";

import { RequirePermission } from "@/components/require-permission";
import { useCan } from "@/lib/permissions";

import { AdminRolesPanel } from "./admin-roles-panel";
import { REASONS } from "./labels";
import { NameForm } from "./name-form";
import { RolePanel } from "./role-panel";
import type { UserView } from "./schemas";
import { StatusActions } from "./status-actions";

function Note({ children }: { children: string }): React.JSX.Element {
  return <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">{children}</p>;
}

// Everything the current admin may do to this account. The backend stays authoritative; this only
// hides what would be refused:
// - users.write edits name/status/role of non-admin accounts;
// - anything touching ANOTHER admin account (and granting/removing admin) needs admins.manage;
// - your own account: name only (no disable, no role change, no dropping your own super_admin).
export function ManagePanel({ user, selfId }: { user: UserView; selfId: string | undefined }): React.JSX.Element {
  const canWrite = useCan("users.write");
  const canManageAdmins = useCan("admins.manage");
  const isSelf = user.id === selfId;
  const isAdminAccount = user.role === "admin";

  if (!canWrite && !canManageAdmins) return <Note>{REASONS.readOnly}</Note>;
  const mayEdit = isAdminAccount && !isSelf ? canManageAdmins : canWrite;
  if (!mayEdit) return <Note>{REASONS.adminAccount}</Note>;

  return (
    <div className="flex flex-col gap-4">
      <NameForm user={user} />
      <StatusActions user={user} isSelf={isSelf} />
      <RolePanel user={user} isSelf={isSelf} />
      {isAdminAccount ? (
        <RequirePermission anyOf={["admins.manage"]} fallback={<></>}>
          <AdminRolesPanel user={user} isSelf={isSelf} />
        </RequirePermission>
      ) : null}
    </div>
  );
}
