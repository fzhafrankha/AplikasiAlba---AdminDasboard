// Fixtures copied from the Go structs (internal/chat/service.go RoomView/MessageView, user.Basic).
import { HISTORY_LIMIT } from "./constants";

export const SELF_ID = "00000000-0000-4000-8000-0000000000a1";
export const OTHER_ADMIN_ID = "00000000-0000-4000-8000-0000000000a2";
export const TRAVELLER_ID = "00000000-0000-4000-8000-0000000000b1";
export const GUIDE_ID = "00000000-0000-4000-8000-0000000000b2";
export const ROOM_A = "00000000-0000-4000-8000-0000000000c1"; // traveller, unanswered, unassigned
export const ROOM_B = "00000000-0000-4000-8000-0000000000c2"; // guide, answered by me
export const ROOM_C = "00000000-0000-4000-8000-0000000000c3"; // traveller, assigned to another admin

export type Json = Record<string, unknown>;

export function message(over: Json & { id: string }): Json {
  return {
    chat_room_id: ROOM_A,
    sender_id: TRAVELLER_ID,
    type: "text",
    content: "Halo, booking saya bermasalah",
    metadata: null,
    read_at: null,
    created_at: "2026-12-09T08:00:00Z",
    ...over,
  };
}

export function room(over: Json & { id: string }): Json {
  const owner = { id: TRAVELLER_ID, name: "Siti Aminah", role: "traveller", profile_photo_url: "" };
  return {
    type: "traveller_admin",
    booking_id: null,
    subject: "Payment Problem",
    counterpart: owner,
    participants: [owner],
    last_message_at: "2026-12-09T08:00:00Z",
    last_message: message({ id: "m-last" }),
    unread_count: 1,
    created_at: "2026-12-09T07:00:00Z",
    ...over, // assigned_admin_id is omitted by the backend while nil (omitempty)
  };
}

export const ROOM_UNANSWERED = room({ id: ROOM_A });
export const ROOM_ANSWERED = room({
  id: ROOM_B,
  type: "guide_admin",
  subject: null,
  counterpart: { id: GUIDE_ID, name: "Alex Tanaka", role: "tour_guide", profile_photo_url: "" },
  participants: [{ id: GUIDE_ID, name: "Alex Tanaka", role: "tour_guide", profile_photo_url: "" }],
  assigned_admin_id: SELF_ID,
  last_message: message({ id: "m-reply", chat_room_id: ROOM_B, sender_id: SELF_ID, content: "Sudah kami cek ya" }),
});
export const ROOM_OTHER = room({
  id: ROOM_C,
  assigned_admin_id: OTHER_ADMIN_ID,
  last_message: message({ id: "m-c", chat_room_id: ROOM_C, content: "Kapan refund saya?" }),
});

export function inboxBody(rooms: unknown[], total = rooms.length): unknown {
  return { success: true, data: rooms, meta: { page: 1, per_page: 20, total } };
}

// History is newest first. `count` messages numbered n..n-count+1, one minute apart.
export function historyPage(count: number, newest: number, roomId = ROOM_A): Json[] {
  return Array.from({ length: count }, (_, i) => {
    const n = newest - i;
    return message({
      id: `m-${String(n).padStart(3, "0")}`,
      chat_room_id: roomId,
      content: `pesan ${n}`,
      created_at: new Date(Date.UTC(2026, 11, 9, 8, n)).toISOString(),
    });
  });
}

export const FULL_PAGE = HISTORY_LIMIT;
