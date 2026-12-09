"use client";

import { useMemo, useState } from "react";

import { DataTable } from "@/components/data-table";
import { ErrorState } from "@/components/error-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { publicConfig } from "@/config/public";

import { CountryFormPanel } from "./country-form";
import { FIRST_PAGE } from "./constants";
import { Feedback } from "./feedback";
import { useCountries, useCountry } from "./queries";
import type { CountrySummary } from "./schemas";

function matches(c: CountrySummary, query: string): boolean {
  const q = query.trim().toLowerCase();
  return q === "" || c.name.toLowerCase().includes(q) || c.iso_code.toLowerCase() === q || c.iso2.toLowerCase() === q;
}

function EditCountry({ id, onDone, onClose }: { id: string; onDone: (m: string) => void; onClose: () => void }): React.JSX.Element {
  const { data, error, refetch } = useCountry(id);
  if (data) return <CountryFormPanel key={data.id} current={data} onDone={onDone} onClose={onClose} />;
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  return <p className="text-sm text-muted-foreground">Memuat negara…</p>;
}

type Panel = { kind: "create" } | { kind: "edit"; id: string } | null;

export function CountriesTab(): React.JSX.Element {
  const { data, error, refetch } = useCountries();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(FIRST_PAGE);
  const [panel, setPanel] = useState<Panel>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // GET /countries is not paginated; the table pages the filtered array locally.
  const filtered = useMemo(() => (data ?? []).filter((c) => matches(c, search)), [data, search]);
  const perPage = publicConfig.pageSize;
  const lastPage = Math.max(1, Math.ceil(filtered.length / perPage));
  const current = Math.min(page, lastPage);
  const rows = filtered.slice((current - 1) * perPage, current * perPage);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-0 flex-col gap-1.5">
          <Label htmlFor="country-search">Cari negara</Label>
          <Input
            id="country-search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(FIRST_PAGE);
            }}
            placeholder="Nama atau kode ISO"
            autoComplete="off"
          />
        </div>
        <Button type="button" size="sm" onClick={() => setPanel({ kind: "create" })}>
          Tambah negara
        </Button>
      </div>
      <Feedback error={null} notice={notice} />

      {panel?.kind === "create" ? <CountryFormPanel onDone={setNotice} onClose={() => setPanel(null)} /> : null}
      {panel?.kind === "edit" ? <EditCountry key={panel.id} id={panel.id} onDone={setNotice} onClose={() => setPanel(null)} /> : null}

      {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
      {data ? (
        <DataTable<CountrySummary>
          caption="Daftar negara"
          rows={rows}
          meta={{ page: current, per_page: perPage, total: filtered.length }}
          onPage={setPage}
          rowKey={(c) => c.id}
          emptyMessage="Tidak ada negara yang cocok."
          columns={[
            { key: "name", header: "Nama", cell: (c) => c.name },
            { key: "iso", header: "Kode ISO", cell: (c) => `${c.iso_code} / ${c.iso2}` },
            {
              key: "actions",
              header: "Aksi",
              cell: (c) => (
                <Button type="button" variant="outline" size="sm" aria-label={`Ubah ${c.name}`} onClick={() => setPanel({ kind: "edit", id: c.id })}>
                  Ubah
                </Button>
              ),
            },
          ]}
        />
      ) : error ? null : (
        <p className="text-sm text-muted-foreground">Memuat negara…</p>
      )}
      <p className="text-xs text-muted-foreground">Negara tidak bisa dihapus dari dashboard.</p>
    </div>
  );
}
