"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";

import { AdminRoleChecklist } from "./admin-role-checklist";
import { ConfirmPanel } from "./confirm-panel";
import { type AdminRole, ADMIN_ROLES_REQUIRED_MESSAGE } from "./constants";
import { Feedback } from "./feedback";
import { REASONS } from "./labels";
import { describeRoleChange } from "./role-diff";
import { setAdminRoles } from "./queries";
import type { UserView } from "./schemas";
import { useUserAction } from "./use-user-action";

const DONE = "Sub-role diperbarui. Sesi admin ini dicabut; ia harus login ulang.";

function sameRoles(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((role) => b.includes(role));
}

// Replaces an admin's sub-roles. Mount only for admins.manage (wrap in RequirePermission).
export function AdminRolesPanel({ user, isSelf }: { user: UserView; isSelf: boolean }): React.JSX.Element {
  const [selected, setSelected] = useState<AdminRole[]>(user.admin_roles as AdminRole[]);
  const [validation, setValidation] = useState<string | null>(null);
  // Snapshot of the roles shown in the confirmation: the request body is built from exactly this.
  const [confirming, setConfirming] = useState<AdminRole[] | null>(null);
  const action = useUserAction((roles: AdminRole[]) => setAdminRoles(user.id, roles), DONE);

  // Any edit of the selection withdraws a pending confirmation: the admin must confirm what they now see.
  function edit(next: AdminRole[]): void {
    setSelected(next);
    setConfirming(null);
  }

  // The backend refuses to let you drop super_admin from your own account.
  const locked = isSelf && user.admin_roles.includes("super_admin") ? { super_admin: REASONS.removeOwnSuperAdmin } : {};

  function save(): void {
    if (selected.length === 0) return setValidation(ADMIN_ROLES_REQUIRED_MESSAGE);
    setValidation(null);
    setConfirming([...selected]);
  }

  async function confirm(roles: AdminRole[]): Promise<void> {
    if ((await action.run(roles)) !== undefined) setConfirming(null);
  }

  return (
    <section aria-label="Sub-role admin" className="flex flex-col gap-3 rounded-xl p-4 ring-1 ring-foreground/10">
      <h3 className="text-sm font-medium">Sub-role admin</h3>
      <AdminRoleChecklist legend="Pilih sub-role" value={selected} onChange={edit} locked={locked} />
      <div>
        <Button type="button" disabled={action.pending || sameRoles(selected, user.admin_roles)} onClick={save}>
          Simpan sub-role
        </Button>
      </div>
      {validation !== null ? (
        <p role="alert" className="text-sm text-destructive">
          {validation}
        </p>
      ) : null}
      {confirming !== null ? (
        <ConfirmPanel
          title={`Ubah sub-role ${user.name}?`}
          description={`${describeRoleChange(user.admin_roles, confirming)} ${REASONS.sessionsRevoked}`}
          confirmLabel="Ya, simpan sub-role"
          pending={action.pending}
          onConfirm={() => void confirm(confirming)}
          onCancel={() => setConfirming(null)}
        />
      ) : null}
      <Feedback error={action.error} notice={action.notice} />
    </section>
  );
}
