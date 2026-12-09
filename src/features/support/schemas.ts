import { z } from "zod";

// Shapes copied from internal/chat/service.go (RoomView, MessageView) and internal/user/dto.go (Basic).
// Go omitempty fields are optional; nil pointers/maps marshal as null. `type` stays a plain string
// so an unknown message type never fails a whole list.

export const basicUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: z.string(),
  profile_photo_url: z.string().nullish(),
});

export const messageSchema = z.object({
  id: z.string(),
  chat_room_id: z.string(),
  sender_id: z.string(),
  type: z.string(),
  content: z.string().nullable(),
  file_url: z.string().optional(),
  metadata: z.record(z.string(), z.unknown()).nullish(),
  read_at: z.string().nullable(),
  created_at: z.string(),
});

export const roomSchema = z.object({
  id: z.string(),
  type: z.string(),
  booking_id: z.string().nullable(),
  subject: z.string().nullable(),
  counterpart: basicUserSchema.nullable(),
  participants: z.array(basicUserSchema).default([]),
  assigned_admin_id: z.string().nullish(),
  last_message_at: z.string().nullable(),
  last_message: messageSchema.nullable(),
  unread_count: z.number(),
  created_at: z.string(),
});

export const ticketSchema = z.object({ ticket: z.string().min(1), expires_in: z.number() });

// WebSocket envelope: {"event": "...", "payload": {...}}
export const socketEventSchema = z.object({ event: z.string(), payload: z.unknown() });

export const assignedSchema = z.object({ assigned: z.boolean() });

export type Message = z.output<typeof messageSchema>;
export type Room = z.output<typeof roomSchema>;
export type SocketEvent = z.output<typeof socketEventSchema>;
