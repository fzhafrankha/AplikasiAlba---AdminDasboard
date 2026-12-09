"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { DataTable } from "@/components/data-table";
import { ErrorState } from "@/components/error-state";
import { Money } from "@/components/money";

import { FIRST_PAGE } from "./constants";
import { parseFilters, type ScheduleFilters } from "./filters";
import { statusLabel, whenText } from "./labels";
import { ScheduleFiltersBar } from "./schedule-filters";
import { useSchedules } from "./queries";
import type { Schedule } from "./schemas";

export function SchedulesPage(): React.JSX.Element {
  const searchParams = useSearchParams();
  const [filters, setFilters] = useState<ScheduleFilters>(() => parseFilters(searchParams));
  const [page, setPage] = useState(FIRST_PAGE);
  const { data, error, refetch } = useSchedules(filters, page);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Jadwal Tour</h1>
      <ScheduleFiltersBar
        applied={filters}
        onApply={(next) => {
          setFilters(next);
          setPage(FIRST_PAGE);
        }}
      />

      {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}

      {data ? (
        <DataTable<Schedule>
          caption="Daftar jadwal tour"
          rows={data.items}
          meta={data.meta}
          onPage={setPage}
          rowKey={(s) => s.id}
          emptyMessage="Tidak ada jadwal tour."
          columns={[
            { key: "guide", header: "Tour guide", cell: (s) => s.guide?.name ?? "-" },
            {
              key: "title",
              header: "Judul",
              cell: (s) => (
                <Link href={`/schedules/${encodeURIComponent(s.id)}`} className="text-primary underline">
                  {s.title}
                </Link>
              ),
            },
            { key: "destination", header: "Destinasi", cell: (s) => s.destination_name },
            { key: "when", header: "Waktu (lokal destinasi)", cell: (s) => whenText(s) },
            { key: "seats", header: "Terisi / kapasitas", cell: (s) => `${s.booked_count} / ${s.capacity}` },
            { key: "price", header: "Harga", cell: (s) => <Money amount={s.price} currency={s.currency} /> },
            { key: "status", header: "Status", cell: (s) => statusLabel(s.status) },
          ]}
        />
      ) : error ? null : (
        <p className="text-sm text-muted-foreground">Memuat jadwal…</p>
      )}
    </div>
  );
}
