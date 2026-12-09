"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";

import { TextAreaField, TextField } from "./fields";
import { Feedback } from "./feedback";
import { buildCountryBody, COUNTRY_TEXT_FIELDS, type CountryForm, countryFormFrom } from "./forms";
import { CATALOG_KEY, createCountry, updateCountry } from "./queries";
import type { CountryDetail } from "./schemas";
import { useAction } from "./use-action";

const TEXT_LABELS: Readonly<Record<(typeof COUNTRY_TEXT_FIELDS)[number], string>> = {
  climate_info: "Iklim",
  culture_notes: "Budaya",
  transportation_info: "Transportasi",
  local_regulations: "Peraturan setempat",
  safety_info: "Keselamatan",
};

// current === undefined: create ("Tambah negara"); otherwise edit. There is no country delete.
export function CountryFormPanel({
  current,
  onDone,
  onClose,
}: {
  current?: CountryDetail;
  onDone: (message: string) => void;
  onClose: () => void;
}): React.JSX.Element {
  const [form, setForm] = useState<CountryForm>(() => countryFormFrom(current));
  const [problem, setProblem] = useState<string | null>(null);
  const set = (key: keyof CountryForm) => (value: string) => setForm((f) => ({ ...f, [key]: value }));
  const action = useAction(
    (body: Parameters<typeof createCountry>[0]) => (current ? updateCountry(current.id, body) : createCountry(body)),
    CATALOG_KEY,
    () => (current ? "Negara diperbarui." : "Negara ditambahkan."),
    (message) => {
      onDone(message);
      onClose();
    },
  );

  async function save(): Promise<void> {
    const built = buildCountryBody(form, current);
    if (!built.ok) {
      setProblem(built.message);
      return;
    }
    setProblem(null);
    await action.run(built.body);
  }

  return (
    <form
      aria-label={current ? "Ubah negara" : "Tambah negara"}
      className="flex flex-col gap-3 rounded-lg border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField id="country-name" label="Nama negara" value={form.name} onChange={set("name")} />
        <TextField id="country-official" label="Nama resmi" value={form.official_name} onChange={set("official_name")} />
        <TextField id="country-iso" label="Kode ISO (3 huruf)" value={form.iso_code} onChange={set("iso_code")} hint="Contoh: JPN. Kode yang sudah dipakai negara lain ditolak." />
        <TextField id="country-iso2" label="Kode ISO2 (2 huruf)" value={form.iso2} onChange={set("iso2")} hint="Contoh: JP" />
        <TextField id="country-flag" label="URL bendera" value={form.flag_url} onChange={set("flag_url")} />
        <TextField id="country-currency" label="Mata uang (kode 3 huruf)" value={form.currency} onChange={set("currency")} hint="Contoh: JPY" />
        <TextField id="country-timezone" label="Zona waktu (IANA)" value={form.timezone} onChange={set("timezone")} hint="Contoh: Asia/Tokyo. Dipakai untuk jam jadwal tour dan pola keramaian." />
        <TextField id="country-languages" label="Bahasa (pisahkan dengan koma)" value={form.languages} onChange={set("languages")} />
      </div>
      {COUNTRY_TEXT_FIELDS.map((key) => (
        <TextAreaField key={key} id={`country-${key}`} label={TEXT_LABELS[key]} value={form[key]} onChange={set(key)} />
      ))}
      <TextAreaField
        id="country-emergency"
        label="Nomor darurat"
        value={form.emergency_numbers}
        onChange={set("emergency_numbers")}
        hint='Satu per baris, format "Nama: nomor", contoh "Polisi: 110".'
      />
      {problem ? (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      ) : null}
      <Feedback error={action.error} notice={null} />
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={action.pending}>
          Simpan
        </Button>
        <Button type="button" variant="outline" size="sm" disabled={action.pending} onClick={onClose}>
          Tutup
        </Button>
      </div>
    </form>
  );
}
