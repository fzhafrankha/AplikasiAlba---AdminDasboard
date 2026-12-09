// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { type Column, DataTable } from "./data-table";
import { SensitiveReveal } from "./sensitive-reveal";

afterEach(cleanup);

type Row = { id: string; name: string };
const columns: Column<Row>[] = [
  { key: "id", header: "ID", cell: (r) => r.id },
  { key: "name", header: "Nama", cell: (r) => r.name },
];
const byId = (r: Row): string => r.id;
const rows: Row[] = [
  { id: "1", name: "Ayu" },
  { id: "2", name: "Budi" },
];

describe("<DataTable>", () => {
  it("renders an accessible table with caption, column scopes and rows", () => {
    render(
      <DataTable caption="Daftar pengguna" columns={columns} rows={rows} meta={{ page: 1, per_page: 20, total: 2 }} onPage={vi.fn()} rowKey={byId} />,
    );
    const table = screen.getByRole("table", { name: "Daftar pengguna" });
    const headers = within(table).getAllByRole("columnheader");
    expect(headers.map((h) => h.getAttribute("scope"))).toEqual(["col", "col"]);
    expect(within(table).getByText("Budi")).toBeTruthy();
  });

  it("shows the empty message when there are no rows", () => {
    render(
      <DataTable columns={columns} rows={[]} meta={{ page: 1, per_page: 20, total: 0 }} onPage={vi.fn()} rowKey={byId} emptyMessage="Belum ada pengguna" />,
    );
    expect(screen.getByText("Belum ada pengguna")).toBeTruthy();
  });

  it("paginates with meta: next/previous call onPage, bounds are disabled", async () => {
    const user = userEvent.setup();
    const onPage = vi.fn();
    const { rerender } = render(
      <DataTable columns={columns} rows={rows} meta={{ page: 1, per_page: 2, total: 5 }} onPage={onPage} rowKey={byId} />,
    );
    expect(screen.getByText(/Halaman 1 dari 3/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Sebelumnya" }) as HTMLButtonElement).disabled).toBe(true);
    await user.click(screen.getByRole("button", { name: "Berikutnya" }));
    expect(onPage).toHaveBeenCalledWith(2);

    rerender(<DataTable columns={columns} rows={rows} meta={{ page: 3, per_page: 2, total: 5 }} onPage={onPage} rowKey={byId} />);
    expect((screen.getByRole("button", { name: "Berikutnya" }) as HTMLButtonElement).disabled).toBe(true);
    await user.click(screen.getByRole("button", { name: "Sebelumnya" }));
    expect(onPage).toHaveBeenLastCalledWith(2);
  });

  it("keeps a revealed cell with its record when the rows are reordered (rowKey by id)", async () => {
    const user = userEvent.setup();
    const revealCols: Column<Row>[] = [
      { key: "name", header: "Nama", cell: (r) => r.name },
      {
        key: "acct",
        header: "Rekening",
        cell: (r) => <SensitiveReveal label={`Lihat ${r.name}`} load={() => Promise.resolve(<span>rek-{r.id}</span>)} />,
      },
    ];
    const meta = { page: 1, per_page: 20, total: 2 };
    const { rerender } = render(<DataTable columns={revealCols} rows={rows} meta={meta} onPage={vi.fn()} rowKey={byId} />);
    await user.click(screen.getByRole("button", { name: "Lihat Ayu" }));
    await screen.findByText("rek-1");

    // a refetch puts another record first
    rerender(<DataTable columns={revealCols} rows={[rows[1]!, rows[0]!]} meta={meta} onPage={vi.fn()} rowKey={byId} />);
    const ayuRow = screen.getByText("Ayu").closest("tr")!;
    const budiRow = screen.getByText("Budi").closest("tr")!;
    expect(within(ayuRow).getByText("rek-1")).toBeTruthy();
    expect(within(budiRow).queryByText("rek-1")).toBeNull();
    expect(within(budiRow).getByRole("button", { name: "Lihat Budi" })).toBeTruthy();
  });
});
