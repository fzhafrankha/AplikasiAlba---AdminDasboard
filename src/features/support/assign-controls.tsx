"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/errors";
import { useCan, useSession } from "@/lib/permissions";
import { useSubmitOnce } from "@/lib/use-submit-once";

import { assignRoom, INBOX_KEY } from "./queries";
import type { Room } from "./schemas";

// Shows who handles the room and the "Ambil alih" action. `room` is undefined when the room is not on
// the loaded inbox page (there is no admin endpoint to read a single room): ownership is then unknown.
export function AssignControls({
  roomId,
  room,
  onAssigned,
}: {
  roomId: string;
  room: Room | undefined;
  onAssigned: () => void;
}): React.JSX.Element | null {
  const client = useQueryClient();
  const canAssign = useCan("support.chat");
  const selfId = useSession().user?.id;
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { run, pending } = useSubmitOnce(async (): Promise<void> => {
    setError(null);
    setNotice(null);
    try {
      await assignRoom(roomId);
    } catch (err) {
      setError(errorMessage(err));
      return;
    }
    setConfirming(false);
    onAssigned();
    setNotice("Percakapan diambil alih.");
    await client.invalidateQueries({ queryKey: INBOX_KEY });
  });

  const assignedTo = room?.assigned_admin_id ?? null;
  const mine = assignedTo !== null && assignedTo === selfId;
  const other = assignedTo !== null && !mine;
  // Unknown ownership (room not on the loaded inbox page) is treated like "someone else's": the
  // backend Assign checks nothing, so be conservative.
  const needsConfirm = room === undefined || other;

  return (
    <div className="flex flex-col items-start gap-2">
      {canAssign && !mine ? (
        confirming ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>
              {room === undefined
                ? "Status penanganan percakapan ini belum diketahui; mungkin sedang ditangani admin lain. Ambil alih?"
                : "Percakapan ini sedang ditangani admin lain. Ambil alih?"}
            </span>
            <Button type="button" size="sm" disabled={pending} onClick={() => void run()}>
              Ya, ambil alih
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setConfirming(false)}>
              Batal
            </Button>
          </div>
        ) : (
          <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => (needsConfirm ? setConfirming(true) : void run())}>
            Ambil alih
          </Button>
        )
      ) : null}
      {notice ? <p className="text-sm text-muted-foreground">{notice}</p> : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
