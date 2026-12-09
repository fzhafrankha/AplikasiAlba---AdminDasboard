"use client";

import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";

import { ErrorState } from "@/components/error-state";
import { Money } from "@/components/money";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { type Permission, useCan } from "@/lib/permissions";

import { ActivityCard } from "./activity-card";
import { BOOKING_STATUS_LABELS, labelFor, ROLE_LABELS } from "./labels";
import { ACTIVITY_KEY, OVERVIEW_KEY, useOverview } from "./queries";
import type { CurrencyRevenue, Overview } from "./schemas";

// Queue cards deep-link to the list pages (which honour the query string). No permission, no link.
const QUEUES: readonly {
  field: keyof Pick<
    Overview,
    "payments_awaiting_verification" | "refunds_to_transfer" | "pending_guide_verifications" | "open_support_chats"
  >;
  label: string;
  href: string;
  permission: Permission;
}[] = [
  { field: "payments_awaiting_verification", label: "Pembayaran menunggu verifikasi", href: "/payments?status=submitted", permission: "payments.read" },
  { field: "refunds_to_transfer", label: "Refund perlu ditransfer", href: "/refunds?status=pending", permission: "refunds.write" },
  { field: "pending_guide_verifications", label: "Verifikasi pemandu tertunda", href: "/guides?verification_status=pending", permission: "guides.read" },
  { field: "open_support_chats", label: "Chat dukungan belum dibalas", href: "/support?unanswered=true", permission: "support.chat" },
];

const REVENUE_ROWS: readonly { key: Exclude<keyof CurrencyRevenue, "currency">; label: string }[] = [
  { key: "total_revenue", label: "Total pendapatan" },
  { key: "paid", label: "Dibayar" },
  { key: "pending", label: "Tertunda" },
  { key: "refunded", label: "Dikembalikan" },
  { key: "total_commission", label: "Komisi" },
  { key: "guide_payouts", label: "Payout pemandu" },
];

function QueueCard({ label, count, href, permission }: { label: string; count: number; href: string; permission: Permission }): React.JSX.Element {
  const canOpen = useCan(permission);
  const body = (
    <>
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-2xl font-semibold tabular-nums">{count}</span>
    </>
  );
  const box = "flex flex-col gap-1 rounded-xl p-4 ring-1 ring-foreground/10";
  return canOpen ? (
    <Link href={href} className={`${box} hover:bg-muted focus-visible:ring-ring`}>
      {body}
    </Link>
  ) : (
    <div className={box}>{body}</div>
  );
}

function CountList({ title, counts, labels }: { title: string; counts: Record<string, number>; labels: Readonly<Record<string, string>> }): React.JSX.Element {
  const entries = Object.entries(counts);
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">Belum ada data</p>
        ) : (
          <dl className="flex flex-col gap-1">
            {entries.map(([key, count]) => (
              <div key={key} className="flex items-baseline justify-between gap-3">
                <dt className="text-muted-foreground">{labelFor(labels, key)}</dt>
                <dd className="font-medium tabular-nums">{count}</dd>
              </div>
            ))}
          </dl>
        )}
      </CardContent>
    </Card>
  );
}

// One block per currency: amounts of different currencies are never added together.
function RevenueCard({ revenue }: { revenue: CurrencyRevenue[] }): React.JSX.Element {
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>Pendapatan bulan ini</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {revenue.length === 0 ? (
          <p className="text-sm text-muted-foreground">Belum ada pendapatan bulan ini</p>
        ) : (
          revenue.map((row) => (
            <section key={row.currency} aria-label={`Pendapatan ${row.currency}`}>
              <h3 className="mb-1 text-xs font-medium text-muted-foreground">{row.currency}</h3>
              <dl className="flex flex-col gap-1">
                {REVENUE_ROWS.map(({ key, label }) => (
                  <div key={key} className="flex items-baseline justify-between gap-3">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="font-medium"><Money amount={row[key]} currency={row.currency} /></dd>
                  </div>
                ))}
              </dl>
            </section>
          ))
        )}
      </CardContent>
    </Card>
  );
}

export function OverviewPage(): React.JSX.Element {
  const { data, error, refetch } = useOverview();
  const queryClient = useQueryClient();
  // Scoped to this page's own queries, not every query in the app.
  const fetching = useIsFetching({ queryKey: OVERVIEW_KEY }) + useIsFetching({ queryKey: ACTIVITY_KEY }) > 0;

  const reload = (): void => {
    void queryClient.invalidateQueries({ queryKey: OVERVIEW_KEY });
    void queryClient.invalidateQueries({ queryKey: ACTIVITY_KEY });
  };

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Ringkasan</h1>
        <Button type="button" variant="outline" size="sm" onClick={reload} disabled={fetching}>
          Muat ulang
        </Button>
      </div>

      {/* Data first: a failed poll keeps the last good data and shows a banner above it. */}
      {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
      {data ? (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {QUEUES.map(({ field, label, href, permission }) => (
              <QueueCard key={field} label={label} count={data[field]} href={href} permission={permission} />
            ))}
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            <RevenueCard revenue={data.revenue_this_month} />
            <CountList title="Booking hari ini" counts={data.bookings_today} labels={BOOKING_STATUS_LABELS} />
            <CountList title="Booking per status" counts={data.bookings_by_status} labels={BOOKING_STATUS_LABELS} />
            <CountList title="Pengguna per peran" counts={data.users_by_role} labels={ROLE_LABELS} />
          </div>
        </>
      ) : error ? null : (
        <p role="status" className="text-sm text-muted-foreground">Memuat ringkasan…</p>
      )}
      <ActivityCard />
    </section>
  );
}
