import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import type { ListMeta } from "@/lib/api-client";

export type Column<T> = {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  className?: string;
};

const DEFAULT_CAPTION = "Daftar data";
const DEFAULT_EMPTY = "Belum ada data.";

// Plain, server-paginated table. Page state lives with the caller (URL or component state).
// rowKey is required on purpose: cells can hold state (e.g. SensitiveReveal), and an index key would
// carry that state to a different record when rows reorder, refetch or change page. Pass a stable
// record id, never the index.
export function DataTable<T>({
  columns,
  rows,
  meta,
  onPage,
  caption = DEFAULT_CAPTION,
  emptyMessage = DEFAULT_EMPTY,
  rowKey,
}: {
  columns: Column<T>[];
  rows: T[];
  meta: ListMeta;
  onPage: (page: number) => void;
  caption?: string;
  emptyMessage?: string;
  rowKey: (row: T) => string;
}): React.JSX.Element {
  const totalPages = Math.max(1, Math.ceil(meta.total / Math.max(1, meta.per_page)));

  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead className="bg-muted/50 text-muted-foreground">
            <tr>
              {columns.map((col) => (
                <th key={col.key} scope="col" className={`px-3 py-2 font-medium ${col.className ?? ""}`.trim()}>
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-3 py-8 text-center text-muted-foreground">
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={rowKey(row)} className="border-t">
                  {columns.map((col) => (
                    <td key={col.key} className={`px-3 py-2 align-top ${col.className ?? ""}`.trim()}>
                      {col.cell(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <nav aria-label="Navigasi halaman" className="flex items-center justify-between gap-3 text-sm">
        <span className="text-muted-foreground">
          Halaman {meta.page} dari {totalPages} · {meta.total} data
        </span>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)}>
            Sebelumnya
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={meta.page >= totalPages} onClick={() => onPage(meta.page + 1)}>
            Berikutnya
          </Button>
        </div>
      </nav>
    </div>
  );
}
