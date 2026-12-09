"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import { DataTable } from "@/components/data-table";
import { ErrorState } from "@/components/error-state";
import { Button } from "@/components/ui/button";
import { useCan } from "@/lib/permissions";

import { ConfirmBox } from "../catalog/confirm-box";
import { countryNameMap, countryOptions } from "../catalog/country-options";
import { Feedback } from "../catalog/feedback";
import { SelectField } from "../catalog/fields";
import type { CountrySummary } from "../catalog/schemas";
import { useAction } from "../catalog/use-action";
import { FIRST_PAGE, LIST_PATH, OFFICIAL_SOURCE_PREFIX, PURPOSE_LABELS, TRAVEL_PURPOSES, type TravelPurpose, VISA_STALE_DAYS } from "./constants";
import { daysSince } from "./dates";
import { deleteVisa, useVisaCountries, useVisaRules, VISA_KEY, type VisaFilters } from "./queries";
import type { Visa } from "./schemas";
import { VisaFormPanel } from "./visa-form";

const NO_COUNTRIES: readonly CountrySummary[] = [];
const purposeLabel = (p: string): string => ((TRAVEL_PURPOSES as readonly string[]).includes(p) ? PURPOSE_LABELS[p as TravelPurpose] : p);
// Only https links are rendered as links (a stored value is data, never trusted as a URL scheme).
const isSafeLink = (url: string): boolean => url.startsWith(OFFICIAL_SOURCE_PREFIX);

function DeleteVisa({ visa, label, onDone, onClose }: { visa: Visa; label: string; onDone: (m: string) => void; onClose: () => void }): React.JSX.Element {
  const remove = useAction(
    () => deleteVisa(visa.id),
    VISA_KEY,
    () => `Aturan visa ${label} dihapus permanen.`,
    (message) => {
      onDone(message);
      onClose();
    },
  );
  return (
    <ConfirmBox
      title={`Hapus aturan visa ${label} secara permanen?`}
      description="Penghapusan ini permanen dan tidak bisa dibatalkan: data tidak disimpan sebagai arsip dan traveller tidak akan lagi melihat informasi visa untuk pasangan negara ini sampai dibuat ulang."
      confirmLabel="Ya, hapus permanen"
      pending={remove.pending}
      onConfirm={() => void remove.run()}
      onCancel={onClose}
    >
      <Feedback error={remove.error} notice={null} />
    </ConfirmBox>
  );
}

type Panel = { kind: "create" } | { kind: "edit"; row: Visa } | { kind: "delete"; row: Visa; label: string } | null;

