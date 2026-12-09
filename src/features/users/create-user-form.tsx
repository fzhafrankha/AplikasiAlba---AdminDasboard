"use client";

import { type FormEvent, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { AdminRoleChecklist } from "./admin-role-checklist";
import { type AdminRole, PASSWORD_MIN_LENGTH, PLAIN_ROLES } from "./constants";
import { Feedback } from "./feedback";
import { ROLE_LABELS } from "./labels";
import { createUser } from "./queries";
import { buildCreateSchema, type CreateKind } from "./schemas";
import { useUserAction } from "./use-user-action";

type Created = { name: string; email: string; admin: boolean };

const FORM_FIELD = "flex flex-col gap-1.5";

// Creates a traveller/tour guide (kind "user") or an admin with sub-roles (kind "admin", only offered to
// admins.manage). The password is read from the form on submit, validated (min length) before any
// request, and never kept in React state, logged or shown back.
export function CreateUserForm({ kind, onClose }: { kind: CreateKind; onClose: () => void }): React.JSX.Element {
  const [adminRoles, setAdminRoles] = useState<AdminRole[]>([]);
  const [showPassword, setShowPassword] = useState(false);
  const [validation, setValidation] = useState<string | null>(null);
  const [created, setCreated] = useState<Created | null>(null);
  const action = useUserAction(createUser, "");

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const input = {
      name: String(data.get("name") ?? ""),
      email: String(data.get("email") ?? ""),
      password: String(data.get("password") ?? ""),
      role: kind === "admin" ? "admin" : String(data.get("role") ?? ""),
      admin_roles: kind === "admin" ? adminRoles : [],
    };
    const parsed = buildCreateSchema(kind).safeParse(input);
    if (!parsed.success) {
      setValidation(parsed.error.issues[0]?.message ?? "Isian tidak valid.");
      return;
    }
    setValidation(null);
    setCreated(null);
    const { admin_roles, ...rest } = parsed.data;
    const ok = await action.run(kind === "admin" ? { ...rest, admin_roles } : rest);
    if (ok === true) {
      setCreated({ name: rest.name, email: rest.email, admin: kind === "admin" });
      form.reset();
      setAdminRoles([]);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate aria-label={kind === "admin" ? "Tambah admin" : "Tambah pengguna"} className="flex flex-col gap-4 rounded-xl p-4 ring-1 ring-foreground/10">
      <h2 className="text-base font-medium">{kind === "admin" ? "Admin baru" : "Pengguna baru"}</h2>
      <div className={FORM_FIELD}>
        <Label htmlFor="create-name">Nama</Label>
        <Input id="create-name" name="name" autoComplete="off" />
      </div>
      <div className={FORM_FIELD}>
        <Label htmlFor="create-email">Email</Label>
        <Input id="create-email" name="email" type="email" autoComplete="off" />
      </div>
      <div className={FORM_FIELD}>
        <Label htmlFor="create-password">Password</Label>
        <div className="flex gap-2">
          <Input id="create-password" name="password" type={showPassword ? "text" : "password"} autoComplete="new-password" />
          <Button type="button" variant="outline" aria-pressed={showPassword} onClick={() => setShowPassword((v) => !v)}>
            {showPassword ? "Sembunyikan password" : "Tampilkan password"}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">Minimal {PASSWORD_MIN_LENGTH} karakter.</p>
      </div>
      {kind === "user" ? (
        <div className={FORM_FIELD}>
          <Label htmlFor="create-role">Role akun</Label>
          <select id="create-role" name="role" defaultValue={PLAIN_ROLES[0]} className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm">
            {PLAIN_ROLES.map((role) => (
              <option key={role} value={role}>
                {ROLE_LABELS[role]}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <AdminRoleChecklist legend="Sub-role admin (wajib minimal satu)" value={adminRoles} onChange={setAdminRoles} />
      )}
      {validation !== null ? (
        <p role="alert" className="text-sm text-destructive">
          {validation}
        </p>
      ) : (
        <Feedback error={action.error} notice={null} />
      )}
      {created !== null ? (
        <div className="flex flex-col gap-1">
          <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">
            Akun dibuat: {created.name} ({created.email}).
          </p>
          {created.admin ? (
            <p className="text-xs text-muted-foreground">Admin baru wajib mendaftarkan TOTP saat login pertama.</p>
          ) : null}
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={action.pending}>
          Buat akun
        </Button>
        <Button type="button" variant="outline" onClick={onClose}>
          Tutup
        </Button>
      </div>
    </form>
  );
}
