"use client";

import { ErrorState } from "@/components/error-state";
import { Money } from "@/components/money";
import { useCan } from "@/lib/permissions";

import { CreatePayoutAction } from "./create-payout-action";
import { shortId } from "./labels";
import { useAvailableBalances } from "./queries";

// One row per guide per currency, exactly as the backend returns them: never a combined total.
export function AvailableBalances({ onNotice }: { onNotice: (message: string) => void }): React.JSX.Element {
  const canWrite = useCan("payouts.write");
  const { data, error, refetch } = useAvailableBalances();

  return (
    <section aria-labelledby="available-heading" className="flex flex-col gap-3">
      <h2 id="available-heading" className="text-base font-semibold">
        Saldo tersedia
      </h2>
      {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
      {data ? (
        data.length === 0 ? (
          <p className="text-sm text-muted-foreground">Tidak ada saldo yang tersedia.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Saldo tersedia</caption>
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">Guide</th>
                  <th scope="col" className="px-3 py-2 font-medium">Mata uang</th>
                  <th scope="col" className="px-3 py-2 font-medium">Saldo</th>
                  <th scope="col" className="px-3 py-2 font-medium">Jumlah pendapatan</th>
                  {canWrite ? <th scope="col" className="px-3 py-2 font-medium">Aksi</th> : null}
                </tr>
              </thead>
              <tbody>
                {data.map((b) => (
                  <tr key={`${b.tourguide_id}:${b.currency}`} className="border-t">
                    <td className="px-3 py-2 align-top" title={b.tourguide_id}>
                      {b.guide_name || shortId(b.tourguide_id)}
                    </td>
                    <td className="px-3 py-2 align-top">{b.currency}</td>
                    <td className="px-3 py-2 align-top"><Money amount={b.amount} currency={b.currency} /></td>
                    <td className="px-3 py-2 align-top">{b.earnings_count}</td>
                    {canWrite ? (
                      <td className="px-3 py-2 align-top">
                        <CreatePayoutAction balance={b} onDone={onNotice} />
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : error ? null : (
        <p className="text-sm text-muted-foreground">Memuat saldo…</p>
      )}
    </section>
  );
}
