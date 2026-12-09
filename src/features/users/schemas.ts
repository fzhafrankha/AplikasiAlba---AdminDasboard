import { z } from "zod";

import {
  ADMIN_ROLES, ADMIN_ROLES_REQUIRED_MESSAGE, EMAIL_MAX_LENGTH, NAME_MAX_LENGTH, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, PLAIN_ROLES,
} from "./constants";

// internal/user/dto.go UserView. admin_roles / permissions are omitempty (absent for non-admins).
export const userViewSchema = z.object({
  id: z.string(),
  email: z.string(),
  phone_number: z.string().nullable(),
  role: z.string(),
  admin_roles: z.array(z.string()).default([]),
  permissions: z.array(z.string()).default([]),
  status: z.string(),
  name: z.string(),
  profile_photo_url: z.string(),
  country_of_origin_id: z.string().nullable(),
  date_of_birth: z.string().nullable(),
  preferred_language: z.string(),
  email_verified: z.boolean(),
  mfa_enabled: z.boolean(),
  created_at: z.string(),
});
export type UserView = z.output<typeof userViewSchema>;

// GET /admin/users/{id} is /me for that user (MeView: UserView + role-specific `profile`, not displayed).
export const meViewSchema = userViewSchema.extend({ profile: z.unknown().optional() });
export type MeView = z.output<typeof meViewSchema>;

// booking.View (only what the panel shows; amounts are decimal strings).
const bookingSchema = z.object({
  id: z.string(),
  status: z.string(),
  participant_count: z.number(),
  total_price: z.string(),
  currency: z.string(),
  created_at: z.string(),
  schedule: z.object({ title: z.string() }).nullish(),
});
export type ActivityBooking = z.output<typeof bookingSchema>;

// audit.Log (metadata is raw JSON and is not displayed).
const auditSchema = z.object({
  id: z.string(),
  action: z.string(),
  target_type: z.string().nullable(),
  target_id: z.string().nullable(),
  ip: z.string().nullable(),
  created_at: z.string(),
});
export type ActivityLog = z.output<typeof auditSchema>;

export const activitySchema = z.object({
  user: userViewSchema,
  last_login_at: z.string().nullable(),
  recent_bookings: z.array(bookingSchema).nullish().transform((v) => v ?? []),
  recent_activity: z.array(auditSchema).nullish().transform((v) => v ?? []),
});
export type UserActivity = z.output<typeof activitySchema>;

export type CreateKind = "user" | "admin";

// Client-side validation of the create form, run before any request.
export function buildCreateSchema(kind: CreateKind) {
  const base = {
    name: z.string().trim().min(1, "Nama wajib diisi.").max(NAME_MAX_LENGTH, `Nama maksimal ${NAME_MAX_LENGTH} karakter.`),
    email: z.string().trim().max(EMAIL_MAX_LENGTH, "Email terlalu panjang.").pipe(z.email("Email tidak valid.")),
    password: z
      .string()
      .min(PASSWORD_MIN_LENGTH, `Password minimal ${PASSWORD_MIN_LENGTH} karakter.`)
      .max(PASSWORD_MAX_LENGTH, `Password maksimal ${PASSWORD_MAX_LENGTH} karakter.`),
  };
  if (kind === "admin") {
    return z.object({
      ...base,
      role: z.literal("admin"),
      admin_roles: z.array(z.enum(ADMIN_ROLES)).min(1, ADMIN_ROLES_REQUIRED_MESSAGE),
    });
  }
  return z.object({ ...base, role: z.enum(PLAIN_ROLES), admin_roles: z.array(z.enum(ADMIN_ROLES)).max(0) });
}
export type CreateInput = z.input<ReturnType<typeof buildCreateSchema>>;
