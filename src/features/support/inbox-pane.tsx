import Link from "next/link";

import { ErrorState } from "@/components/error-state";
import { Button } from "@/components/ui/button";
import type { ListResult } from "@/lib/api-client";

import { formatDateTime, previewOf, ROLE_LABELS } from "./format";
import { isUnanswered } from "./messages";
import type { Room } from "./schemas";

type InboxState = { data: ListResult<Room> | undefined; error: Error | null; isFetching: boolean; refetch: () => void };

function assignmentLabel(room: Room, selfId: string | undefined): string {
  if (!room.assigned_admin_id) return "Belum diambil";
  return room.assigned_admin_id === selfId ? "Ditangani Anda" : "Ditangani admin lain";
}

export function InboxPane({
  inbox,
  unanswered,
  selectedId,
  selfId,
  hrefFor,
  onUnanswered,
  onPage,
}: {
  inbox: InboxState;
  unanswered: boolean;
  selectedId: string;
  selfId: string | undefined;
  hrefFor: (roomId: string) => string;
  onUnanswered: (value: boolean) => void;
  onPage: (page: number) => void;
}): React.JSX.Element {
  const { data, error, isFetching, refetch } = inbox;
  const totalPages = data ? Math.max(1, Math.ceil(data.meta.total / Math.max(1, data.meta.per_page))) : 1;

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant={unanswered ? "outline" : "default"} aria-pressed={!unanswered} onClick={() => onUnanswered(false)}>
          Semua
        </Button>
        <Button type="button" size="sm" variant={unanswered ? "default" : "outline"} aria-pressed={unanswered} onClick={() => onUnanswered(true)}>
          Belum dibalas
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={isFetching} onClick={() => refetch()}>
          Muat ulang
        </Button>
      </div>
      {error ? <ErrorState error={error} onRetry={() => refetch()} /> : null}
      {data ? (
        <>
          {data.items.length === 0 ? (
            <p className="rounded-lg border px-3 py-6 text-center text-sm text-muted-foreground">
              {unanswered ? "Semua percakapan sudah dibalas." : "Belum ada percakapan."}
            </p>
          ) : (
            <ul aria-label="Daftar percakapan" className="flex flex-col divide-y rounded-lg border">
              {data.items.map((room) => (
                <li key={room.id} aria-current={room.id === selectedId ? "true" : undefined} className={room.id === selectedId ? "bg-muted/60" : undefined}>
                  <Link href={hrefFor(room.id)} className="flex min-w-0 flex-col gap-1 px-3 py-2 text-sm hover:bg-muted/40">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-medium [overflow-wrap:anywhere]">{room.counterpart?.name ?? "Pengguna"}</span>
                      <span className="text-xs text-muted-foreground">{ROLE_LABELS[room.counterpart?.role ?? ""] ?? ""}</span>
                      {isUnanswered(room) ? (
                        <span className="rounded bg-destructive/10 px-1.5 py-0.5 text-xs text-destructive">Belum dibalas</span>
                      ) : null}
                    </span>
                    {room.subject ? <span className="text-xs [overflow-wrap:anywhere]">{room.subject}</span> : null}
                    {room.last_message ? (
                      <span className="line-clamp-2 text-muted-foreground [overflow-wrap:anywhere]">{previewOf(room.last_message)}</span>
                    ) : null}
                    <span className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
                      <span>{assignmentLabel(room, selfId)}</span>
                      <span>{formatDateTime(room.last_message_at)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {totalPages > 1 ? (
            <div className="flex items-center justify-between gap-2 text-sm">
              <Button type="button" size="sm" variant="outline" disabled={data.meta.page <= 1} onClick={() => onPage(data.meta.page - 1)}>
                Sebelumnya
              </Button>
              <span className="text-muted-foreground">
                Halaman {data.meta.page} dari {totalPages}
              </span>
              <Button type="button" size="sm" variant="outline" disabled={data.meta.page >= totalPages} onClick={() => onPage(data.meta.page + 1)}>
                Berikutnya
              </Button>
            </div>
          ) : null}
        </>
      ) : error ? null : (
        <p className="text-sm text-muted-foreground">Memuat percakapan…</p>
      )}
    </div>
  );
}
