"use client";

import { SensitiveReveal } from "@/components/sensitive-reveal";

import { documentTypeLabel, formatWhen } from "./labels";
import { fetchGuideKyc } from "./queries";
import type { Kyc } from "./schemas";

function KycView({ kyc }: { kyc: Kyc }): React.JSX.Element {
  const { bank_account: bank } = kyc;
  return (
    <div className="flex flex-col gap-3 text-sm">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-muted-foreground">Email</dt>
        <dd className="break-all">{kyc.email}</dd>
        {kyc.verified_at ? (
          <>
            <dt className="text-muted-foreground">Diverifikasi</dt>
            <dd>{formatWhen(kyc.verified_at)}</dd>
          </>
        ) : null}
        {kyc.verified_by ? (
          <>
            <dt className="text-muted-foreground">Diverifikasi oleh (ID)</dt>
            <dd className="break-all">{kyc.verified_by}</dd>
          </>
        ) : null}
      </dl>
      <div>
        <h4 className="font-medium">Dokumen KYC</h4>
        {kyc.verification_documents.length === 0 ? (
          <p className="text-muted-foreground">Belum ada dokumen.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {kyc.verification_documents.map((doc) => (
              <li key={doc.id}>
                <a href={doc.url} target="_blank" rel="noopener noreferrer" className="text-primary underline">
                  Buka dokumen {documentTypeLabel(doc.type)} (tautan sementara)
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <h4 className="font-medium">Rekening</h4>
        {bank ? (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            <dt className="text-muted-foreground">Bank</dt>
            <dd>{bank.bank_name}</dd>
            <dt className="text-muted-foreground">Nomor rekening</dt>
            <dd>{bank.account_number}</dd>
            <dt className="text-muted-foreground">Atas nama</dt>
            <dd>{bank.account_holder}</dd>
            {bank.swift_code ? (
              <>
                <dt className="text-muted-foreground">Kode SWIFT</dt>
                <dd>{bank.swift_code}</dd>
              </>
            ) : null}
            {bank.country ? (
              <>
                <dt className="text-muted-foreground">Negara</dt>
                <dd>{bank.country}</dd>
              </>
            ) : null}
          </dl>
        ) : (
          <p className="text-muted-foreground">Rekening belum diisi.</p>
        )}
      </div>
    </div>
  );
}

// The only place that calls GET /admin/tourguides/{id}: on click, kept in component state only.
// resetKey = guide id, so switching guides never leaves another guide's documents on screen.
export function KycReveal({ guideId }: { guideId: string }): React.JSX.Element {
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-sm font-medium">Dokumen KYC dan rekening</h3>
      <p className="text-xs text-muted-foreground">Setiap pembukaan dicatat di audit log. Tautan dokumen berlaku sekitar 10 menit.</p>
      <SensitiveReveal
        label="Tampilkan dokumen KYC dan rekening"
        resetKey={guideId}
        load={async () => <KycView kyc={await fetchGuideKyc(guideId)} />}
      />
    </div>
  );
}
