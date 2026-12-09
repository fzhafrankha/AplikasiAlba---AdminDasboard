"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { SCHEDULE_STATUSES } from "./constants";
import type { ScheduleFilters } from "./filters";
import { SCHEDULE_STATUS_LABELS } from "./labels";

const SELECT_CLASS = "h-8 rounded-lg border border-input bg-background px-2 text-sm";

// Draft values are applied together with "Terapkan" so typing an id never fires a request per keystroke.
export function ScheduleFiltersBar({ applied, onApply }: { applied: ScheduleFilters; onApply: (next: ScheduleFilters) => void }): React.JSX.Element {
  const [draft, setDraft] = useState(applied);
  const set = <K extends keyof ScheduleFilters>(key: K, value: ScheduleFilters[K]): void => setDraft((d) => ({ ...d, [key]: value }));

  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        onApply(draft);
      }}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="sched-status">Status</Label>
        <select id="sched-status" className={SELECT_CLASS} value={draft.status} onChange={(e) => set("status", e.target.value)}>
          <option value="">Semua</option>
          {SCHEDULE_STATUSES.map((s) => (
            <option key={s} value={s}>
              {SCHEDULE_STATUS_LABELS[s]}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="sched-date">Tanggal</Label>
        <Input id="sched-date" type="date" value={draft.date} onChange={(e) => set("date", e.target.value)} />
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <Label htmlFor="sched-destination">ID destinasi</Label>
        <Input id="sched-destination" value={draft.destination_id} onChange={(e) => set("destination_id", e.target.value)} autoComplete="off" />
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <Label htmlFor="sched-guide">ID tour guide</Label>
        <Input id="sched-guide" value={draft.tourguide_id} onChange={(e) => set("tourguide_id", e.target.value)} autoComplete="off" />
      </div>
      <label className="flex items-center gap-2 pb-1.5 text-sm">
        <input type="checkbox" checked={draft.upcoming} onChange={(e) => set("upcoming", e.target.checked)} />
        Hanya yang akan datang
      </label>
      <Button type="submit" size="sm">
        Terapkan
      </Button>
    </form>
  );
}
