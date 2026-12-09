"use client";

import { useState } from "react";

import { ErrorState } from "@/components/error-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { ConfirmBox } from "./confirm-box";
import { CROWD_LEVEL_MAX, CROWD_LEVEL_MIN, CROWD_MAX_SLOTS, CROWD_SOURCE_LABELS, DAY_LABELS, HOURS_IN_DAY } from "./constants";
import { cellIndex, cellsToSlots, type CrowdSlot, emptyCells, validateSlots } from "./crowd";
import { Feedback } from "./feedback";
import { CATALOG_KEY, setCrowdPatterns, usePlace } from "./queries";
import { UserFacingError } from "./user-facing-error";
import { useAction } from "./use-action";

const hourText = (hour: number): string => `${String(hour).padStart(2, "0")}:00`;
const HOURS = Array.from({ length: HOURS_IN_DAY }, (_, hour) => hour);
export const sourceLabel = (source: string): string => CROWD_SOURCE_LABELS[source] ?? source;

// Weekly busyness grid. No admin endpoint returns the stored weekly set (the place detail only shows
// today's hours), so the grid ALWAYS starts empty and saving REPLACES everything. Admin-entered
// data is an estimate ("Perkiraan"), never actual data.
export function CrowdEditor({
  placeId,
  placeName,
  onDone,
  onClose,
}: {
  placeId: string;
  placeName: string;
  onDone: (message: string) => void;
  onClose: () => void;
}): React.JSX.Element {
  const place = usePlace(placeId);
  const [cells, setCells] = useState<string[]>(emptyCells);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const source = place.data?.crowd_source ?? null;
  const action = useAction(
    async (slots: CrowdSlot[]) => {
      const checked = validateSlots(slots);
      if (!checked.ok) throw new UserFacingError(checked.message);
      return setCrowdPatterns(placeId, checked.slots);
    },
    CATALOG_KEY,
    (result) => `Pola keramaian disimpan. Sumber data: ${sourceLabel(result.crowd_source)}.`,
    (message) => {
      setConfirming(false);
      onDone(message);
      onClose();
    },
  );
  const parsed = cellsToSlots(cells);
  const filled = parsed.ok ? parsed.slots.length : cells.filter((c) => c.trim() !== "").length;

  function save(): void {
    if (!parsed.ok) {
      setProblem(parsed.message);
      return;
    }
    setProblem(null);
    // The STORED source (crowd_source) decides, not today's crowd block: anything but "unavailable" means a
    // saved pattern exists, and saving (also an empty grid) replaces or deletes it, so it needs an explicit yes.
    if (source !== "unavailable") setConfirming(true);
    else void action.run(parsed.slots);
  }

  // The grid appears only once the stored source is known (it decides whether saving needs a confirmation).
  if (source === null) {
    return (
      <section aria-label={`Pola keramaian ${placeName}`} className="flex flex-col gap-3 rounded-lg border p-4">
        <h3 className="text-base font-medium">Pola keramaian: {placeName}</h3>
        {place.error ? <ErrorState error={place.error} onRetry={() => void place.refetch()} /> : <p className="text-sm text-muted-foreground">Memuat sumber data…</p>}
        <div>
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Tutup
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section aria-label={`Pola keramaian ${placeName}`} className="flex flex-col gap-3 rounded-lg border p-4">
      <h3 className="text-base font-medium">Pola keramaian: {placeName}</h3>
      {place.error ? <ErrorState error={place.error} onRetry={() => void place.refetch()} /> : null}
      <p className="text-sm">
        Sumber data saat ini: <strong>{sourceLabel(source)}</strong>
      </p>
      <div role="note" className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
        <p>
          Menyimpan <strong>mengganti seluruh pola</strong> yang sudah ada dengan isian di bawah. Pola yang tersimpan tidak bisa dimuat ke sini, jadi
          grid selalu mulai kosong. Menyimpan grid yang kosong menghapus semua pola dan mengubah sumber data menjadi &quot;Tidak tersedia&quot;.
        </p>
        <p className="mt-1">
          Data yang Anda isi ditampilkan ke traveller sebagai <strong>Perkiraan</strong>, bukan data aktual.
        </p>
      </div>
      <p className="text-xs text-muted-foreground">
        Isi level keramaian {CROWD_LEVEL_MIN}-{CROWD_LEVEL_MAX} (bilangan bulat) per jam; kosongkan sel yang tidak ingin diisi. Hari mengikuti
        hari lokal destinasi (Minggu sampai Sabtu) dan jam mengikuti zona waktu negara destinasi. Maksimal {CROWD_MAX_SLOTS} slot, satu per hari dan jam.
      </p>
      <div className="flex flex-col gap-3">
        {DAY_LABELS.map((day, dayIndex) => (
          <fieldset key={day} className="min-w-0">
            <legend className="mb-1 text-sm font-medium">{day}</legend>
            <div className="grid grid-cols-4 gap-1 sm:grid-cols-6 md:grid-cols-12 xl:grid-cols-24">
              {HOURS.map((hour) => (
                <div key={hour} className="flex min-w-0 flex-col items-center gap-0.5">
                  <span aria-hidden className="text-[10px] text-muted-foreground">
                    {String(hour).padStart(2, "0")}
                  </span>
                  <Input
                    aria-label={`${day} ${hourText(hour)}`}
                    inputMode="numeric"
                    autoComplete="off"
                    className="h-7 px-1 text-center md:text-xs"
                    value={cells[cellIndex(dayIndex, hour)] ?? ""}
                    onChange={(e) => {
                      const next = cells.slice();
                      next[cellIndex(dayIndex, hour)] = e.target.value;
                      setCells(next);
                      setConfirming(false);
                    }}
                  />
                </div>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">Terisi: {filled} dari {CROWD_MAX_SLOTS} slot.</p>
      {problem ? (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      ) : null}
      <Feedback error={confirming ? null : action.error} notice={null} />
      {confirming ? (
        <ConfirmBox
          title={parsed.ok && parsed.slots.length === 0 ? "Hapus semua pola keramaian?" : "Ganti seluruh pola keramaian?"}
          description={
            parsed.ok && parsed.slots.length === 0
              ? `Grid kosong akan menghapus semua pola keramaian "${placeName}" dan mengubah sumber data menjadi "Tidak tersedia". Aplikasi traveller tidak akan menampilkan keramaian untuk tempat ini.`
              : `Pola yang sudah tersimpan untuk "${placeName}" akan diganti seluruhnya dengan ${parsed.ok ? parsed.slots.length : 0} slot dari grid ini.`
          }
          confirmLabel={parsed.ok && parsed.slots.length === 0 ? "Ya, hapus semua pola" : "Ya, ganti seluruh pola"}
          pending={action.pending}
          onConfirm={() => {
            if (parsed.ok) void action.run(parsed.slots);
          }}
          onCancel={() => setConfirming(false)}
        >
          <Feedback error={action.error} notice={null} />
        </ConfirmBox>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" disabled={action.pending || confirming} onClick={save}>
          Simpan pola keramaian
        </Button>
        <Button type="button" variant="outline" size="sm" disabled={action.pending} onClick={() => setCells(emptyCells())}>
          Kosongkan isian
        </Button>
        <Button type="button" variant="outline" size="sm" disabled={action.pending} onClick={onClose}>
          Tutup
        </Button>
      </div>
    </section>
  );
}
