"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { DataTable } from "@/components/data-table";
import { ErrorState } from "@/components/error-state";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

import { FIRST_PAGE, VERIFICATION_STATUSES, type VerificationStatus } from "./constants";
import { GuidePanel } from "./guide-panel";
import { formatPercent, statusLabel, VERIFICATION_LABELS } from "./labels";
import { useGuides } from "./queries";
import { type Guide, parseVerificationStatus } from "./schemas";

export function GuidesPage(): React.JSX.Element {
  const searchParams = useSearchParams();
  const [status, setStatus] = useState<VerificationStatus | "">(() => parseVerificationStatus(searchParams.get("verification_status")));
  const [page, setPage] = useState(FIRST_PAGE);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const { data, error, refetch } = useGuides(status, page);

  const selected = data?.items.find((g) => g.id === selectedId);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Tour Guide</h1>
      <div className="flex flex-col gap-1.5 sm:max-w-xs">
        <Label htmlFor="guide-status">Status verifikasi</Label>
        <select
          id="guide-status"
          value={status}
          onChange={(e) => {
            setStatus(parseVerificationStatus(e.target.value));
            setPage(FIRST_PAGE);
            setSelectedId(null);
          }}
          className="h-8 rounded-lg border border-input bg-background px-2 text-sm"
        >
          <option value="">Semua</option>
          {VERIFICATION_STATUSES.map((s) => (
            <option key={s} value={s}>
              {VERIFICATION_LABELS[s]}
            </option>
          ))}
        </select>
      </div>

      {notice ? (
        <p role="status" className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
          {notice}
        </p>
      ) : null}
      {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}

      {data ? (
        <DataTable<Guide>
          caption="Daftar tour guide"
          rows={data.items}
          meta={data.meta}
          onPage={(p) => {
            setPage(p);
            setSelectedId(null);
          }}
          rowKey={(g) => g.id}
          emptyMessage="Tidak ada tour guide."
          columns={[
            { key: "name", header: "Nama", cell: (g) => g.name },
            { key: "status", header: "Verifikasi", cell: (g) => statusLabel(g.verification_status) },
            { key: "rating", header: "Rating", cell: (g) => `${g.rating_avg} (${g.rating_count})` },
            { key: "commission", header: "Komisi", cell: (g) => (g.commission_rate === null ? "Default" : formatPercent(g.commission_rate)) },
            { key: "bank", header: "Rekening", cell: (g) => g.bank_account_masked ?? "-" },
            {
              key: "actions",
              header: "Aksi",
              cell: (g) => (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={`Detail ${g.name}`}
                  onClick={() => {
                    setNotice(null);
                    setSelectedId(g.id);
                  }}
                >
                  Detail
                </Button>
              ),
            },
          ]}
        />
      ) : error ? null : (
        <p className="text-sm text-muted-foreground">Memuat tour guide…</p>
      )}

      {selected ? <GuidePanel key={selected.id} guide={selected} onClose={() => setSelectedId(null)} onDone={setNotice} /> : null}
    </div>
  );
}
