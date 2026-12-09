import type { Message } from "./schemas";

function byTime(a: Message, b: Message): number {
  const diff = Date.parse(a.created_at) - Date.parse(b.created_at);
  if (diff !== 0 && !Number.isNaN(diff)) return diff;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

// Union of message lists keyed by id (a REST-sent message and its WebSocket echo collapse into one;
// the later list wins), oldest first. History is newest-first, so callers just concatenate.
export function mergeMessages(...lists: readonly (readonly Message[])[]): Message[] {
  const byId = new Map<string, Message>();
  for (const list of lists) for (const m of list) byId.set(m.id, m);
  return [...byId.values()].sort(byTime);
}

// A room is waiting for an answer when its last message came from the room owner (the counterpart),
// the same rule as the backend's `unanswered` filter (last sender is not an admin).
export function isUnanswered(room: { counterpart: { id: string } | null; last_message: { sender_id: string } | null }): boolean {
  return room.last_message !== null && room.counterpart !== null && room.last_message.sender_id === room.counterpart.id;
}

export function isHttpUrl(url: string): boolean {
  try {
    const { protocol } = new URL(url);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}
