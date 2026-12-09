import { ADMIN_ROLE_LABELS, labelFor } from "./labels";

const NONE = "-";

export function listRoles(roles: readonly string[]): string {
  return roles.length === 0 ? NONE : roles.map((r) => labelFor(ADMIN_ROLE_LABELS, r)).join(", ");
}

// Confirmation text for a sub-role change: what exists now, what will be set, and the exact diff.
export function describeRoleChange(current: readonly string[], next: readonly string[]): string {
  const added = next.filter((r) => !current.includes(r));
  const removed = current.filter((r) => !next.includes(r));
  return `Peran saat ini: ${listRoles(current)}. Peran baru: ${listRoles(next)}. Ditambah: ${listRoles(added)}. Dicabut: ${listRoles(removed)}.`;
}
