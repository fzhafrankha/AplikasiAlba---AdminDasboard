"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

import { useSession } from "@/lib/permissions";

import { ConnectionStatus } from "./connection-status";
import { Conversation } from "./conversation";
import { InboxPane } from "./inbox-pane";
import { INBOX_KEY, SUPPORT_KEY, useInbox } from "./queries";
import { buildHref, parseParams } from "./url";
import { useChatSocket } from "./use-chat-socket";

export function SupportPage(): React.JSX.Element {
  const params = useSearchParams();
  const pathname = usePathname();
  const { replace } = useRouter();
  const client = useQueryClient();
  const selfId = useSession().user?.id;
  const current = parseParams(params);

  const socket = useChatSocket(); // the only socket on this page
  const inbox = useInbox({ unanswered: current.unanswered, page: current.page }, socket.status === "open");

  // New message anywhere: refresh the inbox. A reconnect (second `connected`) may have missed events:
  // resync everything that is on screen.
  const connectedBefore = useRef(false);
  const { onMessage } = socket;
  useEffect(
    () =>
      onMessage((ev) => {
        if (ev.event === "message:new") void client.invalidateQueries({ queryKey: INBOX_KEY });
        if (ev.event === "connected") {
          if (connectedBefore.current) void client.invalidateQueries({ queryKey: SUPPORT_KEY });
          connectedBefore.current = true;
        }
      }),
    [onMessage, client],
  );

  const selected = inbox.data?.items.find((r) => r.id === current.room);

  return (
    <section className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Dukungan Chat</h1>
        <ConnectionStatus status={socket.status} onReconnect={socket.reconnect} />
      </div>
      <div className="grid min-w-0 gap-4 md:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <div className={current.room ? "hidden min-w-0 md:block" : "min-w-0"}>
          <InboxPane
            inbox={inbox}
            unanswered={current.unanswered}
            selectedId={current.room}
            selfId={selfId}
            hrefFor={(room) => buildHref(pathname, params, { room })}
            onUnanswered={(unanswered) => replace(buildHref(pathname, params, { unanswered, page: 1 }))}
            onPage={(page) => replace(buildHref(pathname, params, { page }))}
          />
        </div>
        <div className={current.room ? "min-w-0" : "hidden min-w-0 md:block"}>
          {current.room ? (
            <div className="flex min-w-0 flex-col gap-3">
              <Link href={buildHref(pathname, params, { room: "" })} className="text-sm underline underline-offset-4 md:hidden">
                Kembali ke daftar
              </Link>
              <Conversation key={current.room} roomId={current.room} room={selected} socket={socket} />
            </div>
          ) : (
            <p className="rounded-lg border px-3 py-10 text-center text-sm text-muted-foreground">Pilih percakapan di daftar.</p>
          )}
        </div>
      </div>
    </section>
  );
}
