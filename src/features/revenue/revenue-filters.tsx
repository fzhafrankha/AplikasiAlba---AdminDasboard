"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { type FilterErrors, isValid, type RevenueFilters, validateFilters } from "./filters";

function Field({
  id, label, value, error, onChange, type = "text", placeholder,
}: {
  id: string; label: string; value: string; error?: string; onChange: (v: string) => void; type?: string; placeholder?: string;
}): React.JSX.Element {
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type={type}
        value={value}
        placeholder={placeholder}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {error ? <p id={`${id}-error`} className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}

// Draft state lives here; the page remounts this form (key) whenever the URL changes, so it always starts from the URL.
export function RevenueFilterForm({
  initial, onApply, onReload, busy,
}: {
  initial: RevenueFilters; onApply: (f: RevenueFilters) => void; onReload: () => void; busy: boolean;
}): React.JSX.Element {
  const [draft, setDraft] = useState<RevenueFilters>(initial);
  const [errors, setErrors] = useState<FilterErrors>(() => validateFilters(initial));
  const set = (patch: Partial<RevenueFilters>): void => setDraft((d) => ({ ...d, ...patch }));

  const submit = (e: React.FormEvent): void => {
    e.preventDefault();
    const found = validateFilters({ ...draft, tourguideId: draft.tourguideId.trim(), destinationId: draft.destinationId.trim() });
    setErrors(found);
    if (isValid(found)) onApply({ ...draft, tourguideId: draft.tourguideId.trim(), destinationId: draft.destinationId.trim() });
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3" aria-label="Filter pendapatan">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field id="rev-from" label="Dari tanggal" type="date" value={draft.from} error={errors.from} onChange={(from) => set({ from })} />
        <Field id="rev-to" label="Sampai tanggal" type="date" value={draft.to} error={errors.to} onChange={(to) => set({ to })} />
        <Field id="rev-guide" label="ID tour guide" value={draft.tourguideId} error={errors.tourguideId} placeholder="UUID (opsional)" onChange={(tourguideId) => set({ tourguideId })} />
        <Field id="rev-dest" label="ID destinasi" value={draft.destinationId} error={errors.destinationId} placeholder="UUID (opsional)" onChange={(destinationId) => set({ destinationId })} />
      </div>
      {errors.range ? <p role="alert" className="text-sm text-destructive">{errors.range}</p> : null}
      {errors.from || errors.to || errors.tourguideId || errors.destinationId ? (
        <p role="alert" className="text-sm text-destructive">Periksa kembali isian filter.</p>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit">Terapkan</Button>
        <Button type="button" variant="outline" onClick={onReload} disabled={busy}>Muat ulang</Button>
      </div>
    </form>
  );
}
