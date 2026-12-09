"use client";

import { useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";

import { DataTable } from "@/components/data-table";
import { ErrorState } from "@/components/error-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { DocumentDetailPanel } from "./document-detail-panel";
import { type DocumentFilters, parseDocumentFilters } from "./filters";
import { DOCUMENT_STATUS_LABELS, DOCUMENT_TYPE_LABELS, formatWhen, labelFor } from "./labels";
import { useDocuments } from "./queries";
import { type Document, DOCUMENT_STATUSES } from "./schemas";

const FIRST_PAGE = 1;
const SHORT_ID_LENGTH = 8;

export function DocumentsPage(): React.JSX.Element {
  const searchParams = useSearchParams();
  const [draft, setDraft] = useState<DocumentFilters>(() => parseDocumentFilters(searchParams));
  const [applied, setApplied] = useState<DocumentFilters>(draft);
  const [page, setPage] = useState(FIRST_PAGE);
  const [selectedDoc, setSelectedDoc] = useState<Document | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const { data, error, refetch } = useDocuments(applied, page);

  // Prefer the freshest row; keep the clicked snapshot when a refetch no longer lists it.
  const fresh = selectedDoc ? data?.items.find((d) => d.id === selectedDoc.id) : undefined;
  const selected = fresh ?? selectedDoc;

  function onSubmit(event: FormEvent): void {
    event.preventDefault();
    const clean = parseDocumentFilters(new URLSearchParams({ status: draft.status, traveller_id: draft.traveller_id }));
    if (clean.traveller_id !== draft.traveller_id.trim()) return setFormError("ID traveller tidak valid.");
    setFormError(null);
    setApplied(clean);
    setPage(FIRST_PAGE);
    setSelectedDoc(null);
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Dokumen</h1>
      <form aria-label="Filter dokumen" onSubmit={onSubmit} noValidate className="grid gap-3 sm:grid-cols-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="document-status">Status</Label>
          <select
            id="document-status"
            value={draft.status}
            onChange={(e) => setDraft((d) => ({ ...d, status: e.target.value }))}
            className="h-8 rounded-lg border border-input bg-background px-2 text-sm"
          >
            <option value="">Semua</option>
            {DOCUMENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {labelFor(DOCUMENT_STATUS_LABELS, s)}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="document-traveller">ID traveller</Label>
          <Input
            id="document-traveller"
            value={draft.traveller_id}
            onChange={(e) => setDraft((d) => ({ ...d, traveller_id: e.target.value }))}
            autoComplete="off"
          />
        </div>
        <div className="flex items-end">
          <Button type="submit">Terapkan</Button>
        </div>
      </form>
      {formError ? (
        <p role="alert" className="text-sm text-destructive">
          {formError}
        </p>
      ) : null}

      {notice ? (
        <p role="status" className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
          {notice}
        </p>
      ) : null}
      {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}

      {data ? (
        <DataTable<Document>
          caption="Daftar dokumen"
          rows={data.items}
          meta={data.meta}
          onPage={(p) => {
            setPage(p);
            setSelectedDoc(null);
          }}
          rowKey={(d) => d.id}
          emptyMessage="Tidak ada dokumen."
          columns={[
            { key: "created", header: "Diunggah", cell: (d) => formatWhen(d.created_at) },
            { key: "type", header: "Jenis", cell: (d) => labelFor(DOCUMENT_TYPE_LABELS, d.type) },
            { key: "status", header: "Status", cell: (d) => labelFor(DOCUMENT_STATUS_LABELS, d.status) },
            { key: "file", header: "Tipe file", cell: (d) => d.content_type ?? "-" },
            { key: "id", header: "ID", cell: (d) => <span title={d.id}>{d.id.slice(0, SHORT_ID_LENGTH)}</span> },
            {
              key: "actions",
              header: "Aksi",
              cell: (d) => (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={`Detail dokumen ${d.id}`}
                  onClick={() => {
                    setNotice(null);
                    setSelectedDoc(d);
                  }}
                >
                  Detail
                </Button>
              ),
            },
          ]}
        />
      ) : error ? null : (
        <p className="text-sm text-muted-foreground">Memuat dokumen…</p>
      )}

      {selected ? (
        <DocumentDetailPanel
          key={selected.id}
          document={selected}
          missingFromList={data !== undefined && !fresh}
          onClose={() => setSelectedDoc(null)}
          onReviewed={() => {
            setSelectedDoc(null);
            setNotice("Keputusan tersimpan.");
          }}
        />
      ) : null}
    </div>
  );
}
