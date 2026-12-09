"use client";

import { type FormEvent, useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useCan } from "@/lib/permissions";

import { AdminRoleChecklist } from "./admin-role-checklist";
import { ConfirmPanel } from "./confirm-panel";
import { ACCOUNT_ROLES, type AdminRole, ADMIN_ROLES_REQUIRED_MESSAGE, PLAIN_ROLES } from "./constants";
import { Feedback } from "./feedback";
import { labelFor, REASONS, ROLE_LABELS } from "./labels";
import { listRoles } from "./role-diff";
import { changeUserRole } from "./queries";
import type { UserView } from "./schemas";
import { useUserAction } from "./use-user-action";

const SELECT_CLASS = "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm disabled:opacity-50";
const DONE = "Role diubah. Sesi pengguna dicabut; ia harus login ulang.";

// Changes the base role (traveller / tour guide / admin). Granting or removing admin needs admins.manage;
// the backend forbids changing your own role. Confirmation first: the user's sessions are revoked.
export function RolePanel({ user, isSelf }: { user: UserView; isSelf: boolean }): React.JSX.Element {
  const canManageAdmins = useCan("admins.manage");
  const [role, setRole] = useState(user.role);
  const [adminRoles, setAdminRoles] = useState<AdminRole[]>([]);
  const [validation, setValidation] = useState<string | null>(null);
  // Snapshot shown in the confirmation: the request is built from exactly this, never from live form state.
  const [confirming, setConfirming] = useState<{ role: string; adminRoles: AdminRole[] } | null>(null);
  const reasonId = useId();
  const action = useUserAction(
    (next: string, roles: AdminRole[]) =>
      changeUserRole(user.id, next === "admin" ? { role: next, admin_roles: roles } : { role: next }),
    DONE,
  );

  const options = canManageAdmins || isSelf ? ACCOUNT_ROLES : PLAIN_ROLES;
  const grantsAdmin = role === "admin" && user.role !== "admin";

  // Any edit withdraws a pending confirmation: the admin must confirm what they now see.
  function editRole(next: string): void {
    setRole(next);
    setConfirming(null);
  }

  function editAdminRoles(next: AdminRole[]): void {
    setAdminRoles(next);
    setConfirming(null);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (grantsAdmin && adminRoles.length === 0) return setValidation(ADMIN_ROLES_REQUIRED_MESSAGE);
    setValidation(null);
    setConfirming({ role, adminRoles: [...adminRoles] });
  }

  async function confirm(snapshot: { role: string; adminRoles: AdminRole[] }): Promise<void> {
    if ((await action.run(snapshot.role, snapshot.adminRoles)) !== undefined) setConfirming(null);
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3 rounded-xl p-4 ring-1 ring-foreground/10">
      <h3 className="text-sm font-medium">Role akun: {labelFor(ROLE_LABELS, user.role)}</h3>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="user-role">Role baru</Label>
        <select
          id="user-role"
          className={SELECT_CLASS}
          value={role}
          disabled={isSelf}
          aria-describedby={isSelf ? reasonId : undefined}
          onChange={(e) => editRole(e.target.value)}
        >
          {options.map((value) => (
            <option key={value} value={value}>
              {ROLE_LABELS[value]}
            </option>
          ))}
        </select>
      </div>
      {grantsAdmin ? (
        <AdminRoleChecklist legend="Sub-role untuk role admin" value={adminRoles} onChange={editAdminRoles} />
      ) : null}
      <div>
        <Button
          type="submit"
          disabled={isSelf || action.pending || role === user.role}
          aria-describedby={isSelf ? reasonId : undefined}
          title={isSelf ? REASONS.changeOwnRole : undefined}
        >
          Ubah role
        </Button>
      </div>
      {isSelf ? (
        <p id={reasonId} className="text-xs text-muted-foreground">
          {REASONS.changeOwnRole}
        </p>
      ) : null}
      {!canManageAdmins && !isSelf ? <p className="text-xs text-muted-foreground">{REASONS.roleAdminNeedsManage}</p> : null}
      {validation !== null ? (
        <p role="alert" className="text-sm text-destructive">
          {validation}
        </p>
      ) : null}
      {confirming !== null ? (
        <ConfirmPanel
          title={`Ubah role ${user.name}?`}
          description={`Role saat ini: ${labelFor(ROLE_LABELS, user.role)}. Role baru: ${labelFor(ROLE_LABELS, confirming.role)}.${
            confirming.role === "admin" ? ` Sub-role: ${listRoles(confirming.adminRoles)}.` : ""
          } ${REASONS.sessionsRevoked}`}
          confirmLabel="Ya, ubah role"
          pending={action.pending}
          onConfirm={() => void confirm(confirming)}
          onCancel={() => setConfirming(null)}
        />
      ) : null}
      <Feedback error={action.error} notice={action.notice} />
    </form>
  );
}
