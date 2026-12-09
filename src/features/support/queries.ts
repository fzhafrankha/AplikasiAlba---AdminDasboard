import { useInfiniteQuery, useQuery, type UseInfiniteQueryResult, type UseQueryResult, type InfiniteData } from "@tanstack/react-query";
import { z } from "zod";

import { publicConfig } from "@/config/public";
import { apiGet, apiList, apiSend, type ListResult } from "@/lib/api-client";

import { CHAT_GC_TIME_MS, HISTORY_LIMIT } from "./constants";
import { assignedSchema, messageSchema, roomSchema, type Message, type Room } from "./schemas";

export const SUPPORT_KEY = ["admin", "support"] as const;
export const INBOX_KEY = [...SUPPORT_KEY, "inbox"] as const;
export const messagesKey = (roomId: string): readonly string[] => [...SUPPORT_KEY, "messages", roomId];

// Chat contents are private: nothing lingers in the cache once unobserved, and nothing is persisted.
const PRIVATE_QUERY = { gcTime: CHAT_GC_TIME_MS, staleTime: 0 } as const;

// While the socket is open events keep us fresh; otherwise poll (never faster than pollIntervalMs).
function pollWhenDown(socketOpen: boolean): number | false {
  return socketOpen ? false : publicConfig.pollIntervalMs;
}

export function useInbox(
  filters: { unanswered: boolean; page: number },
  socketOpen: boolean,
): UseQueryResult<ListResult<Room>> {
  return useQuery({
    queryKey: [...INBOX_KEY, filters],
    queryFn: () =>
      apiList("admin/support-inbox", roomSchema, {
        unanswered: filters.unanswered ? "true" : undefined,
        page: filters.page,
      }),
    ...PRIVATE_QUERY,
    refetchInterval: pollWhenDown(socketOpen),
    refetchIntervalInBackground: false,
  });
}

type HistoryPage = Message[];

// Cursor pagination, newest first: the last element of a page is its oldest message and the next cursor.
// (The backend silently ignores an unknown cursor and returns the newest page again; merging by id absorbs that.)
export function useMessages(
  roomId: string,
  socketOpen: boolean,
): UseInfiniteQueryResult<InfiniteData<HistoryPage, string | undefined>> {
  return useInfiniteQuery({
    queryKey: messagesKey(roomId),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => {
      const cursor = pageParam === undefined ? "" : `&before=${encodeURIComponent(pageParam)}`;
      return apiGet(
        `admin/chat-rooms/${encodeURIComponent(roomId)}/messages?limit=${HISTORY_LIMIT}${cursor}`,
        z.array(messageSchema),
      );
    },
    getNextPageParam: (last) => (last.length < HISTORY_LIMIT ? undefined : last.at(-1)?.id),
    ...PRIVATE_QUERY,
    refetchInterval: pollWhenDown(socketOpen),
    refetchIntervalInBackground: false,
  });
}

export type OutgoingMessage = { type: "text" | "image" | "document"; content: string };

// Replying also auto-assigns an unassigned room to the first admin who answers.
export function sendMessage(roomId: string, body: OutgoingMessage): Promise<Message> {
  return apiSend("POST", `chat-rooms/${encodeURIComponent(roomId)}/messages`, body, messageSchema);
}

export async function assignRoom(roomId: string): Promise<void> {
  await apiSend("POST", `admin/chat-rooms/${encodeURIComponent(roomId)}/assign`, undefined, assignedSchema);
}
