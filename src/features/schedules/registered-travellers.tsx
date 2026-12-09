"use client";

import { DataTable } from "@/components/data-table";
import { ErrorState } from "@/components/error-state";

import { bookingStatusLabel } from "./labels";
import { useRegistered } from "./queries";

// Renders exactly what GET .../registered-travellers returns: display name, headcount, status.
export function RegisteredTravellers({ scheduleId }: { scheduleId: string }): React.JSX.Element {
  const { data, error, refetch } = useRegistered(scheduleId);
  return (
    <section aria-label="Peserta terdaftar" className="flex flex-col gap-2">
      <h2 className="text-base font-semibold">Peserta terdaftar</h2>
      {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
      {data ? (
        <>
          <p className="text-sm text-muted-foreground">Total peserta: {data.total_people} (belum termasuk yang menunggu verifikasi pembayaran)</p>
          <DataTable
            caption="Peserta terdaftar"
            rows={data.bookings}
            meta={{ page: 1, per_page: Math.max(1, data.bookings.length), total: data.bookings.length }}
            onPage={() => undefined}
            rowKey={(b) => b.booking_id}
            emptyMessage="Belum ada peserta terdaftar."
            columns={[
              { key: "name", header: "Nama", cell: (b) => b.traveller_display_name },
              { key: "count", header: "Jumlah peserta", cell: (b) => b.participant_count },
              { key: "status", header: "Status booking", cell: (b) => bookingStatusLabel(b.status) },
            ]}
          />
        </>
      ) : error ? null : (
        <p className="text-sm text-muted-foreground">Memuat peserta…</p>
      )}
    </section>
  );
}
