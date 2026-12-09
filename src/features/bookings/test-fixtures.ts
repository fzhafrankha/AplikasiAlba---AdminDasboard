// Fixtures copied from the backend structs: booking.View (internal/booking/service.go) with
// tourguide.ScheduleView and user.Basic. Decimals marshal as strings; dates as ISO strings.
export type Json = Record<string, unknown>;

export function backendBooking(over: Json = {}): Json {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    status: "confirmed",
    payment_status: "paid",
    tour_schedule_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    trip_id: null,
    participant_count: 2,
    unit_price: "1500000",
    total_price: "3000000",
    currency: "IDR",
    hold_expires_at: null,
    cancelled_reason: null,
    cancelled_by: null,
    cancelled_at: null,
    confirmed_at: "2026-12-02T03:00:00Z",
    completed_at: null,
    created_at: "2026-12-01T03:00:00Z",
    schedule: {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      tourguide_id: "gggggggg-gggg-4ggg-8ggg-gggggggggggg",
      destination_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      destination_name: "Tokyo",
      title: "Tokyo Day Tour",
      description: null,
      category: null,
      date: "2026-12-29",
      start_time: "09:00",
      end_time: "17:00",
      timezone: "Asia/Tokyo",
      starts_at: "2026-12-29T00:00:00Z",
      ends_at: "2026-12-29T08:00:00Z",
      duration_minutes: 480,
      capacity: 3,
      booked_count: 2,
      remaining: 1,
      price: "1500000",
      currency: "IDR",
      meeting_point: "Shibuya Station",
      meeting_point_lat: "35.658",
      meeting_point_lng: "139.7016",
      status: "published",
      guide: { id: "gggggggg-gggg-4ggg-8ggg-gggggggggggg", user_id: "u-guide", name: "Kenji Guide", bio: "private bio", rating_avg: "4.5" },
    },
    traveller: { id: "tttttttt-tttt-4ttt-8ttt-tttttttttttt", name: "Budi Santoso", role: "traveller", profile_photo_url: "" },
    can_review: false,
    ...over,
  };
}

export const CONFIRMED = backendBooking();
export const PENDING = backendBooking({
  id: "22222222-2222-4222-8222-222222222222",
  status: "pending",
  payment_status: "pending",
  hold_expires_at: "2026-12-10T03:00:00Z",
  confirmed_at: null,
});
export const CANCELLED = backendBooking({
  id: "33333333-3333-4333-8333-333333333333",
  status: "cancelled",
  payment_status: "n/a",
  cancelled_reason: "traveller minta batal",
  cancelled_by: "admin",
  cancelled_at: "2026-12-03T03:00:00Z",
});
export const USD_BIG = backendBooking({
  id: "44444444-4444-4444-8444-444444444444",
  unit_price: "12345678901234567.89",
  total_price: "12345678901234567.89",
  participant_count: 1,
  currency: "USD",
});

// GET /admin/settings: map of every system_settings key.
export const SETTINGS = {
  commission_rate_default: "10",
  refund_policy: {
    tiers: [
      { min_hours_before: 0, percent: 0 },
      { min_hours_before: 168, percent: 100 },
      { min_hours_before: 72, percent: 50 },
    ],
  },
  supported_currencies: ["IDR", "USD"],
  booking_hold_hours: 24,
};
