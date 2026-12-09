// Tunables and static option lists for the users area (no literals in logic).

// Delay between the last keystroke in the search box and the URL/query update.
export const SEARCH_DEBOUNCE_MS = 400;

// Mirrors binding tags in internal/user/dto.go (AdminCreateUserRequest / AdminUpdateUserRequest).
export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 72;
export const NAME_MAX_LENGTH = 255;
export const EMAIL_MAX_LENGTH = 255;

export const DISPLAY_TIME_ZONE = "Asia/Jakarta";
export const DISPLAY_LOCALE = "id-ID";

// Order is the backend's canonical order (authn.AdminRoles); requests send sub-roles in this order.
export const ADMIN_ROLES = ["super_admin", "finance", "support", "content", "ops"] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

export const ACCOUNT_ROLES = ["traveller", "tour_guide", "admin"] as const;
export type AccountRole = (typeof ACCOUNT_ROLES)[number];
// Roles a plain `users.write` admin may create or assign (admin needs `admins.manage`).
export const PLAIN_ROLES = ["traveller", "tour_guide"] as const;

export const ACCOUNT_STATUSES = ["active", "inactive", "suspended"] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const PAGE_PARAM = "page";
export const FILTER_PARAMS = ["role", "status", "search"] as const;

export const ADMIN_ROLES_REQUIRED_MESSAGE = "Pilih minimal satu sub-role admin.";
