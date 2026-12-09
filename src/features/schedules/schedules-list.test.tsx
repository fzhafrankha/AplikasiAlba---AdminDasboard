// @vitest-environment jsdom
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fail, callsTo, renderWithClient, routeFetch } from "../guides/test-utils";

let searchParams = new URLSearchParams();
vi.mock("next/navigation", () => ({ useSearchParams: () => searchParams, useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));

import { SchedulesPage } from "./schedules-page";
import { SCHED_DRAFT, SCHED_PUB, SCHED_USD } from "./test-fixtures";

const LIST = "/api/bff/admin/tour-schedules";
let rows: unknown[];
let listResponse: (() => Response) | null;

function mount(): void {
  routeFetch((key) => {
    if (!key.startsWith(`GET ${LIST}?`)) return undefined;
    return listResponse?.() ?? Response.json({ success: true, data: rows, meta: { page: 1, per_page: 20, total: rows.length } });
  });
  renderWithClient(<SchedulesPage />);
}

beforeEach(() => {
  searchParams = new URLSearchParams();
  rows = [SCHED_PUB, SCHED_DRAFT, SCHED_USD];
  listResponse = null;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("schedules list", () => {
  it("requests with no filters by default", async () => {
    mount();
    await screen.findByText("Tokyo City Tour");
    expect(callsTo(`GET ${LIST}?`)).toEqual([`GET ${LIST}?page=1&per_page=20`]);
  });

  it("reads every filter from the URL", async () => {
    searchParams = new URLSearchParams("status=published&destination_id=d-1&tourguide_id=g-1&date=2026-12-20&upcoming=true");
    mount();
    await screen.findByText("Tokyo City Tour");
    expect(callsTo(`GET ${LIST}?`)).toEqual([
      `GET ${LIST}?status=published&destination_id=d-1&tourguide_id=g-1&date=2026-12-20&upcoming=true&page=1&per_page=20`,
    ]);
    expect((screen.getByLabelText("Status") as HTMLSelectElement).value).toBe("published");
    expect((screen.getByLabelText("Hanya yang akan datang") as HTMLInputElement).checked).toBe(true);
  });

  it("ignores an unknown status, a malformed date and upcoming other than true", async () => {
    searchParams = new URLSearchParams("status=bogus&date=tomorrow&upcoming=1");
    mount();
    await screen.findByText("Tokyo City Tour");
    expect(callsTo(`GET ${LIST}?`)).toEqual([`GET ${LIST}?page=1&per_page=20`]);
  });

  it("applies filters from the form with one new request", async () => {
    mount();
    await screen.findByText("Tokyo City Tour");
    await userEvent.selectOptions(screen.getByLabelText("Status"), "draft");
    await userEvent.click(screen.getByRole("button", { name: "Terapkan" }));
    await waitFor(() => expect(callsTo(`GET ${LIST}?`).length).toBe(2));
    expect(callsTo(`GET ${LIST}?`)[1]).toBe(`GET ${LIST}?status=draft&page=1&per_page=20`);
  });

  it("shows guide, title link, local time with the API timezone (no conversion), seats, price per currency and status", async () => {
    mount();
    const table = await screen.findByRole("table", { name: "Daftar jadwal tour" });
    const row = within(table).getByText("Tokyo City Tour").closest("tr") as HTMLElement;
    expect(within(row).getByText("Alex Tanaka")).toBeTruthy();
    expect(within(row).getByRole("link", { name: "Tokyo City Tour" }).getAttribute("href")).toBe(`/schedules/${SCHED_PUB.id}`);
    expect(within(row).getByText("2026-12-20 09:00-17:00 (Asia/Tokyo)")).toBeTruthy();
    expect(within(row).getByText("1 / 3")).toBeTruthy();
    expect(within(row).getByText("Rp 1.500.000")).toBeTruthy();
    expect(within(row).getByText("Dipublikasikan")).toBeTruthy();
    expect(within(table).getByText("USD 250,50")).toBeTruthy();
    expect(within(table).getByText("2026-12-21 09:00-17:00 (America/New_York)")).toBeTruthy();
    expect(within(table).getByText("Draft")).toBeTruthy();
  });

  it.each([[503, "BACKEND_UNAVAILABLE", "Server tidak dapat dihubungi"], [429, "RATE_LIMITED", "Terlalu banyak"]])(
    "%i shows an alert with one request (no retry loop); Coba lagi sends exactly one more",
    async (status, code, text) => {
      listResponse = () => fail(status, code);
      mount();
      expect((await screen.findByRole("alert")).textContent).toContain(text);
      await new Promise((r) => setTimeout(r, 50));
      expect(callsTo(`GET ${LIST}?`).length).toBe(1);
      listResponse = null;
      await userEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
      await screen.findByText("Tokyo City Tour");
      expect(callsTo(`GET ${LIST}?`).length).toBe(2);
    },
  );
});
