// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { messageFor } from "@/lib/errors";

let searchParams = new URLSearchParams();
const replace = vi.fn();
vi.mock("next/navigation", () => ({ useSearchParams: () => searchParams, useRouter: () => ({ replace, push: vi.fn() }) }));
let allowed = new Set<string>(["visa.read", "visa.write"]);
vi.mock("@/lib/permissions", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/permissions")>()),
  useCan: (...perms: string[]) => perms.every((p) => allowed.has(p)),
}));

import { bodyOf, callsTo, fail, fetchMock, holdWrites, ok, renderWithClient, routeFetch } from "../catalog/test-utils";
import { COUNTRIES, FRESH_RULE, IDN, JPN, OLD_RULE, PER } from "./test-fixtures";
import { VisaPage } from "./visa-page";

const BFF = "/api/bff";
const LIST = `${BFF}/admin/visa-requirements`;
const NOW = new Date("2026-12-09T10:00:00Z");

let rules: unknown[];
let overrides: Record<string, () => Response>;

function mount(query = ""): void {
  searchParams = new URLSearchParams(query);
  routeFetch((key) => {
    const hook = overrides[key];
    if (hook) return hook();
    if (key === `GET ${BFF}/countries`) return ok(COUNTRIES);
    if (key.startsWith(`GET ${LIST}?`)) return Response.json({ success: true, data: rules, meta: { page: 1, per_page: 20, total: rules.length } });
    if (key === `POST ${LIST}`) return ok(OLD_RULE, 201);
    if (key.startsWith(`PATCH ${LIST}/`)) return ok(OLD_RULE);
    if (key.startsWith(`DELETE ${LIST}/`)) return ok({ deleted: true });
    return undefined;
  });
  renderWithClient(<VisaPage />);
}

const writes = (): string[] => fetchMock.mock.calls.map(([url, init]) => `${init?.method ?? "GET"} ${String(url)}`).filter((k) => !k.startsWith("GET "));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  rules = [OLD_RULE, FRESH_RULE];
  overrides = {};
  allowed = new Set(["visa.read", "visa.write"]);
  replace.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function openCreate(): Promise<void> {
  mount();
  await screen.findByRole("table", { name: "Daftar aturan visa" });
  await userEvent.click(screen.getByRole("button", { name: "Tambah aturan visa" }));
}
async function fillCreate(): Promise<void> {
  await userEvent.selectOptions(await screen.findByLabelText("Negara tujuan"), PER.id);
  await userEvent.selectOptions(screen.getByLabelText("Kewarganegaraan"), IDN.id);
  await userEvent.selectOptions(screen.getByLabelText("Status visa"), "true");
  await userEvent.type(screen.getByLabelText("Sumber resmi (https://)"), "https://www.rree.example.gob.pe/visa");
}

