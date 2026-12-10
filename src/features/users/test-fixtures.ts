// Shapes copied from the Go structs: user.UserView / MeView (internal/user/dto.go), the admin
// activity handler (internal/admin/admin.go userActivity), booking.View and audit.Log.
export const SELF_ID = "11111111-1111-4111-8111-111111111111";
export const TRAVELLER_ID = "22222222-2222-4222-8222-222222222222";
export const ADMIN_ID = "33333333-3333-4333-8333-333333333333";

export const TRAVELLER = {
  id: TRAVELLER_ID,
  email: "traveller@trevora.test",
  phone_number: null,
  role: "traveller",
  status: "active",
  name: "Tia Traveller",
  profile_photo_url: "",
  country_of_origin_id: null,
  date_of_birth: null,
  preferred_language: "id",
  email_verified: true,
  mfa_enabled: false,
  created_at: "2026-12-01T03:00:00Z",
};

export const OTHER_ADMIN = {
  ...TRAVELLER,
  id: ADMIN_ID,
  email: "support@trevora.test",
  role: "admin",
  admin_roles: ["support"],
  permissions: ["users.read", "support.chat"],
  name: "Sari Support",
  mfa_enabled: true,
};

export const SELF_ADMIN = {
  ...OTHER_ADMIN,
  id: SELF_ID,
  email: "super-admin@trevora.test",
  name: "Super Admin",
  admin_roles: ["super_admin"],
  permissions: ["users.read", "users.write", "admins.manage"],
};

export const MEVIEW_TRAVELLER = {
  ...TRAVELLER,
  profile: { travel_preferences: [], has_passport: false, passport_number_masked: "", passport_expiration_date: null, passport_country_id: null },
};
export const MEVIEW_ADMIN = { ...OTHER_ADMIN, profile: null };
export const MEVIEW_SELF = { ...SELF_ADMIN, profile: null };

export const ACTIVITY_TRAVELLER = {
  user: TRAVELLER,
  last_login_at: "2026-12-08T10:00:00Z",
  recent_bookings: [
    {
      id: "44444444-4444-4444-8444-444444444444",
      status: "paid",
      payment_status: "paid",
      tour_schedule_id: "55555555-5555-4555-8555-555555555555",
      trip_id: null,
      participant_count: 2,
      unit_price: "750000.00",
      total_price: "1500000.00",
      currency: "IDR",
      hold_expires_at: null,
      cancelled_reason: null,
      cancelled_by: null,
      cancelled_at: null,
      confirmed_at: null,
      completed_at: null,
      created_at: "2026-12-05T08:00:00Z",
      can_review: false,
    },
  ],
  recent_activity: [
    {
      id: "66666666-6666-4666-8666-666666666666",
      actor_user_id: TRAVELLER_ID,
      action: "booking.create",
      target_type: "booking",
      target_id: "44444444-4444-4444-8444-444444444444",
      metadata: { total: "1500000" },
      ip: "10.0.0.1",
      request_id: "req-1",
      created_at: "2026-12-05T08:00:01Z",
    },
  ],
};

export function listBody(items: unknown[], total = items.length, page = 1): unknown {
  return { success: true, data: items, meta: { page, per_page: 20, total } };
}
