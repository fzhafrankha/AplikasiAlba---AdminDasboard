"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";

import { Feedback } from "./feedback";
import { TextAreaField, TextField } from "./fields";
import { buildPlaceBody, type PlaceForm, placeFormFrom } from "./forms";
import { PhotoInput } from "./photo-input";
import { uploadCatalogPhoto } from "./photo-upload";
import { CATALOG_KEY, createPlace, type PlaceBody, updatePlace } from "./queries";
import type { PlaceDetail } from "./schemas";
import { useAction } from "./use-action";

type Save = { body: PlaceBody; photosChanged: boolean };

// Same save pipeline as destinations. A place keeps up to 20 photos and PATCH replaces the whole
// list, so a changed list is sent as: the photos that stay + the newly uploaded one.
export function PlaceFormPanel({
  current,
  destinationId,
  onDone,
  onClose,
}: {
  current?: PlaceDetail;
  destinationId: string;
  onDone: (message: string) => void;
  onClose: () => void;
}): React.JSX.Element {
  const [form, setForm] = useState<PlaceForm>(() => placeFormFrom(destinationId, current));
  const [existing, setExisting] = useState<string[]>(() => current?.photos ?? []);
  const [file, setFile] = useState<File | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const set = (key: keyof PlaceForm) => (value: string) => setForm((f) => ({ ...f, [key]: value }));
  const action = useAction(
    async ({ body, photosChanged }: Save) => {
      const photoUrl = file ? await uploadCatalogPhoto(file) : undefined;
      const payload: PlaceBody = photosChanged ? { ...body, photos: photoUrl === undefined ? existing : [...existing, photoUrl] } : body;
      return current ? updatePlace(current.id, payload) : createPlace(payload);
    },
    CATALOG_KEY,
    () => (current ? "Tempat wisata diperbarui." : "Tempat wisata ditambahkan."),
    (message) => {
      onDone(message);
      onClose();
    },
  );

  async function save(): Promise<void> {
    const built = buildPlaceBody(form, current, { existing, hasNewPhoto: file !== null });
    if (!built.ok) {
      setProblem(built.message);
      return;
    }
    setProblem(null);
    await action.run({ body: built.body, photosChanged: built.photosChanged });
  }

  return (
    <form
      aria-label={current ? "Ubah tempat wisata" : "Tambah tempat wisata"}
      className="flex flex-col gap-3 rounded-lg border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField id="place-name" label="Nama tempat" value={form.name} onChange={set("name")} />
        <TextField id="place-category" label="Kategori" value={form.category} onChange={set("category")} />
        <TextField id="place-address" label="Alamat" value={form.address} onChange={set("address")} />
        <TextField id="place-website" label="Website" value={form.website} onChange={set("website")} />
        <TextField id="place-phone" label="Telepon kontak" value={form.contact_phone} onChange={set("contact_phone")} />
        <TextField id="place-google" label="Google Place ID" value={form.google_place_id} onChange={set("google_place_id")} />
        <TextField id="place-lat" label="Latitude" value={form.latitude} onChange={set("latitude")} inputMode="decimal" hint="-90 sampai 90" />
        <TextField id="place-lng" label="Longitude" value={form.longitude} onChange={set("longitude")} inputMode="decimal" hint="-180 sampai 180" />
        <TextField id="place-rating" label="Rating" value={form.rating} onChange={set("rating")} inputMode="decimal" hint="0 sampai 5" />
        <TextField id="place-cost" label="Perkiraan biaya" value={form.estimated_cost} onChange={set("estimated_cost")} inputMode="decimal" />
        <TextField id="place-currency" label="Mata uang biaya" value={form.cost_currency} onChange={set("cost_currency")} hint="Kode 3 huruf kapital, contoh JPY." />
      </div>
      <TextAreaField id="place-description" label="Deskripsi" value={form.description} onChange={set("description")} />
      <PhotoInput
        label="Foto tempat wisata"
        file={file}
        onFile={setFile}
        existing={existing}
        onRemoveExisting={(url) => setExisting((list) => list.filter((u) => u !== url))}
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
