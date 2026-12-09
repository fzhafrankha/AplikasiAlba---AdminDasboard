"use client";

import { useState } from "react";

import { DataTable } from "@/components/data-table";
import { ErrorState } from "@/components/error-state";
import { Button } from "@/components/ui/button";

import { ConfirmBox } from "./confirm-box";
import { countryNameMap, countryOptions } from "./country-options";
import { FIRST_PAGE } from "./constants";
import { DestinationFormPanel } from "./destination-form";
import { Feedback } from "./feedback";
import { SelectField } from "./fields";
import { CATALOG_KEY, deleteDestination, useCountries, useDestination, useDestinations } from "./queries";
import type { CountrySummary, DestinationSummary } from "./schemas";
import { useAction } from "./use-action";

const NO_COUNTRIES: readonly CountrySummary[] = [];

function EditDestination({
  id,
  countries,
  onDone,
  onClose,
}: {
  id: string;
  countries: readonly CountrySummary[];
  onDone: (m: string) => void;
  onClose: () => void;
}): React.JSX.Element {
  const { data, error, refetch } = useDestination(id);
  if (data) return <DestinationFormPanel key={data.id} current={data} countries={countries} defaultCountryId="" onDone={onDone} onClose={onClose} />;
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  return <p className="text-sm text-muted-foreground">Memuat destinasi…</p>;
}

function DeleteDestination({
  destination,
  onDone,
  onClose,
}: {
  destination: DestinationSummary;
  onDone: (m: string) => void;
  onClose: () => void;
}): React.JSX.Element {
  const remove = useAction(
    () => deleteDestination(destination.id),
    CATALOG_KEY,
    () => `Destinasi "${destination.name}" dihapus.`,
    (message) => {
      onDone(message);
      onClose();
    },
  );
  return (
    <ConfirmBox
      title={`Hapus destinasi "${destination.name}"?`}
      description="Destinasi dihapus dari katalog (tidak muncul lagi di aplikasi). Destinasi yang masih dipakai jadwal tour aktif ditolak oleh server."
      confirmLabel="Ya, hapus destinasi"
      pending={remove.pending}
      onConfirm={() => void remove.run()}
      onCancel={onClose}
    >
      <Feedback error={remove.error} notice={null} />
    </ConfirmBox>
  );
}

type Panel = { kind: "create" } | { kind: "edit"; id: string } | { kind: "delete"; row: DestinationSummary } | null;

export function DestinationsTab({ initialCountryId }: { initialCountryId: string }): React.JSX.Element {
  const countries = useCountries();
  const [countryId, setCountryId] = useState(initialCountryId);
  const [page, setPage] = useState(FIRST_PAGE);
  const [panel, setPanel] = useState<Panel>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const { data, error, refetch } = useDestinations(countryId, page);
  const names = countryNameMap(countries.data);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-48">
          <SelectField
            id="dest-filter-country"
            label="Filter negara"
            value={countryId}
            onChange={(value) => {
              setCountryId(value);
              setPage(FIRST_PAGE);
            }}
            options={countryOptions(countries.data ?? NO_COUNTRIES)}
            placeholder="Semua negara"
          />
        </div>
        <Button type="button" size="sm" disabled={!countries.data} onClick={() => setPanel({ kind: "create" })}>
          Tambah destinasi
        </Button>
      </div>
      {countries.error ? <ErrorState error={countries.error} onRetry={() => void countries.refetch()} /> : null}
      <Feedback error={null} notice={notice} />

      {panel?.kind === "create" ? (
        <DestinationFormPanel countries={countries.data ?? NO_COUNTRIES} defaultCountryId={countryId} onDone={setNotice} onClose={() => setPanel(null)} />
      ) : null}
      {panel?.kind === "edit" ? (
        <EditDestination key={panel.id} id={panel.id} countries={countries.data ?? NO_COUNTRIES} onDone={setNotice} onClose={() => setPanel(null)} />
      ) : null}
      {panel?.kind === "delete" ? <DeleteDestination key={panel.row.id} destination={panel.row} onDone={setNotice} onClose={() => setPanel(null)} /> : null}

      {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
      {data ? (
        <DataTable<DestinationSummary>
          caption="Daftar destinasi"
          rows={data.items}
          meta={data.meta}
          onPage={setPage}
          rowKey={(d) => d.id}
          emptyMessage="Belum ada destinasi."
          columns={[
            { key: "name", header: "Nama", cell: (d) => d.name },
            { key: "country", header: "Negara", cell: (d) => names.get(d.country_id) ?? "-" },
            { key: "popularity", header: "Popularitas", cell: (d) => String(d.popularity_score) },
            { key: "photo", header: "Foto", cell: (d) => (d.photo_url ? "Ada" : "Belum ada") },
            {
              key: "actions",
              header: "Aksi",
              cell: (d) => (
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" aria-label={`Ubah ${d.name}`} onClick={() => setPanel({ kind: "edit", id: d.id })}>
                    Ubah
                  </Button>
                  <Button type="button" variant="destructive" size="sm" aria-label={`Hapus ${d.name}`} onClick={() => setPanel({ kind: "delete", row: d })}>
                    Hapus
                  </Button>
                </div>
              ),
            },
          ]}
        />
      ) : error ? null : (
        <p className="text-sm text-muted-foreground">Memuat destinasi…</p>
      )}
    </div>
  );
}
