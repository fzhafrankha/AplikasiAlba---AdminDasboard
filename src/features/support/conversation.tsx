"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";

import { ErrorState } from "@/components/error-state";
import { Button } from "@/components/ui/button";
import { useCan, useSession } from "@/lib/permissions";

import { AssignControls } from "./assign-controls";
import { Composer } from "./composer";
import { ROLE_LABELS } from "./format";
import { mergeMessages } from "./messages";
import { MessageItem } from "./message-item";
import { INBOX_KEY, useMessages } from "./queries";
import { messageSchema, type Message, type Room } from "./schemas";
import type { ChatSocket } from "./use-chat-socket";

// Mount with key={roomId}: live messages belong to one room only.
export function Conversation({ roomId, room: inboxRoom, socket }: { roomId: string; room: Room | undefined; socket: ChatSocket }): React.JSX.Element {
  const client = useQueryClient();
  const canReply = useCan("support.chat");
  const selfId = useSession().user?.id;
  const { data, error, refetch, isFetching, hasNextPage, fetchNextPage, isFetchingNextPage } = useMessages(roomId, socket.status === "open");
  const [live, setLive] = useState<Message[]>([]);
  // The inbox can drop the room under us (e.g. my reply removes it from the "unanswered" filter): keep
  // the last known copy, and remember that I claimed it, so labels and "Ambil alih" stay correct.
  const [known, setKnown] = useState(inboxRoom);
  const [claimed, setClaimed] = useState(false);
  if (inboxRoom && inboxRoom !== known) {
    setKnown(inboxRoom);
    setClaimed(false);
  }
  const base = inboxRoom ?? known;
  const room = base && claimed ? { ...base, assigned_admin_id: selfId } : base;
  const log = useRef<HTMLDivElement>(null);

  const { onMessage } = socket;
  useEffect(
    () =>
      onMessage((ev) => {
        if (ev.event !== "message:new") return;
        const parsed = messageSchema.safeParse(ev.payload);
        if (parsed.success && parsed.data.chat_room_id === roomId) setLive((prev) => mergeMessages(prev, [parsed.data]));
      }),
    [onMessage, roomId],
  );

  // History pages are newest-first; merging by id also removes a message seen via REST, WS and refetch.
  const messages = useMemo(() => mergeMessages(data?.pages.flat() ?? [], live), [data, live]);

  const newestId = messages.at(-1)?.id;
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [newestId]);

  const onSent = (m: Message): void => {
    setLive((prev) => mergeMessages(prev, [m]));
    if (!base?.assigned_admin_id) setClaimed(true); // the backend assigns the room to the first admin who replies
    void client.invalidateQueries({ queryKey: INBOX_KEY }); // the first reply also assigns the room
  };

  const senderLabel = (m: Message): string => {
    if (m.sender_id === selfId) return "Anda";
    if (room?.counterpart && m.sender_id === room.counterpart.id) return room.counterpart.name;
    return room ? "Admin" : "Pengirim lain";
  };

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold [overflow-wrap:anywhere]">{room?.counterpart?.name ?? "Percakapan"}</h2>
          <Button type="button" variant="outline" size="sm" disabled={isFetching} onClick={() => void refetch()}>
            Muat ulang percakapan
          </Button>
        </div>
        {room ? (
          <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
            {ROLE_LABELS[room.counterpart?.role ?? ""] ?? ""}
            {room.subject ? ` · ${room.subject}` : ""}
          </p>
        ) : null}
        <AssignControls roomId={roomId} room={room} onAssigned={() => setClaimed(true)} />
      </div>
      {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
      {hasNextPage ? (
        <Button type="button" variant="outline" size="sm" disabled={isFetchingNextPage} onClick={() => void fetchNextPage()}>
          Muat pesan sebelumnya
        </Button>
      ) : null}
      <div ref={log} role="log" aria-label="Percakapan" className="max-h-[60vh] min-h-24 overflow-y-auto rounded-lg border p-2">
        {data || messages.length > 0 ? (
          messages.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Belum ada pesan.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {messages.map((m) => (
                <MessageItem key={m.id} message={m} sender={senderLabel(m)} mine={m.sender_id === selfId} />
              ))}
            </ul>
          )
        ) : error ? null : (
          <p className="py-6 text-center text-sm text-muted-foreground">Memuat pesan…</p>
        )}
      </div>
      {canReply ? <Composer roomId={roomId} onSent={onSent} /> : null}
    </div>
  );
}