describe("visa list", () => {
  it("shows country names with ISO codes, purpose, status and keeps the backend order (oldest verified first)", async () => {
    mount();
    const table = await screen.findByRole("table", { name: "Daftar aturan visa" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(2);
    expect(within(rows[0] as HTMLElement).getByText("Indonesia (IDN)")).toBeTruthy();
    expect(within(rows[0] as HTMLElement).getByText("Japan (JPN)")).toBeTruthy();
    expect(within(rows[0] as HTMLElement).getByText("Wajib visa")).toBeTruthy();
    expect(within(rows[0] as HTMLElement).getByText("2026-05-01")).toBeTruthy();
    expect(within(rows[1] as HTMLElement).getByText("Bisnis")).toBeTruthy();
    expect(within(rows[1] as HTMLElement).getByText("Bebas visa")).toBeTruthy();
    expect(callsTo(`GET ${LIST}?`)).toEqual([`GET ${LIST}?page=1&per_page=20`]);
  });

  it("highlights rules older than the stale threshold (UTC days) and not fresh ones", async () => {
    rules = [
      { ...OLD_RULE, id: "r180", last_verified_at: "2026-06-12" }, // exactly 180 days before 2026-12-09
      { ...OLD_RULE, id: "r179", last_verified_at: "2026-06-13" },
      { ...OLD_RULE, id: "r0", last_verified_at: "2026-12-09" },
    ];
    mount();
    const table = await screen.findByRole("table", { name: "Daftar aturan visa" });
    const [r180, r179, r0] = within(table).getAllByRole("row").slice(1) as HTMLElement[];
    expect(within(r180 as HTMLElement).getByText("180 hari lalu")).toBeTruthy();
    expect(within(r180 as HTMLElement).getByText(/Perlu diverifikasi ulang/)).toBeTruthy();
    expect(within(r179 as HTMLElement).getByText("179 hari lalu")).toBeTruthy();
    expect(within(r179 as HTMLElement).queryByText(/Perlu diverifikasi ulang/)).toBeNull();
    expect(within(r0 as HTMLElement).getByText("0 hari lalu")).toBeTruthy();
  });

  it("reads both filters from the URL and writes them back when changed", async () => {
    mount(`destination_country_id=${JPN.id}&nationality_country_id=${IDN.id}`);
    await screen.findByRole("table", { name: "Daftar aturan visa" });
    expect(callsTo(`GET ${LIST}?`)[0]).toBe(`GET ${LIST}?destination_country_id=${JPN.id}&nationality_country_id=${IDN.id}&page=1&per_page=20`);
    await waitFor(() => expect((screen.getByLabelText("Filter negara tujuan") as HTMLSelectElement).value).toBe(JPN.id));
    await userEvent.selectOptions(screen.getByLabelText("Filter kewarganegaraan"), "");
    expect(replace).toHaveBeenCalledWith(`/visa?destination_country_id=${JPN.id}`);
    await waitFor(() => expect(callsTo(`GET ${LIST}?`).pop()).toBe(`GET ${LIST}?destination_country_id=${JPN.id}&page=1&per_page=20`));
  });

  it("renders a non-https stored URL as plain text, never as a link", async () => {
    rules = [{ ...OLD_RULE, official_source_url: "javascript:alert(1)" }];
    mount();
    const table = await screen.findByRole("table", { name: "Daftar aturan visa" });
    expect(within(table).queryByRole("link")).toBeNull();
    expect(within(table).getByText("Tautan tidak valid")).toBeTruthy();
  });

  it("valid https source opens in a new tab with noopener", async () => {
    mount();
    const links = await screen.findAllByRole("link", { name: "Buka sumber" });
    expect(links[0]?.getAttribute("href")).toBe(OLD_RULE.official_source_url);
    expect(links[0]?.getAttribute("rel")).toContain("noopener");
  });

  it.each([
    [503, "BACKEND_UNAVAILABLE", "Server tidak dapat dihubungi"],
    [429, "RATE_LIMITED", "Terlalu banyak"],
  ])("%i shows an alert with a single request (no retry loop)", async (status, code, text) => {
    overrides[`GET ${LIST}?page=1&per_page=20`] = () => fail(status, code);
    mount();
    expect((await screen.findByRole("alert")).textContent).toContain(text);
    await new Promise((r) => setTimeout(r, 50));
    expect(callsTo(`GET ${LIST}?`)).toHaveLength(1);
  });

  it("a user with visa.read only sees the list but no create, edit or delete", async () => {
    allowed = new Set(["visa.read"]);
    mount();
    await screen.findByRole("table", { name: "Daftar aturan visa" });
    expect(screen.queryByRole("button", { name: "Tambah aturan visa" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Ubah/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Hapus/ })).toBeNull();
  });
});

describe("create", () => {
  it("an http:// source is rejected before any request", async () => {
    await openCreate();
    await fillCreate();
    const url = screen.getByLabelText("Sumber resmi (https://)");
    await userEvent.clear(url);
    await userEvent.type(url, "http://www.rree.example.gob.pe/visa");
    await userEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect((await screen.findByRole("alert")).textContent).toContain("https://");
    expect(writes()).toEqual([]);
  });

  it("a last_verified_at of tomorrow (UTC) is rejected before any request", async () => {
    await openCreate();
    await fillCreate();
    fireEvent.change(screen.getByLabelText("Terakhir diverifikasi"), { target: { value: "2026-12-10" } });
    await userEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect((await screen.findByRole("alert")).textContent).toContain("masa depan");
    expect(writes()).toEqual([]);
  });

  it("defaults the verification date to today (UTC) and limits the date input to it", async () => {
    await openCreate();
    const input = (await screen.findByLabelText("Terakhir diverifikasi")) as HTMLInputElement;
    expect(input.value).toBe("2026-12-09");
    expect(input.max).toBe("2026-12-09");
  });

  it("requires the countries and a visa status", async () => {
    await openCreate();
    await userEvent.click(await screen.findByRole("button", { name: "Simpan" }));
    expect((await screen.findByRole("alert")).textContent).toContain("negara tujuan");
    expect(writes()).toEqual([]);
  });

  it("sends the exact body once on a double click, with tourism default and the verification date", async () => {
    await openCreate();
    await fillCreate();
    const release = holdWrites();
    await userEvent.dblClick(screen.getByRole("button", { name: "Simpan" }));
    release();
    await screen.findByText("Aturan visa ditambahkan.");
    expect(writes()).toEqual([`POST ${LIST}`]);
    expect(bodyOf(`POST ${LIST}`)).toEqual({
      destination_country_id: PER.id,
      nationality_country_id: IDN.id,
      visa_required: true,
      travel_purpose: "tourism",
      official_source_url: "https://www.rree.example.gob.pe/visa",
      last_verified_at: "2026-12-09",
    });
  });

  it("VISA_REQUIREMENT_EXISTS (409) is shown and the form stays open", async () => {
    overrides[`POST ${LIST}`] = () => fail(409, "VISA_REQUIREMENT_EXISTS");
    await openCreate();
    await fillCreate();
    await userEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect((await screen.findByRole("alert")).textContent).toContain(messageFor("VISA_REQUIREMENT_EXISTS", ""));
    expect(screen.getByRole("form", { name: "Tambah aturan visa" })).toBeTruthy();
  });

  it("a backend OFFICIAL_SOURCE_REQUIRED (422) is mapped too", async () => {
    overrides[`POST ${LIST}`] = () => fail(422, "OFFICIAL_SOURCE_REQUIRED");
    await openCreate();
    await fillCreate();
    await userEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect((await screen.findByRole("alert")).textContent).toContain(messageFor("OFFICIAL_SOURCE_REQUIRED", ""));
  });
});

describe("edit", () => {
  it("prefills the current date, sends only changed fields PLUS last_verified_at, and cannot change the pair", async () => {
    mount();
    await screen.findByRole("table", { name: "Daftar aturan visa" });
    await userEvent.click(screen.getByRole("button", { name: "Ubah visa Indonesia (IDN) ke Japan (JPN)" }));
    const fees = await screen.findByLabelText("Biaya");
    expect((screen.getByLabelText("Terakhir diverifikasi") as HTMLInputElement).value).toBe("2026-05-01");
    expect(screen.queryByLabelText("Negara tujuan")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Tidak ada perubahan");
    expect(writes()).toEqual([]);
    await userEvent.clear(fees);
    await userEvent.type(fees, "USD 60");
    await userEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await screen.findByText("Aturan visa diperbarui.");
    expect(bodyOf(`PATCH ${LIST}/${OLD_RULE.id}`)).toEqual({ fees: "USD 60", last_verified_at: "2026-05-01" });
  });

  it("'Verifikasi hari ini' alone is a valid edit", async () => {
    mount();
    await screen.findByRole("table", { name: "Daftar aturan visa" });
    await userEvent.click(screen.getByRole("button", { name: "Ubah visa Indonesia (IDN) ke Japan (JPN)" }));
    await userEvent.click(await screen.findByRole("button", { name: "Verifikasi hari ini" }));
    await userEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await screen.findByText("Aturan visa diperbarui.");
    expect(bodyOf(`PATCH ${LIST}/${OLD_RULE.id}`)).toEqual({ last_verified_at: "2026-12-09" });
  });

  it("http:// on edit is rejected before any request", async () => {
    mount();
    await screen.findByRole("table", { name: "Daftar aturan visa" });
    await userEvent.click(screen.getByRole("button", { name: "Ubah visa Indonesia (IDN) ke Japan (JPN)" }));
    const url = await screen.findByLabelText("Sumber resmi (https://)");
    await userEvent.clear(url);
    await userEvent.type(url, "http://insecure.example");
    await userEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect((await screen.findByRole("alert")).textContent).toContain("https://");
    expect(writes()).toEqual([]);
  });
});

describe("delete (hard)", () => {
  it("asks for explicit permanent confirmation; Batal sends nothing; confirmed double click sends one DELETE", async () => {
    mount();
    await screen.findByRole("table", { name: "Daftar aturan visa" });
    await userEvent.click(screen.getByRole("button", { name: "Hapus visa Indonesia (IDN) ke Japan (JPN)" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("permanen");
    expect(writes()).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Batal" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(writes()).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Hapus visa Indonesia (IDN) ke Japan (JPN)" }));
    const release = holdWrites();
    await userEvent.dblClick(screen.getByRole("button", { name: "Ya, hapus permanen" }));
    release();
    await screen.findByText(/dihapus permanen/);
    expect(writes()).toEqual([`DELETE ${LIST}/${OLD_RULE.id}`]);
  });
});
