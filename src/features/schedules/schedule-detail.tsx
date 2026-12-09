"use client";

import Link from "next/link";
import { useState } from "react";

import { ErrorState } from "@/components/error-state";
import { Money } from "@/components/money";
import { useCan } from "@/lib/permissions";

import { LIST_PATH } from "./constants";
import { statusLabel, whenText } from "./labels";
import { useSchedule } from "./queries";
import { RegisteredTravellers } from "./registered-travellers";
import { ScheduleActions } from "./schedule-actions";
import type { Schedule } from "./schemas";

function Row({ label, children }: { label: string; children: React.ReactNode }): React.JSX.Element {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  );
}

function ScheduleView({ schedule }: { schedule: Schedule }): React.JSX.Element {
  const canWrite = useCan("schedules.write");
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{schedule.title}</h1>
        <Link href={LIST_PATH} className="text-sm text-primary underline">
          Kembali ke daftar
        </Link>
      </div>
      {notice ? (
        <p role="status" className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
          {notice}
        </p>
      ) : null}
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <Row label="Status">{statusLabel(schedule.status)}</Row>
        {schedule.cancelled_reason ? <Row label="Alasan pembatalan">{schedule.cancelled_reason}</Row> : null}
        <Row label="Tour guide">{schedule.guide?.name ?? "-"}</Row>
        <Row label="Destinasi">{schedule.destination_name}</Row>
        <Row label="Waktu (lokal destinasi)">{whenText(schedule)}</Row>
        <Row label="Terisi / kapasitas">{`${schedule.booked_count} / ${schedule.capacity} (sisa ${schedule.remaining})`}</Row>
        <Row label="Harga">
          <Money amount={schedule.price} currency={schedule.currency} />
        </Row>
        <Row label="Titik kumpul">{schedule.meeting_point ?? "-"}</Row>
        {schedule.description ? <Row label="Deskripsi">{schedule.description}</Row> : null}
      </dl>

      {canWrite ? <ScheduleActions key={schedule.id} schedule={schedule} onDone={setNotice} /> : null}
      <RegisteredTravellers scheduleId={schedule.id} />
    </div>
  );
}

export function ScheduleDetailPage({ id }: { id: string }): React.JSX.Element {
  const { data, error, refetch } = useSchedule(id);
  if (data) {
    return (
      <div className="flex flex-col gap-4">
        {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
        <ScheduleView schedule={data} />
      </div>
    );
  }
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  return <p className="text-sm text-muted-foreground">Memuat jadwal…</p>;
}
