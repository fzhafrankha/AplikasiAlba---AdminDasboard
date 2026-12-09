"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

import { ConfirmBox } from "../guides/confirm-box";
import { Feedback } from "../guides/feedback";
import { useAction } from "../guides/use-action";
import { CANCEL_REASON_MAX, CLOSED_STATUSES, LIST_PATH } from "./constants";
import { EditScheduleForm } from "./edit-form";
import {
  BOOKINGS_KEY, cancelSchedule, deleteSchedule, publishSchedule, REFUNDS_KEY, registeredKey, scheduleDetailKey, SCHEDULES_KEY, SCHEDULES_LIST_KEY,
} from "./queries";
import type { Schedule } from "./schemas";
import { validateCancelReason } from "./validation";

type Panel = "edit" | "cancel" | "delete" | null;

// Rendered only for admins with schedules.write (the page decides). Every mutation is one request
// through useAction/useSubmitOnce; the backend stays authoritative for the rules.
export function ScheduleActions({ schedule, onDone }: { schedule: Schedule; onDone: (message: string) => void }): React.JSX.Element {
  const router = useRouter();
  const client = useQueryClient();
  const [panel, setPanel] = useState<Panel>(null);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const closed = CLOSED_STATUSES.includes(schedule.status);

  const publish = useAction(() => publishSchedule(schedule.id), [SCHEDULES_KEY], () => "Jadwal dipublikasikan.", onDone);
  const cancel = useAction(
    (text: string) => cancelSchedule(schedule.id, text),
    [SCHEDULES_KEY, BOOKINGS_KEY, REFUNDS_KEY],
    () => "Jadwal dibatalkan. Booking aktif dibatalkan dan direfund 100%.",
    (message) => {
      setPanel(null);
      setReason("");
      onDone(message);
    },
  );
  // Only the list is refreshed; the deleted schedule's own queries are dropped (refetching them would 404, keeping them would serve stale data).
  const remove = useAction(
    () => deleteSchedule(schedule.id),
    [SCHEDULES_LIST_KEY],
    () => "Jadwal dihapus.",
    () => {
      client.removeQueries({ queryKey: scheduleDetailKey(schedule.id) });
      client.removeQueries({ queryKey: registeredKey(schedule.id) });
      router.replace(LIST_PATH);
    },
  );

  function askCancel(): void {
    const problem = validateCancelReason(reason);
    setReasonError(problem);
    if (problem === null) void cancel.run(reason.trim());
  }

  return (
    <section aria-label="Aksi jadwal" className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {closed ? null : (
          <Button type="button" variant="outline" size="sm" onClick={() => setPanel(panel === "edit" ? null : "edit")}>
            Ubah jadwal
          </Button>
        )}
        {schedule.status === "draft" ? (
          <Button type="button" size="sm" disabled={publish.pending} onClick={() => void publish.run()}>
            Publikasikan
          </Button>
        ) : null}
        {closed ? null : (
          <Button type="button" variant="destructive" size="sm" onClick={() => setPanel("cancel")}>
            Batalkan jadwal
          </Button>
        )}
        <Button type="button" variant="destructive" size="sm" onClick={() => setPanel("delete")}>
          Hapus jadwal
        </Button>
      </div>
      <Feedback error={publish.error} notice={null} />

      {panel === "edit" ? <EditScheduleForm schedule={schedule} onDone={onDone} onClose={() => setPanel(null)} /> : null}

      {panel === "cancel" ? (
        <ConfirmBox
          title="Batalkan jadwal tour ini?"
          description={`Semua booking aktif (${schedule.booked_count} peserta terdaftar) akan dibatalkan dan direfund 100% ke traveller, lalu traveller dan guide diberi notifikasi. Tindakan ini tidak bisa dibatalkan.`}
          confirmLabel="Ya, batalkan jadwal"
          pending={cancel.pending}
          onConfirm={askCancel}
          onCancel={() => setPanel(null)}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cancel-reason">Alasan pembatalan (dikirim ke peserta, maks. {CANCEL_REASON_MAX} karakter)</Label>
            <textarea
              id="cancel-reason"
              rows={2}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setReasonError(null);
              }}
              className="rounded-lg border border-input bg-background px-2.5 py-1.5 text-sm"
            />
            {reasonError ? (
              <p role="alert" className="text-sm text-destructive">
                {reasonError}
              </p>
            ) : null}
            <Feedback error={cancel.error} notice={null} />
          </div>
        </ConfirmBox>
      ) : null}

      {panel === "delete" ? (
        <ConfirmBox
          title="Hapus jadwal tour ini?"
          description="Jadwal dihapus dari daftar dan tidak bisa dipulihkan dari dashboard. Jadwal dengan booking aktif ditolak oleh server; batalkan jadwal lebih dulu."
          confirmLabel="Ya, hapus jadwal"
          pending={remove.pending}
          onConfirm={() => void remove.run()}
          onCancel={() => setPanel(null)}
        >
          <Feedback error={remove.error} notice={null} />
        </ConfirmBox>
      ) : null}
    </section>
  );
}