export function VisaPage(): React.JSX.Element {
  const router = useRouter();
  const params = useSearchParams();
  const canWrite = useCan("visa.write");
  const [filters, setFilters] = useState<VisaFilters>(() => ({
    destination_country_id: params.get("destination_country_id") ?? "",
    nationality_country_id: params.get("nationality_country_id") ?? "",
  }));
  const [page, setPage] = useState(FIRST_PAGE);
  const [panel, setPanel] = useState<Panel>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const countries = useVisaCountries();
  const { data, error, refetch } = useVisaRules(filters, page);
  const names = countryNameMap(countries.data);
  const options = countryOptions(countries.data ?? NO_COUNTRIES);

  function applyFilter(next: VisaFilters): void {
    setFilters(next);
    setPage(FIRST_PAGE);
    const query = new URLSearchParams();
    if (next.destination_country_id !== "") query.set("destination_country_id", next.destination_country_id);
    if (next.nationality_country_id !== "") query.set("nationality_country_id", next.nationality_country_id);
    const qs = query.toString();
    router.replace(qs === "" ? LIST_PATH : `${LIST_PATH}?${qs}`);
  }

  const pairLabel = (v: Visa): string => `${names.get(v.nationality_country_id) ?? "?"} ke ${names.get(v.destination_country_id) ?? "?"}`;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Visa</h1>
      <p className="text-sm text-muted-foreground">Aturan visa dikelola admin dari sumber resmi. Urutan: yang paling lama diverifikasi tampil lebih dulu.</p>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-48">
          <SelectField id="visa-filter-destination" label="Filter negara tujuan" value={filters.destination_country_id} onChange={(v) => applyFilter({ ...filters, destination_country_id: v })} options={options} placeholder="Semua negara tujuan" />
        </div>
        <div className="min-w-48">
          <SelectField id="visa-filter-nationality" label="Filter kewarganegaraan" value={filters.nationality_country_id} onChange={(v) => applyFilter({ ...filters, nationality_country_id: v })} options={options} placeholder="Semua kewarganegaraan" />
        </div>
        {canWrite ? (
          <Button type="button" size="sm" disabled={!countries.data} onClick={() => setPanel({ kind: "create" })}>
            Tambah aturan visa
          </Button>
        ) : null}
      </div>
      {countries.error ? <ErrorState error={countries.error} onRetry={() => void countries.refetch()} /> : null}
      <Feedback error={null} notice={notice} />

      {panel?.kind === "create" ? (
        <VisaFormPanel countries={countries.data ?? NO_COUNTRIES} names={names} defaults={{ destination: filters.destination_country_id, nationality: filters.nationality_country_id }} onDone={setNotice} onClose={() => setPanel(null)} />
      ) : null}
      {panel?.kind === "edit" ? <VisaFormPanel key={panel.row.id} current={panel.row} countries={countries.data ?? NO_COUNTRIES} names={names} defaults={{ destination: "", nationality: "" }} onDone={setNotice} onClose={() => setPanel(null)} /> : null}
      {panel?.kind === "delete" ? <DeleteVisa key={panel.row.id} visa={panel.row} label={panel.label} onDone={setNotice} onClose={() => setPanel(null)} /> : null}

      {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
      {data ? (
        <DataTable<Visa>
          caption="Daftar aturan visa"
          rows={data.items}
          meta={data.meta}
          onPage={setPage}
          rowKey={(v) => v.id}
          emptyMessage="Belum ada aturan visa."
          columns={[
            { key: "nationality", header: "Kewarganegaraan", cell: (v) => names.get(v.nationality_country_id) ?? "-" },
            { key: "destination", header: "Negara tujuan", cell: (v) => names.get(v.destination_country_id) ?? "-" },
            { key: "purpose", header: "Tujuan", cell: (v) => purposeLabel(v.travel_purpose) },
            { key: "status", header: "Status visa", cell: (v) => (v.visa_required ? "Wajib visa" : "Bebas visa") },
            {
              key: "verified",
              header: "Terakhir diverifikasi",
              cell: (v) => {
                const days = daysSince(v.last_verified_at);
                const stale = days >= VISA_STALE_DAYS;
                return (
                  <div className={stale ? "rounded bg-amber-500/15 px-1.5 py-1" : undefined}>
                    <div>{v.last_verified_at}</div>
                    <div className="text-xs text-muted-foreground">{days} hari lalu</div>
                    {stale ? <div className="text-xs font-medium text-amber-700 dark:text-amber-400">Perlu diverifikasi ulang (lebih dari {VISA_STALE_DAYS} hari)</div> : null}
                  </div>
                );
              },
            },
            {
              key: "source",
              header: "Sumber resmi",
              cell: (v) =>
                isSafeLink(v.official_source_url) ? (
                  <a href={v.official_source_url} target="_blank" rel="noopener noreferrer" className="break-all text-primary underline">
                    Buka sumber
                  </a>
                ) : (
                  <span className="break-all text-destructive">Tautan tidak valid</span>
                ),
            },
            {
              key: "actions",
              header: "Aksi",
              cell: (v) =>
                canWrite ? (
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" size="sm" aria-label={`Ubah visa ${pairLabel(v)}`} onClick={() => setPanel({ kind: "edit", row: v })}>
                      Ubah
                    </Button>
                    <Button type="button" variant="destructive" size="sm" aria-label={`Hapus visa ${pairLabel(v)}`} onClick={() => setPanel({ kind: "delete", row: v, label: pairLabel(v) })}>
                      Hapus
                    </Button>
                  </div>
                ) : null,
            },
          ]}
        />
      ) : error ? null : (
        <p className="text-sm text-muted-foreground">Memuat aturan visa…</p>
      )}
    </div>
  );
}
