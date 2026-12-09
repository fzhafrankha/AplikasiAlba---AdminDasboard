"use client";

import { ErrorState } from "@/components/error-state";
import { Money } from "@/components/money";

import { BOOKING_STATUS_LABELS, formatDateTime, labelFor } from "./labels";
import { useUserActivity } from "./queries";

const TH = "px-3 py-2 font-medium";
const TD = "px-3 py-2 align-top";

// Last login, recent bookings and the user's recent audit trail. Own query/error state so a failure
// here never hides the account itself.
export function ActivityPanel({ userId }: { userId: string }): React.JSX.Element {
  const { data, error, refetch } = useUserActivity(userId);
  return (
    <section aria-label="Aktivitas" className="flex min-w-0 flex-col gap-4">
      <h2 className="text-base font-medium">Aktivitas</h2>
      {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
      {data ? (
        <>
          <p className="text-sm">
            Login terakhir: {data.last_login_at === null ? "belum pernah login" : formatDateTime(data.last_login_at)}
          </p>
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-medium">Booking terbaru</h3>
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Booking terbaru pengguna</caption>
                <thead className="bg-muted/50 text-muted-foreground">
                  <tr>
                    <th scope="col" className={TH}>Booking</th>
                    <th scope="col" className={TH}>Status</th>
                    <th scope="col" className={TH}>Peserta</th>
                    <th scope="col" className={TH}>Total</th>
                    <th scope="col" className={TH}>Dibuat</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recent_bookings.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">Belum ada booking.</td>
                    </tr>
                  ) : (
                    data.recent_bookings.map((b) => (
                      <tr key={b.id} className="border-t">
                        <td className={TD}>{b.schedule?.title ?? b.id}</td>
                        <td className={TD}>{labelFor(BOOKING_STATUS_LABELS, b.status)}</td>
                        <td className={TD}>{b.participant_count}</td>
                        <td className={TD}>
                          <Money amount={b.total_price} currency={b.currency} />
                        </td>
                        <td className={TD}>{formatDateTime(b.created_at)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-medium">Jejak aktivitas</h3>
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Jejak aktivitas pengguna</caption>
                <thead className="bg-muted/50 text-muted-foreground">
                  <tr>
                    <th scope="col" className={TH}>Aksi</th>
                    <th scope="col" className={TH}>Target</th>
                    <th scope="col" className={TH}>IP</th>
                    <th scope="col" className={TH}>Waktu</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recent_activity.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-3 py-6 text-center text-muted-foreground">Belum ada aktivitas.</td>
                    </tr>
                  ) : (
                    data.recent_activity.map((log) => (
                      <tr key={log.id} className="border-t">
                        <td className={TD}>{log.action}</td>
                        <td className={TD}>{log.target_type ?? "-"}</td>
                        <td className={TD}>{log.ip ?? "-"}</td>
                        <td className={TD}>{formatDateTime(log.created_at)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : error ? null : (
        <p role="status" className="text-sm text-muted-foreground">Memuat aktivitas…</p>
      )}
    </section>
  );
}
