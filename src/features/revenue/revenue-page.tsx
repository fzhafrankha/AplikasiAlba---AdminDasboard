"use client";

import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo } from "react";

import { ErrorState } from "@/components/error-state";
import { groupByCurrency } from "@/lib/money";

import { CurrencySection } from "./currency-section";
import { isValid, readFilters, type RevenueFilters, toQueryString, validateFilters } from "./filters";
import { REVENUE_ROW_LIMIT } from "./labels";
import { REVENUE_KEY, useRevenue } from "./queries";
import { RevenueFilterForm } from "./revenue-filters";

// "2026-12-01" -> "1 Des 2026" (UTC so the calendar day never shifts with the browser timezone).
function formatDay(iso: string): string {
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
}

export function RevenuePage(): React.JSX.Element {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();

  const search = params.toString();
  const applied: RevenueFilters = useMemo(() => readFilters(new URLSearchParams(search)), [search]);
  const valid = isValid(validateFilters(applied));
  const { data, error, refetch } = useRevenue(applied, valid);
  const fetching = useIsFetching({ queryKey: REVENUE_KEY }) > 0;

  const apply = (next: RevenueFilters): void => router.replace(`${pathname}?${toQueryString(next)}`, { scroll: false });

  const tours = useMemo(() => groupByCurrency(data?.by_tour ?? []), [data]);
  const guides = useMemo(() => groupByCurrency(data?.by_tour_guide ?? []), [data]);

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Pendapatan</h1>
      {/* key: remount from the URL whenever it changes, so the draft never drifts from what is applied */}
      <RevenueFilterForm
        key={search}
        initial={applied}
        onApply={apply}
        onReload={() => void queryClient.invalidateQueries({ queryKey: REVENUE_KEY })}
        busy={fetching}
      />
      {valid ? (
        <p className="text-sm text-muted-foreground">
          Periode: {formatDay(applied.from)} sampai {formatDay(applied.to)}
        </p>
      ) : null}

      {/* Data first: a failed reload keeps the last good data under a banner. */}
      {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
      {data ? (
        data.by_currency.length === 0 ? (
          <p className="rounded-lg border p-6 text-center text-sm text-muted-foreground">Belum ada pembayaran pada periode ini.</p>
        ) : (
          // Rows only exist for currencies that also have a by_currency row (same filtered payments).
          data.by_currency.map((summary) => (
            <CurrencySection
              key={summary.currency}
              summary={summary}
              tours={tours[summary.currency] ?? []}
              guides={guides[summary.currency] ?? []}
              toursTruncated={data.by_tour.length >= REVENUE_ROW_LIMIT}
              guidesTruncated={data.by_tour_guide.length >= REVENUE_ROW_LIMIT}
            />
          ))
        )
      ) : valid && !error ? (
        <p role="status" className="text-sm text-muted-foreground">Memuat pendapatan…</p>
      ) : null}
    </section>
  );
}
