"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";

import { countryOptions } from "../catalog/country-options";
import { Feedback } from "../catalog/feedback";
import { SelectField, TextAreaField, TextField } from "../catalog/fields";
import type { CountrySummary } from "../catalog/schemas";
import { useAction } from "../catalog/use-action";
import { DOCUMENT_LABELS, PURPOSE_LABELS, REQUIRED_DOCUMENTS, TRAVEL_PURPOSES } from "./constants";
import { todayUtc } from "./dates";
import { buildVisaBody, type VisaForm, visaFormFrom } from "./form";
import { createVisa, updateVisa, VISA_KEY, type VisaBody } from "./queries";
import type { Visa } from "./schemas";

const PURPOSE_OPTIONS = TRAVEL_PURPOSES.map((p) => ({ value: p, label: PURPOSE_LABELS[p] }));
const STATUS_OPTIONS = [
  { value: "true", label: "Wajib visa" },
  { value: "false", label: "Bebas visa" },
];

// current === undefined: create. On edit the country pair is shown but cannot change (the backend ignores it).
export function VisaFormPanel({
  current,
  countries,
  names,
  defaults,
  onDone,
  onClose,
}: {
  current?: Visa;
  countries: readonly CountrySummary[];
  names: ReadonlyMap<string, string>;
  defaults: { destination: string; nationality: string };
  onDone: (message: string) => void;
  onClose: () => void;
}): React.JSX.Element {
  const [form, setForm] = useState<VisaForm>(() => ({
    ...visaFormFrom(current),
    ...(current ? {} : { destination_country_id: defaults.destination, nationality_country_id: defaults.nationality }),
  }));
  const [problem, setProblem] = useState<string | null>(null);
  const set = <K extends keyof VisaForm>(key: K) => (value: VisaForm[K]) => setForm((f) => ({ ...f, [key]: value }));
  const action = useAction(
    (body: VisaBody) => (current ? updateVisa(current.id, body) : createVisa(body)),
    VISA_KEY,
    () => (current ? "Aturan visa diperbarui." : "Aturan visa ditambahkan."),
    (message) => {
      onDone(message);
      onClose();
    },
  );

  function save(): void {
    const built = buildVisaBody(form, current);
    if (!built.ok) {
      setProblem(built.message);
      return;
    }
    setProblem(null);
    void action.run(built.body);
  }

  const options = countryOptions(countries);
  return (
    <form
      aria-label={current ? "Ubah aturan visa" : "Tambah aturan visa"}
      // Our own Indonesian checks (https prefix, UTC date) run instead of the browser bubbles.
      noValidate
      className="flex flex-col gap-3 rounded-lg border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {current ? (
          <p className="text-sm sm:col-span-2">
            {names.get(current.nationality_country_id) ?? "-"} menuju {names.get(current.destination_country_id) ?? "-"} (pasangan negara tidak bisa diubah;
            hapus dan buat ulang bila salah).
          </p>
        ) : (
          <>
            <SelectField id="visa-destination" label="Negara tujuan" value={form.destination_country_id} onChange={set("destination_country_id")} options={options} placeholder="Pilih negara tujuan" />
            <SelectField id="visa-nationality" label="Kewarganegaraan" value={form.nationality_country_id} onChange={set("nationality_country_id")} options={options} placeholder="Pilih kewarganegaraan" />
          </>
        )}
        <SelectField id="visa-purpose" label="Tujuan perjalanan" value={form.travel_purpose} onChange={set("travel_purpose")} options={PURPOSE_OPTIONS} placeholder="Pilih tujuan" />
        <SelectField id="visa-required" label="Status visa" value={form.visa_required} onChange={(v) => set("visa_required")(v === "true" || v === "false" ? v : "")} options={STATUS_OPTIONS} placeholder="Pilih status" />
        <TextField id="visa-type" label="Jenis visa" value={form.visa_type} onChange={set("visa_type")} hint="Contoh: e-Visa. Maksimal 50 karakter." />
        <TextField id="visa-stay" label="Lama tinggal maksimal (hari)" value={form.max_stay_days} onChange={set("max_stay_days")} inputMode="numeric" hint="0 sampai 3650" />
        <TextField id="visa-fees" label="Biaya" value={form.fees} onChange={set("fees")} hint="Teks bebas, maksimal 100 karakter." />
        <TextField id="visa-months" label="Masa berlaku paspor minimal (bulan)" value={form.min_passport_validity_months} onChange={set("min_passport_validity_months")} inputMode="numeric" hint="0 sampai 24. Kosong = aturan bawaan 6 bulan." />
        <div className="sm:col-span-2">
          <TextField id="visa-source" label="Sumber resmi (https://)" value={form.official_source_url} onChange={set("official_source_url")} type="url" hint="Tautan situs resmi imigrasi atau kedutaan; wajib diawali https://." />
        </div>
        <div className="flex flex-col gap-1.5">
          <TextField
            id="visa-verified"
            label="Terakhir diverifikasi"
            value={form.last_verified_at}
            onChange={set("last_verified_at")}
            type="date"
            max={todayUtc()}
            hint="Tanggal sumber resmi terakhir dicek (UTC), tidak boleh di masa depan. Mengubah isian tanpa mengubah tanggal ini tidak dihitung sebagai verifikasi ulang."
          />
          <div>
            <Button type="button" variant="outline" size="xs" onClick={() => set("last_verified_at")(todayUtc())}>
              Verifikasi hari ini
            </Button>
          </div>
        </div>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Dokumen yang dibutuhkan</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {REQUIRED_DOCUMENTS.map((doc) => (
            <label key={doc} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.required_documents.includes(doc)}
                onChange={(e) =>
                  set("required_documents")(e.target.checked ? [...form.required_documents, doc] : form.required_documents.filter((d) => d !== doc))
                }
              />
              {DOCUMENT_LABELS[doc]}
            </label>
          ))}
        </div>
      </fieldset>
      <TextAreaField id="visa-process" label="Proses pengajuan" value={form.application_process} onChange={set("application_process")} />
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
