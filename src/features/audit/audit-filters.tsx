"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { type AuditFilters, type FilterErrors, isValid, validateFilters } from "./filters";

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

// The draft starts from the URL; the page remounts this form (key) whenever the URL changes.
export function AuditFilterForm({
  initial, onApply, onReload, busy,
}: {
  initial: AuditFilters; onApply: (f: AuditFilters) => void; onReload: () => void; busy: boolean;
}): React.JSX.Element {
  const [draft, setDraft] = useState<AuditFilters>(initial);
  const [errors, setErrors] = useState<FilterErrors>(() => validateFilters(initial));
  const set = (patch: Partial<AuditFilters>): void => setDraft((d) => ({ ...d, ...patch }));

  const submit = (e: React.FormEvent): void => {
    e.preventDefault();
    const next = { ...draft, actor: draft.actor.trim(), action: draft.action.trim(), page: 1 };
    const found = validateFilters(next);
    setErrors(found);
    if (isValid(found)) onApply(next);
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3" aria-label="Filter log audit">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field id="audit-actor" label="ID admin pelaku (UUID)" value={draft.actor} error={errors.actor} placeholder="opsional" onChange={(actor) => set({ actor })} />
        <Field id="audit-action" label="Aksi" value={draft.action} placeholder="contoh: admin.update_setting (persis sama)" onChange={(action) => set({ action })} />
        <Field id="audit-from" label="Dari tanggal" type="date" value={draft.from} error={errors.from} onChange={(from) => set({ from })} />
        <Field id="audit-to" label="Sampai tanggal" type="date" value={draft.to} error={errors.to} onChange={(to) => set({ to })} />
      </div>
      <p className="text-xs text-muted-foreground">Tanggal memakai UTC dan sampai tanggal berlaku sampai akhir hari itu. Aksi harus persis sama.</p>
      {errors.range ? <p role="alert" className="text-sm text-destructive">{errors.range}</p> : null}
      <div className="flex gap-2">
        <Button type="submit">Terapkan</Button>
        <Button type="button" variant="outline" onClick={onReload} disabled={busy}>Muat ulang</Button>
      </div>
    </form>
  );
}
