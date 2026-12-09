import { ADMIN_ROLES, type AdminRole } from "./constants";
import { ADMIN_ROLE_LABELS } from "./labels";

// Checkbox group for admin sub-roles. `locked` roles are shown but cannot be toggled, with a reason.
export function AdminRoleChecklist({
  legend,
  value,
  onChange,
  disabled = false,
  locked = {},
}: {
  legend: string;
  value: readonly string[];
  onChange: (next: AdminRole[]) => void;
  disabled?: boolean;
  locked?: Partial<Record<AdminRole, string>>;
}): React.JSX.Element {
  function toggle(role: AdminRole, checked: boolean): void {
    // Keep the backend's canonical order.
    onChange(ADMIN_ROLES.filter((r) => (r === role ? checked : value.includes(r))));
  }
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      {ADMIN_ROLES.map((role) => {
        const reason = locked[role];
        return (
          <div key={role} className="flex flex-col gap-0.5">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={value.includes(role)}
                disabled={disabled || reason !== undefined}
                onChange={(e) => toggle(role, e.target.checked)}
              />
              {ADMIN_ROLE_LABELS[role]}
            </label>
            {reason !== undefined ? <p className="pl-6 text-xs text-muted-foreground">{reason}</p> : null}
          </div>
        );
      })}
    </fieldset>
  );
}
