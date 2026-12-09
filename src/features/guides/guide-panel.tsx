"use client";

import { Money } from "@/components/money";
import { Button } from "@/components/ui/button";
import { useCan } from "@/lib/permissions";

import { CommissionForm } from "./commission-form";
import { KycReveal } from "./kyc-reveal";
import { formatPercent, statusLabel } from "./labels";
import type { Guide } from "./schemas";
import { VerifyForm } from "./verify-form";

// Master-detail panel for one guide. The summary comes from the list row; the KYC (audited, sensitive)
// is behind a click. Mount with key={guide.id}.
export function GuidePanel({
  guide,
  onClose,
  onDone,
}: {
  guide: Guide;
  onClose: () => void;
  onDone: (message: string) => void;
}): React.JSX.Element {
  const canVerify = useCan("guides.verify");
  const canCommission = useCan("guides.commission");

  return (
    <section aria-label={`Detail tour guide ${guide.name}`} className="flex min-w-0 flex-col gap-4 rounded-lg border p-4">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-base font-semibold">{guide.name}</h2>
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          Tutup
        </Button>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted-foreground">Status verifikasi</dt>
        <dd>{statusLabel(guide.verification_status)}</dd>
        {guide.verification_note ? (
          <>
            <dt className="text-muted-foreground">Catatan review</dt>
            <dd className="break-words">{guide.verification_note}</dd>
          </>
        ) : null}
        <dt className="text-muted-foreground">Rating</dt>
        <dd>
          {guide.rating_avg} ({guide.rating_count} ulasan)
        </dd>
        <dt className="text-muted-foreground">Pengalaman</dt>
        <dd>{guide.experience_years === null ? "-" : `${guide.experience_years} tahun`}</dd>
        <dt className="text-muted-foreground">Bahasa</dt>
        <dd>{guide.languages.length > 0 ? guide.languages.join(", ") : "-"}</dd>
        <dt className="text-muted-foreground">Tarif dasar per hari</dt>
        <dd>{guide.base_price_per_day === null ? "-" : <Money amount={guide.base_price_per_day} currency={guide.currency} />}</dd>
        <dt className="text-muted-foreground">Komisi</dt>
        <dd>{guide.commission_rate === null ? "Default platform" : formatPercent(guide.commission_rate)}</dd>
        <dt className="text-muted-foreground">Rekening (disamarkan)</dt>
        <dd className="break-words">{guide.bank_account_masked ?? "Belum diisi"}</dd>
      </dl>
      {guide.bio ? <p className="text-sm text-muted-foreground">{guide.bio}</p> : null}

      <KycReveal guideId={guide.id} />
      {canVerify ? <VerifyForm guide={guide} onDone={onDone} /> : null}
      {canCommission ? <CommissionForm key={`${guide.id}:${guide.commission_rate ?? ""}`} guide={guide} onDone={onDone} /> : null}
    </section>
  );
}
