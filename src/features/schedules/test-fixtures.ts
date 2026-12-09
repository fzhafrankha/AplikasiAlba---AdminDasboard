// Shapes copied from tourguide.ScheduleView (GET /admin/tour-schedules rows and GET /tour-schedules/{id})
// and booking.Registered (GET /tour-schedules/{id}/registered-travellers). Decimals are strings.
export const SCHED_DRAFT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
export const SCHED_PUB_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
export const SCHED_USD_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
export const SCHED_CANCELLED_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

export function schedule(over: Record<string, unknown>): Record<string, unknown> {
  return {
    id: SCHED_PUB_ID,
    tourguide_id: "11111111-1111-4111-8111-111111111111",
    destination_id: "99999999-9999-4999-8999-999999999999",
    destination_name: "Tokyo",
    title: "Tokyo City Tour",
    description: "Seharian keliling Tokyo",
    category: "city",
    date: "2026-12-20",
    start_time: "09:00",
    end_time: "17:00",
    timezone: "Asia/Tokyo",
    starts_at: "2026-12-20T00:00:00Z",
    ends_at: "2026-12-20T08:00:00Z",
    duration_minutes: 480,
    capacity: 3,
    booked_count: 1,
    remaining: 2,
    price: "1500000",
    currency: "IDR",
    meeting_point: "Shibuya Station",
    meeting_point_lat: "35.658",
    meeting_point_lng: "139.7016",
    meeting_point_maps_url: "https://www.google.com/maps/dir/?api=1&destination=35.658,139.7016",
    status: "published",
    guide: {
      id: "11111111-1111-4111-8111-111111111111",
      user_id: "aaaaaaaa-1111-4aaa-8aaa-aaaaaaaaaaaa",
      name: "Alex Tanaka",
      photo_url: "",
      bio: null,
      experience_years: 5,
      languages: ["en"],
      certifications: [],
      base_price_per_day: null,
      currency: "IDR",
      rating_avg: "0",
      rating_count: 0,
      verification_status: "verified",
    },
    ...over,
  };
}

export const SCHED_PUB = schedule({});
export const SCHED_DRAFT = schedule({ id: SCHED_DRAFT_ID, title: "Kyoto Temples", status: "draft", booked_count: 0, remaining: 3, destination_name: "Kyoto", start_time: "08:30" });
export const SCHED_USD = schedule({ id: SCHED_USD_ID, title: "NYC Walk", currency: "USD", price: "250.50", timezone: "America/New_York", date: "2026-12-21", destination_name: "New York" });
export const SCHED_CANCELLED = schedule({ id: SCHED_CANCELLED_ID, title: "Osaka Food", status: "cancelled", cancelled_reason: "Cuaca buruk" });

export const REGISTERED = {
  total_people: 2,
  bookings: [
    { booking_id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", traveller_display_name: "Tia T.", participant_count: 2, status: "confirmed" },
    { booking_id: "ffffffff-ffff-4fff-8fff-ffffffffffff", traveller_display_name: "Budi S.", participant_count: 1, status: "awaiting_verification" },
  ],
};
