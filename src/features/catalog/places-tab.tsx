"use client";

import { useState } from "react";

import { DataTable } from "@/components/data-table";
import { ErrorState } from "@/components/error-state";
import { Button } from "@/components/ui/button";

import { ConfirmBox } from "./confirm-box";
import { countryOptions } from "./country-options";
import { CrowdEditor, sourceLabel } from "./crowd-editor";
import { FIRST_PAGE, PICKER_PAGE_SIZE } from "./constants";
import { Feedback } from "./feedback";
import { SelectField } from "./fields";
import { PlaceFormPanel } from "./place-form";
import { CATALOG_KEY, deletePlace, useCountries, useDestinations, usePlace, usePlaces } from "./queries";
import type { CountrySummary, PlaceSummary } from "./schemas";
import { useAction } from "./use-action";

const NO_COUNTRIES: readonly CountrySummary[] = [];

function EditPlace({ id, destinationId, onDone, onClose }: { id: string; destinationId: string; onDone: (m: string) => void; onClose: () => void }): React.JSX.Element {
  const { data, error, refetch } = usePlace(id);
  if (data) return <PlaceFormPanel key={data.id} current={data} destinationId={destinationId} onDone={onDone} onClose={onClose} />;
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  return <p className="text-sm text-muted-foreground">Memuat tempat wisata…</p>;
}

function DeletePlace({ place, onDone, onClose }: { place: PlaceSummary; onDone: (m: string) => void; onClose: () => void }): React.JSX.Element {
  const remove = useAction(
    () => deletePlace(place.id),
    CATALOG_KEY,
    () => `Tempat wisata "${place.name}" dihapus.`,
    (message) => {
      onDone(message);
      onClose();
    },
  );
  return (
    <ConfirmBox
      title={`Hapus tempat wisata "${place.name}"?`}
      description="Tempat wisata dihapus dari katalog dan tidak muncul lagi di aplikasi."
      confirmLabel="Ya, hapus tempat wisata"
      pending={remove.pending}
      onConfirm={() => void remove.run()}
      onCancel={onClose}
    >
      <Feedback error={remove.error} notice={null} />
    </ConfirmBox>
  );
}

type Panel = { kind: "create" } | { kind: "edit"; id: string } | { kind: "crowd"; row: PlaceSummary } | { kind: "delete"; row: PlaceSummary } | null;

export function PlacesTab({ initialDestinationId }: { initialDestinationId: string }): React.JSX.Element {
  const countries = useCountries();
  const [countryId, setCountryId] = useState("");
  const [destinationId, setDestinationId] = useState(initialDestinationId);
  const [page, setPage] = useState(FIRST_PAGE);
  const [panel, setPanel] = useState<Panel>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Destination picker: one page of up to PICKER_PAGE_SIZE destinations, narrowed by the country filter.
  const destinations = useDestinations(countryId, FIRST_PAGE, PICKER_PAGE_SIZE);
  const places = usePlaces(destinationId, page);
  const options = (destinations.data?.items ?? []).map((d) => ({ value: d.id, label: d.name }));
  const truncated = destinations.data !== undefined && destinations.data.meta.total > destinations.data.items.length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-48">
          <SelectField
            id="place-filter-country"
            label="Filter negara"
            value={countryId}
            onChange={(value) => {
              setCountryId(value);
              setDestinationId("");
              setPage(FIRST_PAGE);
              setPanel(null);
            }}
            options={countryOptions(countries.data ?? NO_COUNTRIES)}
            placeholder="Semua negara"
          />
        </div>
        <div className="min-w-48">
          <SelectField
            id="place-filter-destination"
            label="Destinasi"
            value={destinationId}
            onChange={(value) => {
              setDestinationId(value);
              setPage(FIRST_PAGE);
              setPanel(null);
            }}
            options={options}
            placeholder="Pilih destinasi"
          />
        </div>
        <Button type="button" size="sm" disabled={destinationId === ""} onClick={() => setPanel({ kind: "create" })}>
          Tambah tempat wisata
        </Button>
      </div>
      {truncated ? <p className="text-xs text-muted-foreground">Hanya {PICKER_PAGE_SIZE} destinasi pertama yang ditampilkan; persempit dengan filter negara.</p> : null}
      {destinations.error ? <ErrorState error={destinations.error} onRetry={() => void destinations.refetch()} /> : null}
      <Feedback error={null} notice={notice} />

      {destinationId === "" ? <p className="text-sm text-muted-foreground">Pilih destinasi untuk melihat tempat wisatanya.</p> : null}
      {panel?.kind === "create" ? <PlaceFormPanel destinationId={destinationId} onDone={setNotice} onClose={() => setPanel(null)} /> : null}
      {panel?.kind === "edit" ? <EditPlace key={panel.id} id={panel.id} destinationId={destinationId} onDone={setNotice} onClose={() => setPanel(null)} /> : null}
      {panel?.kind === "crowd" ? <CrowdEditor key={panel.row.id} placeId={panel.row.id} placeName={panel.row.name} onDone={setNotice} onClose={() => setPanel(null)} /> : null}
      {panel?.kind === "delete" ? <DeletePlace key={panel.row.id} place={panel.row} onDone={setNotice} onClose={() => setPanel(null)} /> : null}

      {places.error ? <ErrorState error={places.error} onRetry={() => void places.refetch()} /> : null}
      {places.data ? (
        <DataTable<PlaceSummary>
          caption="Daftar tempat wisata"
          rows={places.data.items}
          meta={places.data.meta}
          onPage={setPage}
          rowKey={(p) => p.id}
          emptyMessage="Belum ada tempat wisata di destinasi ini."
          columns={[
            { key: "name", header: "Nama", cell: (p) => p.name },
            { key: "category", header: "Kategori", cell: (p) => p.category ?? "-" },
            { key: "rating", header: "Rating", cell: (p) => p.rating ?? "-" },
            { key: "crowd", header: "Keramaian", cell: (p) => sourceLabel(p.crowd_source) },
            {
              key: "actions",
              header: "Aksi",
              cell: (p) => (
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" aria-label={`Ubah ${p.name}`} onClick={() => setPanel({ kind: "edit", id: p.id })}>
                    Ubah
                  </Button>
                  <Button type="button" variant="outline" size="sm" aria-label={`Pola keramaian ${p.name}`} onClick={() => setPanel({ kind: "crowd", row: p })}>
                    Pola keramaian
                  </Button>
                  <Button type="button" variant="destructive" size="sm" aria-label={`Hapus ${p.name}`} onClick={() => setPanel({ kind: "delete", row: p })}>
                    Hapus
                  </Button>
                </div>
              ),
            },
          ]}
        />
      ) : destinationId !== "" && !places.error ? (
        <p className="text-sm text-muted-foreground">Memuat tempat wisata…</p>
      ) : null}
    </div>
  );
}
