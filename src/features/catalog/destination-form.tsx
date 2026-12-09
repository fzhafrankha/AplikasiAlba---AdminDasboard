"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";

import { countryOptions } from "./country-options";
import { Feedback } from "./feedback";
import { SelectField, TextAreaField, TextField } from "./fields";
import { buildDestinationBody, type DestinationForm, destinationFormFrom } from "./forms";
import { PhotoInput } from "./photo-input";
import { uploadCatalogPhoto } from "./photo-upload";
import { CATALOG_KEY, createDestination, type DestinationBody, updateDestination } from "./queries";
import type { CountrySummary, DestinationDetail } from "./schemas";
import { useAction } from "./use-action";

// The save is: validate -> (upload the photo, if one was picked) -> one create/update request, all inside
// one submit-once action. An upload failure stops before the entity request, so no empty or partial
// photo_url is ever stored; the form stays open and can be saved without the photo.
export function DestinationFormPanel({
  current,
  countries,
  defaultCountryId,
  onDone,
  onClose,
}: {
  current?: DestinationDetail;
  countries: readonly CountrySummary[];
  defaultCountryId: string;
  onDone: (message: string) => void;
  onClose: () => void;
}): React.JSX.Element {
  const [form, setForm] = useState<DestinationForm>(() => destinationFormFrom(current, defaultCountryId));
  const [file, setFile] = useState<File | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const set = (key: keyof DestinationForm) => (value: string) => setForm((f) => ({ ...f, [key]: value }));
  const action = useAction(
    async (body: DestinationBody) => {
      const photoUrl = file ? await uploadCatalogPhoto(file) : undefined;
      const payload = photoUrl === undefined ? body : { ...body, photo_url: photoUrl };
      return current ? updateDestination(current.id, payload) : createDestination(payload);
    },
    CATALOG_KEY,
    () => (current ? "Destinasi diperbarui." : "Destinasi ditambahkan."),
    (message) => {
      onDone(message);
      onClose();
    },
  );

  async function save(): Promise<void> {
    const built = buildDestinationBody(form, current, file !== null);
    if (!built.ok) {
      setProblem(built.message);
      return;
    }
    setProblem(null);
    await action.run(built.body);
  }

  return (
    <form
      aria-label={current ? "Ubah destinasi" : "Tambah destinasi"}
      className="flex flex-col gap-3 rounded-lg border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField id="dest-country" label="Negara" value={form.country_id} onChange={set("country_id")} options={countryOptions(countries)} placeholder="Pilih negara" />
        <TextField id="dest-name" label="Nama destinasi" value={form.name} onChange={set("name")} />
        <TextField id="dest-lat" label="Latitude" value={form.latitude} onChange={set("latitude")} inputMode="decimal" hint="-90 sampai 90" />
        <TextField id="dest-lng" label="Longitude" value={form.longitude} onChange={set("longitude")} inputMode="decimal" hint="-180 sampai 180" />
        <TextField id="dest-tags" label="Tag (pisahkan dengan koma)" value={form.tags} onChange={set("tags")} hint="Maksimal 20 tag, huruf kecil." />
        <TextField id="dest-popularity" label="Skor popularitas" value={form.popularity_score} onChange={set("popularity_score")} inputMode="numeric" hint="Bilangan bulat 0 atau lebih; makin tinggi makin atas." />
      </div>
      <TextAreaField id="dest-description" label="Deskripsi" value={form.description} onChange={set("description")} />
      <TextAreaField id="dest-transport" label="Transportasi" value={form.transportation_info} onChange={set("transportation_info")} />
      <PhotoInput label="Foto destinasi" file={file} onFile={setFile} existing={current?.photo_url ? [current.photo_url] : []} />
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
