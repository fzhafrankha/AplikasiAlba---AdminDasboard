import { z } from "zod";

// Backend booking statuses (internal/booking/model.go).
export const BOOKING_STATUSES = [
  "pending",
  "awaiting_verification",
  "paid",
  "confirmed",
  "completed",
  "cancelled",
  "refunded",
  "failed",
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

// Only what the admin screens show. z.object strips every other key (guide bio, rating, photo
// urls, ...), so nothing private from the schedule/traveller views reaches the cache or the DOM.
const scheduleSchema = z.object({
  id: z.string(),
  title: z.string(),
  destination_name: z.string().nullish(),
  date: z.string(),
  start_time: z.string(),
  end_time: z.string(),
  starts_at: z.string(),
  status: z.string(),
  guide: z.object({ id: z.string(), name: z.string() }).nullish(),
});

const travellerSchema = z.object({ id: z.string(), name: z.string() });

// booking.View as admins receive it (GET /admin/bookings rows and GET /bookings/{id}).
// Money is a decimal string, never a number.
export const bookingSchema = z.object({
  id: z.string(),
  status: z.string(),
  payment_status: z.string(),
  tour_schedule_id: z.string(),
  trip_id: z.string().nullish(),
  participant_count: z.number(),
  unit_price: z.string(),
  total_price: z.string(),
  currency: z.string(),
  hold_expires_at: z.string().nullish(),
  cancelled_reason: z.string().nullish(),
  cancelled_by: z.string().nullish(),
  cancelled_at: z.string().nullish(),
  confirmed_at: z.string().nullish(),
  completed_at: z.string().nullish(),
  created_at: z.string(),
  schedule: scheduleSchema.nullish(),
  traveller: travellerSchema.nullish(),
});
export type Booking = z.output<typeof bookingSchema>;

// GET /admin/settings is a map of every system_settings key; only the refund policy is read.
const tierSchema = z.object({ min_hours_before: z.number(), percent: z.number() });
export type RefundTier = z.output<typeof tierSchema>;
export const settingsSchema = z.object({ refund_policy: z.object({ tiers: z.array(tierSchema) }) });
