"use client";

import { SensitiveReveal } from "@/components/sensitive-reveal";
import { Button } from "@/components/ui/button";
import { useCan } from "@/lib/permissions";

import { DocumentFileView } from "./document-file";
import { DOCUMENT_STATUS_LABELS, DOCUMENT_TYPE_LABELS, formatWhen, labelFor, VERIFIED_BY_LABELS } from "./labels";
import { STALE_FILTER_MESSAGE } from "./messages";
import { fetchDocumentFile } from "./queries";
import { ReviewForm } from "./review-form";
import type { Document } from "./schemas";

function Row({ label, children }: { label: string; children: React.ReactNode }): React.JSX.Element {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  );
}

// Master-detail panel built from the list row (there is no unaudited single-document endpoint).
// The file is behind SensitiveReveal: GET /admin/documents/{id} runs only on click and is audited
// by the backend each time. Mount with key={document.id}; resetKey keeps A's file away from B.
export function DocumentDetailPanel({
  document: doc,
  missingFromList = false,
  onClose,
  onReviewed,
}: {
  document: Document;
  // The latest list no longer contains this document (e.g. its status changed under the filter).
  missingFromList?: boolean;
  onClose: () => void;
  onReviewed: () => void;
}): React.JSX.Element {
  const canReview = useCan("documents.review");
  return (
    <section aria-label={`Detail dokumen ${doc.id}`} className="flex flex-col gap-4 rounded-lg border p-4">
      <div className="flex items-start justify-between gap-3">
        <h2 className="break-all text-base font-semibold">Dokumen {doc.id}</h2>
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          Tutup
        </Button>
      </div>
      {missingFromList ? (
        <p className="rounded-lg border border-primary/30 bg-primary/5 p-2 text-sm">{STALE_FILTER_MESSAGE}</p>
      ) : null}
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <Row label="Jenis">{labelFor(DOCUMENT_TYPE_LABELS, doc.type)}</Row>
        <Row label="Status">{labelFor(DOCUMENT_STATUS_LABELS, doc.status)}</Row>
        <Row label="Diunggah">{formatWhen(doc.created_at)}</Row>
        <Row label="Tipe file">{doc.content_type ?? "-"}</Row>
        {doc.trip_id ? <Row label="Trip">{doc.trip_id}</Row> : null}
        {doc.verified_by ? <Row label="Ditinjau oleh">{labelFor(VERIFIED_BY_LABELS, doc.verified_by)}</Row> : null}
        {doc.verified_at ? <Row label="Ditinjau pada">{formatWhen(doc.verified_at)}</Row> : null}
        {doc.rejection_reason ? <Row label="Alasan penolakan">{doc.rejection_reason}</Row> : null}
      </dl>

      <div className="flex flex-col gap-1">
        <h3 className="text-sm font-medium">File dokumen</h3>
        <p className="text-xs text-muted-foreground">Dokumen identitas bersifat sensitif. Setiap pembukaan file dicatat di audit.</p>
        <SensitiveReveal
          label="Tampilkan dokumen"
          resetKey={doc.id}
          load={async () => <DocumentFileView file={await fetchDocumentFile(doc.id)} fallbackType={doc.content_type} />}
        />
      </div>

      {canReview ? <ReviewForm documentId={doc.id} onDone={onReviewed} /> : null}
    </section>
  );
}
