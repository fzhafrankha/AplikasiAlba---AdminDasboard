"use client";

import { ErrorState } from "@/components/error-state";
import { useCan } from "@/lib/permissions";

import { useSettings } from "./queries";
import { CommissionForm, CurrenciesForm, HoldHoursForm, RefundPolicyForm } from "./settings-forms";

export function SettingsPage(): React.JSX.Element {
  const canWrite = useCan("settings.write");
  const { data, error, refetch } = useSettings();

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Pengaturan</h1>
      {!canWrite ? <p className="text-sm text-muted-foreground">Anda hanya dapat melihat pengaturan. Mengubahnya butuh izin settings.write.</p> : null}
      {/* Data first: a failed refetch keeps the loaded values under a banner. */}
      {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
      {data ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <CommissionForm value={data.commission_rate_default} canWrite={canWrite} />
          <HoldHoursForm value={data.booking_hold_hours} canWrite={canWrite} />
          <RefundPolicyForm value={data.refund_policy} canWrite={canWrite} />
          <CurrenciesForm value={data.supported_currencies} canWrite={canWrite} />
        </div>
      ) : error ? null : (
        <p role="status" className="text-sm text-muted-foreground">Memuat pengaturan…</p>
      )}
    </section>
  );
}
