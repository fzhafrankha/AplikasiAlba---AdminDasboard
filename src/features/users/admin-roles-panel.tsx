"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";

import { AdminRoleChecklist } from "./admin-role-checklist";
import { ConfirmPanel } from "./confirm-panel";
import { type AdminRole, ADMIN_ROLES_REQUIRED_MESSAGE } from "./constants";
import { Feedback } from "./feedback";
import { REASONS } from "./labels";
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
  const [confirming, setConfirming] = useState(false);
  const action = useUserAction((roles: AdminRole[]) => setAdminRoles(user.id, roles), DONE);

  // The backend refuses to let you drop super_admin from your own account.
  const locked = isSelf && user.admin_roles.includes("super_admin") ? { super_admin: REASONS.removeOwnSuperAdmin } : {};

  function save(): void {
    if (selected.length === 0) return setValidation(ADMIN_ROLES_REQUIRED_MESSAGE);
    setValidation(null);
    setConfirming(true);
  }

  async function confirm(): Promise<void> {
    if ((await action.run(selected)) !== undefined) setConfirming(false);
  }

  return (
    <section aria-label="Sub-role admin" className="flex flex-col gap-3 rounded-xl p-4 ring-1 ring-foreground/10">
      <h3 className="text-sm font-medium">Sub-role admin</h3>
      <AdminRoleChecklist legend="Pilih sub-role" value={selected} onChange={setSelected} locked={locked} />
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
      {confirming ? (
        <ConfirmPanel
          title={`Ubah sub-role ${user.name}?`}
          description={REASONS.sessionsRevoked}
          confirmLabel="Ya, simpan sub-role"
          pending={action.pending}
          onConfirm={() => void confirm()}
          onCancel={() => setConfirming(false)}
        />
      ) : null}
      <Feedback error={action.error} notice={action.notice} />
    </section>
  );
}
