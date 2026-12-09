// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api";

import { SensitiveReveal } from "./sensitive-reveal";

afterEach(cleanup);

describe("<SensitiveReveal>", () => {
  it("does not call load on render, calls it once on click, and shows the data", async () => {
    const user = userEvent.setup();
    const load = vi.fn(() => Promise.resolve(<p>NIK 3201</p>));
    render(<SensitiveReveal label="Tampilkan NIK" load={load} />);
    expect(load).not.toHaveBeenCalled();
    expect(screen.queryByText("NIK 3201")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Tampilkan NIK" }));
    await screen.findByText("NIK 3201");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("a double click loads once", async () => {
    const user = userEvent.setup();
    const load = vi.fn(() => new Promise<React.ReactNode>((r) => setTimeout(() => r("data"), 20)));
    render(<SensitiveReveal label="Lihat" load={load} />);
    await user.dblClick(screen.getByRole("button", { name: "Lihat" }));
    await screen.findByText("data");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("after unmount and remount the old data is gone and load is not called again", async () => {
    const user = userEvent.setup();
    const load = vi.fn(() => Promise.resolve(<p>rahasia</p>));
    const first = render(<SensitiveReveal label="Lihat" load={load} />);
    await user.click(screen.getByRole("button", { name: "Lihat" }));
    await screen.findByText("rahasia");
    first.unmount();

    render(<SensitiveReveal label="Lihat" load={load} />);
    expect(screen.queryByText("rahasia")).toBeNull();
    expect(screen.getByRole("button", { name: "Lihat" })).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("'Sembunyikan' clears the displayed data", async () => {
    const user = userEvent.setup();
    render(<SensitiveReveal label="Lihat" load={() => Promise.resolve(<p>rahasia</p>)} />);
    await user.click(screen.getByRole("button", { name: "Lihat" }));
    await screen.findByText("rahasia");
    await user.click(screen.getByRole("button", { name: "Sembunyikan" }));
    expect(screen.queryByText("rahasia")).toBeNull();
    expect(screen.getByRole("button", { name: "Lihat" })).toBeTruthy();
  });

  it("shows a loading state while loading", async () => {
    const user = userEvent.setup();
    let release!: (n: React.ReactNode) => void;
    render(
      <SensitiveReveal
        label="Lihat"
        load={() => new Promise<React.ReactNode>((r) => { release = r; })}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Lihat" }));
    expect(screen.getByText("Memuat…")).toBeTruthy();
    release(<p>selesai</p>);
    await screen.findByText("selesai");
    expect(screen.queryByText("Memuat…")).toBeNull();
  });

  it("shows an inline error when load rejects, keeps nothing, and can retry", async () => {
    const user = userEvent.setup();
    const load = vi
      .fn<() => Promise<React.ReactNode>>()
      .mockRejectedValueOnce(new ApiError(404, "DOCUMENT_NOT_FOUND", "x"))
      .mockResolvedValueOnce(<p>berhasil</p>);
    render(<SensitiveReveal label="Lihat" load={load} />);
    await user.click(screen.getByRole("button", { name: "Lihat" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Dokumen tidak ditemukan");
    expect(screen.queryByText("berhasil")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Coba lagi" }));
    await screen.findByText("berhasil");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("never writes to the react-query cache", async () => {
    const user = userEvent.setup();
    const client = new QueryClient();
    render(
      <QueryClientProvider client={client}>
        <SensitiveReveal label="Lihat" load={() => Promise.resolve(<p>rahasia</p>)} />
      </QueryClientProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Lihat" }));
    await screen.findByText("rahasia");
    expect(client.getQueryCache().getAll()).toHaveLength(0);
  });

  it("resetKey change hides the data of the previous record and does not reload until clicked", async () => {
    const user = userEvent.setup();
    const load = vi.fn(() => Promise.resolve(<p>rekening A</p>));
    const { rerender } = render(<SensitiveReveal label="Lihat" load={load} resetKey="A" />);
    await user.click(screen.getByRole("button", { name: "Lihat" }));
    await screen.findByText("rekening A");

    rerender(<SensitiveReveal label="Lihat" load={load} resetKey="B" />);
    expect(screen.queryByText("rekening A")).toBeNull();
    expect(screen.getByRole("button", { name: "Lihat" })).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(1);

    // switching back must not resurrect the old data either
    rerender(<SensitiveReveal label="Lihat" load={load} resetKey="A" />);
    expect(screen.queryByText("rekening A")).toBeNull();
  });

  it("a load that resolves after resetKey changed is discarded", async () => {
    const user = userEvent.setup();
    let release!: (n: React.ReactNode) => void;
    const load = vi.fn(() => new Promise<React.ReactNode>((r) => { release = r; }));
    const { rerender } = render(<SensitiveReveal label="Lihat" load={load} resetKey="A" />);
    await user.click(screen.getByRole("button", { name: "Lihat" }));
    expect(screen.getByText("Memuat…")).toBeTruthy();

    rerender(<SensitiveReveal label="Lihat" load={load} resetKey="B" />);
    expect(screen.getByRole("button", { name: "Lihat" })).toBeTruthy(); // not stuck on "Memuat…"
    await act(async () => {
      release(<p>rekening A</p>);
      await Promise.resolve();
    });
    expect(screen.queryByText("rekening A")).toBeNull();
    expect(screen.getByRole("button", { name: "Lihat" })).toBeTruthy();
  });
});
