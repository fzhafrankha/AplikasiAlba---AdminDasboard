import { z } from "zod";

// tourguide.ScheduleView. date/start_time/end_time are destination-local strings, timezone an IANA
// name, price a decimal string. `guide` (ProfileView) is present on admin reads; only id and name used.
export const scheduleSchema = z.object({
  id: z.string(),
  tourguide_id: z.string(),
  destination_id: z.string(),
  destination_name: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  category: z.string().nullable(),
  date: z.string(),
  start_time: z.string(),
  end_time: z.string(),
  timezone: z.string(),
  capacity: z.number(),
  booked_count: z.number(),
  remaining: z.number(),
  price: z.string(),
  currency: z.string(),
  meeting_point: z.string().nullable(),
  status: z.string(),
  cancelled_reason: z.string().nullish(),
  guide: z.object({ id: z.string(), name: z.string() }).nullish(),
});
export type Schedule = z.infer<typeof scheduleSchema>;

// booking.Registered: display name, headcount and status only (the backend never sends contacts).
export const registeredSchema = z.object({
  total_people: z.number(),
  bookings: z
    .array(
      z.object({
        booking_id: z.string(),
        traveller_display_name: z.string(),
        participant_count: z.number(),
        status: z.string(),
      }),
    )
    .nullish()
    .transform((v) => v ?? []),
});
export type Registered = z.infer<typeof registeredSchema>;

export const deletedSchema = z.object({ deleted: z.boolean() });
