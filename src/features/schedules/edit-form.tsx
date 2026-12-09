"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { Feedback } from "../guides/feedback";
import { useAction } from "../guides/use-action";
import { SCHEDULES_KEY, updateSchedule } from "./queries";
import type { Schedule } from "./schemas";
import { buildEdit, type EditForm, formFromSchedule } from "./validation";

type Field = { key: keyof EditForm; label: string; type?: string; multiline?: boolean };

// Only what the backend PATCH accepts and the admin may sensibly change. Destination, currency and map
// coordinates are not offered; the guide and the status are not editable through PATCH at all.
const FIELDS: Field[] = [
  { key: "title", label: "Judul" },
  { key: "description", label: "Deskripsi", multiline: true },
  { key: "date", label: "Tanggal (lokal destinasi)", type: "date" },
  { key: "start_time", label: "Jam mulai", type: "time" },
  { key: "end_time", label: "Jam selesai", type: "time" },
  { key: "capacity", label: "Kapasitas" },
  { key: "price", label: "Harga" },
  { key: "meeting_point", label: "Titik kumpul" },
];

export function EditScheduleForm({ schedule, onDone, onClose }: { schedule: Schedule; onDone: (message: string) => void; onClose: () => void }): React.JSX.Element {
  const [form, setForm] = useState<EditForm>(() => formFromSchedule(schedule));
  const [fieldError, setFieldError] = useState<string | null>(null);
  const action = useAction(
    (changes: Parameters<typeof updateSchedule>[1]) => updateSchedule(schedule.id, changes),
    [SCHEDULES_KEY],
    () => "Jadwal diperbarui.",
    (message) => {
      onDone(message);
      onClose();
    },
  );

  async function save(): Promise<void> {
    const result = buildEdit(form, schedule);
    if (!result.ok) {
      setFieldError(result.message);
      return;
    }
    setFieldError(null);
    await action.run(result.changes);
  }

  return (
    <form
      aria-label="Ubah jadwal"
      className="flex flex-col gap-3 rounded-lg border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <p className="text-xs text-muted-foreground">
        Tanggal dan jam mengikuti zona waktu destinasi ({schedule.timezone}). Hanya kolom yang berubah yang dikirim.
      </p>
      {FIELDS.map((f) => (
        <div key={f.key} className="flex flex-col gap-1.5">
          <Label htmlFor={`edit-${f.key}`}>{f.label}</Label>
          {f.multiline ? (
            <textarea
              id={`edit-${f.key}`}
              rows={3}
              value={form[f.key]}
              onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
              className="rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm"
            />
          ) : (
            <Input
              id={`edit-${f.key}`}
              type={f.type ?? "text"}
              value={form[f.key]}
              onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
              autoComplete="off"
            />
          )}
        </div>
      ))}
      <p className="text-xs text-muted-foreground">
        Harga dalam {schedule.currency}. Jika jadwal sudah punya booking, mengubah waktu atau titik kumpul akan memberi notifikasi ke peserta.
      </p>
      {fieldError ? (
        <p role="alert" className="text-sm text-destructive">
          {fieldError}
        </p>
      ) : null}
      <Feedback error={action.error} notice={null} />
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={action.pending}>
          Simpan perubahan
        </Button>
        <Button type="button" variant="outline" size="sm" disabled={action.pending} onClick={onClose}>
          Tutup
        </Button>
      </div>
    </form>
  );
}
