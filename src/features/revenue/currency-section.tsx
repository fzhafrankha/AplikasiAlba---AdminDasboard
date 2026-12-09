import { type Column } from "@/components/data-table";
import { Money } from "@/components/money";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

import { CARD_FIELDS, REVENUE_ROW_LIMIT } from "./labels";
import type { CurrencyRevenue, GuideRevenue, TourRevenue } from "./schemas";

const EMPTY_TRUNCATED = `Tidak ada baris untuk mata uang ini dalam ${REVENUE_ROW_LIMIT} teratas; daftar dipotong oleh sistem.`;

function SimpleTable<T>({
  caption, columns, rows, rowKey, truncated,
}: { caption: string; columns: Column<T>[]; rows: T[]; rowKey: (row: T) => string; truncated: boolean }): React.JSX.Element {
  return (
    <div className="flex flex-col gap-1">
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-left text-sm">
          <caption className="p-2 text-left text-xs font-medium text-muted-foreground">{caption}</caption>
          <thead className="bg-muted/50 text-muted-foreground">
            <tr>
              {columns.map((c) => (
                <th key={c.key} scope="col" className={`px-3 py-2 font-medium ${c.className ?? ""}`.trim()}>{c.header}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={columns.length} className="px-3 py-4 text-center text-muted-foreground">{truncated ? EMPTY_TRUNCATED : "Belum ada data."}</td></tr>
            ) : (
              rows.map((row) => (
                <tr key={rowKey(row)} className="border-t">
                  {columns.map((c) => <td key={c.key} className={`px-3 py-2 align-top ${c.className ?? ""}`.trim()}>{c.cell(row)}</td>)}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {truncated ? (
        <p className="text-xs text-muted-foreground">Menampilkan {REVENUE_ROW_LIMIT} teratas berdasarkan pendapatan (semua mata uang); data lain tidak ditampilkan.</p>
      ) : null}
    </div>
  );
}

// Everything for one currency lives in one section; nothing here is summed with another currency.
export function CurrencySection({
  summary, tours, guides, toursTruncated, guidesTruncated,
}: { summary: CurrencyRevenue; tours: TourRevenue[]; guides: GuideRevenue[]; toursTruncated: boolean; guidesTruncated: boolean }): React.JSX.Element {
  const { currency } = summary;
  const money = (amount: string): React.JSX.Element => <Money amount={amount} currency={currency} />;
  return (
    <section aria-label={`Pendapatan ${currency}`} className="flex flex-col gap-3">
      <Card size="sm">
        <CardHeader><CardTitle>{currency}</CardTitle></CardHeader>
        <CardContent>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
            {CARD_FIELDS.map(({ key, label }) => (
              <div key={key} className="flex items-baseline justify-between gap-3">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="font-medium">{money(summary[key])}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <SimpleTable
          caption={`Per tour (${currency})`}
          rows={tours}
          truncated={toursTruncated}
          rowKey={(r) => r.tour_schedule_id}
          columns={[
            { key: "title", header: "Tour", cell: (r) => r.title },
            { key: "revenue", header: "Pendapatan", cell: (r) => money(r.revenue), className: "text-right" },
            { key: "commission", header: "Komisi", cell: (r) => money(r.commission), className: "text-right" },
          ]}
        />
        <SimpleTable
          caption={`Per tour guide (${currency})`}
          rows={guides}
          truncated={guidesTruncated}
          rowKey={(r) => r.tourguide_id}
          columns={[
            { key: "guide", header: "ID tour guide", cell: (r) => <span className="break-all font-mono text-xs">{r.tourguide_id}</span> },
            { key: "revenue", header: "Pendapatan", cell: (r) => money(r.revenue), className: "text-right" },
            { key: "payout", header: "Payout", cell: (r) => money(r.payout), className: "text-right" },
            { key: "commission", header: "Komisi", cell: (r) => money(r.commission), className: "text-right" },
          ]}
        />
      </div>
    </section>
  );
}
