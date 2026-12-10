// @vitest-environment jsdom
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { messageFor } from "@/lib/errors";

let searchParams = new URLSearchParams();
vi.mock("next/navigation", () => ({ useSearchParams: () => searchParams, useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));

import { CatalogPage } from "./catalog-page";
import { catalogPhotoUrl } from "./photo-upload";
import {
  COUNTRIES, JAPAN, JAPAN_DETAIL, KYOTO, PERU, PHOTO_KEY, PRESIGN, SENSOJI, SENSOJI_DETAIL, TOKYO, TOKYO_DETAIL, UENO, UENO_DETAIL,
} from "./test-fixtures";
import { bodyOf, callsTo, fail, fetchMock, holdWrites, ok, renderWithClient, routeFetch, slow } from "./test-utils";

const BFF = "/api/bff";
const png = (size = 4, type = "image/png"): File => new File([new Uint8Array(size)], "evil.exe.png", { type });

let destinations: unknown[];
let places: unknown[];
let place: unknown;
let overrides: Record<string, () => Response | Promise<Response>>;

function serve(): void {
  routeFetch((key, init) => {
    const hook = overrides[key];
    if (hook) return hook();
    if (key === `GET ${BFF}/countries`) return ok(COUNTRIES);
    if (key === `GET ${BFF}/countries/${JAPAN.id}`) return ok(JAPAN_DETAIL);
    if (key.startsWith(`GET ${BFF}/destinations?`)) return Response.json({ success: true, data: destinations, meta: { page: 1, per_page: 20, total: destinations.length } });
    if (key === `GET ${BFF}/destinations/${TOKYO.id}`) return ok(TOKYO_DETAIL);
    if (key.startsWith(`GET ${BFF}/destinations/${TOKYO.id}/tourist-places`)) return Response.json({ success: true, data: places, meta: { page: 1, per_page: 20, total: places.length } });
    if (key.startsWith(`GET ${BFF}/tourist-places/`)) return ok(place);
    if (key === `POST ${BFF}/admin/countries`) return ok(JAPAN_DETAIL, 201);
    if (key.startsWith(`PATCH ${BFF}/admin/`)) return ok(key.includes("countries") ? JAPAN_DETAIL : key.includes("destinations") ? TOKYO_DETAIL : SENSOJI_DETAIL);
    if (key === `POST ${BFF}/admin/destinations`) return ok(TOKYO_DETAIL, 201);
    if (key === `POST ${BFF}/admin/tourist-places`) return ok(SENSOJI_DETAIL, 201);
    if (key.startsWith(`DELETE ${BFF}/admin/`)) return ok({ deleted: true });
    if (key.startsWith(`PUT ${BFF}/admin/tourist-places/`)) {
      // Like the backend: the stored source follows the slot count; today's crowd block can still be "unavailable".
      const slots = (JSON.parse(String(init?.body)) as { patterns: unknown[] }).patterns.length;
      return ok({ ...SENSOJI_DETAIL, crowd_source: slots > 0 ? "estimated" : "unavailable" });
    }
    if (key === `POST ${BFF}/uploads/presign`) return ok(PRESIGN, 201);
    if (key.startsWith(`PUT ${PRESIGN.upload_url.split("?")[0]}`)) return new Response(null, { status: 200 });
    return undefined;
  });
}

function mount(query = ""): void {
  searchParams = new URLSearchParams(query);
  serve();
  renderWithClient(<CatalogPage />);
}

beforeEach(() => {
  destinations = [TOKYO, KYOTO];
  places = [SENSOJI, UENO];
  place = SENSOJI_DETAIL;
  overrides = {};
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// "Sumber data saat ini: <strong>...</strong>" (the warning note also contains <strong>Perkiraan</strong>).
const sourceShown = (label: string): Promise<void> => waitFor(() => expect(screen.getByText(/Sumber data saat ini/).textContent).toContain(label));
const writes = (): string[] => fetchMock.mock.calls.map(([url, init]) => `${init?.method ?? "GET"} ${String(url)}`).filter((k) => !k.startsWith("GET "));

describe("countries tab", () => {
  it("lists the unpaginated countries array with ISO codes and filters locally", async () => {
    mount();
    const table = await screen.findByRole("table", { name: "Daftar negara" });
    expect(within(table).getByText("JPN / JP")).toBeTruthy();
    expect(within(table).getByText("Peru")).toBeTruthy();
    await userEvent.type(screen.getByLabelText("Cari negara"), "per");
    expect(within(table).queryByText("Japan")).toBeNull();
    expect(callsTo(`GET ${BFF}/countries`).filter((k) => k.endsWith("/countries"))).toHaveLength(1);
  });

  it("has no delete action for countries", async () => {
    mount();
    await screen.findByRole("table", { name: "Daftar negara" });
    expect(screen.queryByRole("button", { name: /hapus/i })).toBeNull();
  });

  it("create validates required fields and ISO format before any request", async () => {
    mount();
    await screen.findByRole("table", { name: "Daftar negara" });
    await userEvent.click(screen.getByRole("button", { name: "Tambah negara" }));
    await userEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Nama negara wajib");
    await userEvent.type(screen.getByLabelText("Nama negara"), "Chile");
    await userEvent.type(screen.getByLabelText("Kode ISO (3 huruf)"), "CH");
    await userEvent.type(screen.getByLabelText("Kode ISO2 (2 huruf)"), "CL");
    await userEvent.type(screen.getByLabelText("Mata uang (kode 3 huruf)"), "clp");
    await userEvent.type(screen.getByLabelText("Zona waktu (IANA)"), "America/Santiago");
    await userEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect((await screen.findByRole("alert")).textContent).toContain("3 huruf");
    expect(writes()).toEqual([]);
  });

  it("create sends only the filled fields, uppercases ISO codes, and a double click sends exactly one POST", async () => {
    mount();
    await screen.findByRole("table", { name: "Daftar negara" });
    await userEvent.click(screen.getByRole("button", { name: "Tambah negara" }));
    await userEvent.type(screen.getByLabelText("Nama negara"), "Chile");
    await userEvent.type(screen.getByLabelText("Kode ISO (3 huruf)"), "chl");
    await userEvent.type(screen.getByLabelText("Kode ISO2 (2 huruf)"), "cl");
    await userEvent.type(screen.getByLabelText("Mata uang (kode 3 huruf)"), "clp");
    await userEvent.type(screen.getByLabelText("Zona waktu (IANA)"), "America/Santiago");
    const release = holdWrites();
    await userEvent.dblClick(screen.getByRole("button", { name: "Simpan" }));
    release();
    await screen.findByText("Negara ditambahkan.");
    expect(writes()).toEqual([`POST ${BFF}/admin/countries`]);
    expect(bodyOf(`POST ${BFF}/admin/countries`)).toEqual({ name: "Chile", iso_code: "CHL", iso2: "CL", currency: "CLP", timezone: "America/Santiago" });
  });

  it("create without currency or timezone is refused before any request", async () => {
    mount();
    await screen.findByRole("table", { name: "Daftar negara" });
    await userEvent.click(screen.getByRole("button", { name: "Tambah negara" }));
    await userEvent.type(screen.getByLabelText("Nama negara"), "Chile");
    await userEvent.type(screen.getByLabelText("Kode ISO (3 huruf)"), "CHL");
    await userEvent.type(screen.getByLabelText("Kode ISO2 (2 huruf)"), "CL");
    await userEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Mata uang wajib");
    await userEvent.type(screen.getByLabelText("Mata uang (kode 3 huruf)"), "CLP");
    await userEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Zona waktu wajib"));
    expect(writes()).toEqual([]);
  });

  it("clearing the timezone of an existing country on edit is refused before any request", async () => {
    mount();
    await screen.findByRole("table", { name: "Daftar negara" });
    await userEvent.click(screen.getByRole("button", { name: "Ubah Japan" }));
    const tz = await screen.findByLabelText("Zona waktu (IANA)");
    await userEvent.clear(tz);
    await userEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Zona waktu wajib");
    expect(writes()).toEqual([]);
  });

  it("COUNTRY_EXISTS (409) shows the mapped message and keeps the form open", async () => {
    overrides[`POST ${BFF}/admin/countries`] = () => fail(409, "COUNTRY_EXISTS");
    mount();
    await screen.findByRole("table", { name: "Daftar negara" });
    await userEvent.click(screen.getByRole("button", { name: "Tambah negara" }));
    await userEvent.type(screen.getByLabelText("Nama negara"), "Japan");
    await userEvent.type(screen.getByLabelText("Kode ISO (3 huruf)"), "JPN");
    await userEvent.type(screen.getByLabelText("Kode ISO2 (2 huruf)"), "JP");
    await userEvent.type(screen.getByLabelText("Mata uang (kode 3 huruf)"), "clp");
    await userEvent.type(screen.getByLabelText("Zona waktu (IANA)"), "America/Santiago");
    await userEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect((await screen.findByRole("alert")).textContent).toContain(messageFor("COUNTRY_EXISTS", ""));
    expect(screen.getByRole("form", { name: "Tambah negara" })).toBeTruthy();
  });

  it("edit loads the detail and PATCHes only the changed fields", async () => {
    mount();
    await screen.findByRole("table", { name: "Daftar negara" });
    await userEvent.click(screen.getByRole("button", { name: "Ubah Japan" }));
    const climate = await screen.findByLabelText("Iklim");
    expect((screen.getByLabelText("Nama negara") as HTMLInputElement).value).toBe("Japan");
    await userEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Tidak ada perubahan");
    expect(writes()).toEqual([]);
    await userEvent.type(climate, "Four seasons");
    await userEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await screen.findByText("Negara diperbarui.");
    expect(bodyOf(`PATCH ${BFF}/admin/countries/${JAPAN.id}`)).toEqual({ climate_info: "Four seasons" });
  });

  it.each([
    [503, "Server tidak dapat dihubungi"],
    [429, "Terlalu banyak"],
  ])("%i on the list shows an alert, no retry loop, and Coba lagi sends one more request", async (status, text) => {
    overrides[`GET ${BFF}/countries`] = () => fail(status, status === 429 ? "RATE_LIMITED" : "BACKEND_UNAVAILABLE");
    mount();
    expect((await screen.findByRole("alert")).textContent).toContain(text);
    await new Promise((r) => setTimeout(r, 50));
    expect(callsTo(`GET ${BFF}/countries`).filter((k) => k.endsWith("/countries"))).toHaveLength(1);
    delete overrides[`GET ${BFF}/countries`];
    await userEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
    await screen.findByRole("table", { name: "Daftar negara" });
    expect(callsTo(`GET ${BFF}/countries`).filter((k) => k.endsWith("/countries"))).toHaveLength(2);
  });
});

describe("destinations tab", () => {
  const openTab = async (): Promise<void> => {
    mount("tab=destinations");
    await screen.findByRole("table", { name: "Daftar destinasi" });
  };

  it("lists destinations with country names, filter by country sends country_id", async () => {
    await openTab();
    const table = screen.getByRole("table", { name: "Daftar destinasi" });
    expect(within(table).getAllByText("Japan (JPN)").length).toBe(2);
    await userEvent.selectOptions(screen.getByLabelText("Filter negara"), JAPAN.id);
    await waitFor(() => expect(callsTo(`GET ${BFF}/destinations?`)).toContain(`GET ${BFF}/destinations?country_id=${JAPAN.id}&page=1&per_page=20`));
  });

  it("reads the country filter from the URL", async () => {
    mount(`tab=destinations&country_id=${PERU.id}`);
    await screen.findByRole("table", { name: "Daftar destinasi" });
    expect(callsTo(`GET ${BFF}/destinations?`)[0]).toBe(`GET ${BFF}/destinations?country_id=${PERU.id}&page=1&per_page=20`);
  });

  it("delete asks for confirmation first; Batal sends nothing; one confirmed click sends one DELETE", async () => {
    await openTab();
    await userEvent.click(screen.getByRole("button", { name: "Hapus Kyoto" }));
    expect(screen.getByRole("alertdialog").textContent).toContain('Hapus destinasi "Kyoto"?');
    expect(writes()).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Batal" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Hapus Kyoto" }));
    const release = holdWrites();
    await userEvent.dblClick(screen.getByRole("button", { name: "Ya, hapus destinasi" }));
    release();
    await screen.findByText('Destinasi "Kyoto" dihapus.');
    expect(writes()).toEqual([`DELETE ${BFF}/admin/destinations/${KYOTO.id}`]);
  });

  it("DESTINATION_IN_USE (422) is shown inside the dialog", async () => {
    overrides[`DELETE ${BFF}/admin/destinations/${TOKYO.id}`] = () => fail(422, "DESTINATION_IN_USE");
    await openTab();
    await userEvent.click(screen.getByRole("button", { name: "Hapus Tokyo" }));
    await userEvent.click(screen.getByRole("button", { name: "Ya, hapus destinasi" }));
    expect((await screen.findByRole("alert")).textContent).toContain(messageFor("DESTINATION_IN_USE", ""));
    expect(screen.getByRole("alertdialog")).toBeTruthy();
  });

  async function fillCreate(): Promise<void> {
    await userEvent.click(screen.getByRole("button", { name: "Tambah destinasi" }));
    await userEvent.selectOptions(await screen.findByLabelText("Negara"), JAPAN.id);
    await userEvent.type(screen.getByLabelText("Nama destinasi"), "Osaka");
  }

  it("create without a photo sends no photo_url and no upload request", async () => {
    await openTab();
    await fillCreate();
    await userEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await screen.findByText("Destinasi ditambahkan.");
    expect(writes()).toEqual([`POST ${BFF}/admin/destinations`]);
    expect(bodyOf(`POST ${BFF}/admin/destinations`)).toEqual({ country_id: JAPAN.id, name: "Osaka" });
  });

  it("create with a photo: presign, direct PUT (no cookies), then ONE POST with the public URL; double click = one of each", async () => {
    await openTab();
    await fillCreate();
    await userEvent.upload(screen.getByLabelText("Foto destinasi"), png());
    const release = holdWrites();
    await userEvent.dblClick(screen.getByRole("button", { name: "Simpan" }));
    release();
    await screen.findByText("Destinasi ditambahkan.");
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT");
    expect(put?.[1]?.credentials).toBe("omit");
    expect(writes()).toEqual([`POST ${BFF}/uploads/presign`, `PUT ${PRESIGN.upload_url}`, `POST ${BFF}/admin/destinations`]);
    expect(bodyOf(`POST ${BFF}/admin/destinations`)).toEqual({ country_id: JAPAN.id, name: "Osaka", photo_url: catalogPhotoUrl(PHOTO_KEY) });
  });

  it("a failed upload (PUT 403) shows an error and the destination is NOT saved; saving without the photo then works", async () => {
    overrides[`PUT ${PRESIGN.upload_url}`] = () => new Response("denied", { status: 403 });
    await openTab();
    await fillCreate();
    await userEvent.upload(screen.getByLabelText("Foto destinasi"), png());
    await userEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Gagal mengunggah foto");
    expect(writes()).toEqual([`POST ${BFF}/uploads/presign`, `PUT ${PRESIGN.upload_url}`]);
    expect(screen.getByRole("form", { name: "Tambah destinasi" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Batalkan foto baru" }));
    await userEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await screen.findByText("Destinasi ditambahkan.");
    expect(bodyOf(`POST ${BFF}/admin/destinations`)).toEqual({ country_id: JAPAN.id, name: "Osaka" });
  });

  it("a network/CORS failure on the PUT and 502 STORAGE_UNAVAILABLE on presign also stop before the entity request", async () => {
    overrides[`PUT ${PRESIGN.upload_url}`] = () => Promise.reject(new TypeError("Failed to fetch"));
    await openTab();
    await fillCreate();
    await userEvent.upload(screen.getByLabelText("Foto destinasi"), png());
    await userEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Gagal mengunggah foto");
    delete overrides[`PUT ${PRESIGN.upload_url}`];
    overrides[`POST ${BFF}/uploads/presign`] = () => fail(502, "STORAGE_UNAVAILABLE");
    await userEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain(messageFor("STORAGE_UNAVAILABLE", "")));
    expect(writes().filter((k) => k.includes("admin/destinations"))).toEqual([]);
  });

  it("a wrong file type or an over-5-MB file is rejected on pick, before any request", async () => {
    await openTab();
    await userEvent.click(screen.getByRole("button", { name: "Tambah destinasi" }));
    const input = await screen.findByLabelText("Foto destinasi");
    const loose = userEvent.setup({ applyAccept: false });
    await loose.upload(input, new File(["%PDF"], "a.pdf", { type: "application/pdf" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Tipe file tidak didukung");
    await loose.upload(input, png(5 * 1024 * 1024 + 1));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("5 MB"));
    expect(screen.queryByRole("button", { name: "Batalkan foto baru" })).toBeNull();
    expect(writes()).toEqual([]);
  });

  it("edit PATCHes only the changed field; the existing photo is shown", async () => {
    destinations = [{ ...TOKYO, photo_url: "https://cdn.test/trevora/public/catalog/a/t.jpg" }];
    overrides[`GET ${BFF}/destinations/${TOKYO.id}`] = () => ok({ ...TOKYO_DETAIL, photo_url: "https://cdn.test/trevora/public/catalog/a/t.jpg" });
    await openTab();
    await userEvent.click(screen.getByRole("button", { name: "Ubah Tokyo" }));
    const score = await screen.findByLabelText("Skor popularitas");
    expect(screen.getByAltText("Foto saat ini").getAttribute("src")).toBe("https://cdn.test/trevora/public/catalog/a/t.jpg");
    await userEvent.clear(score);
    await userEvent.type(score, "95");
    await userEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await screen.findByText("Destinasi diperbarui.");
    expect(bodyOf(`PATCH ${BFF}/admin/destinations/${TOKYO.id}`)).toEqual({ popularity_score: 95 });
  });
});

describe("places tab and crowd editor", () => {
  async function openPlaces(): Promise<void> {
    mount(`tab=places&destination_id=${TOKYO.id}`);
    await screen.findByRole("table", { name: "Daftar tempat wisata" });
  }
  const cell = (label: string): HTMLInputElement => screen.getByLabelText(label) as HTMLInputElement;
  const put = `PUT ${BFF}/admin/tourist-places/${SENSOJI.id}/crowd-patterns`;

  it("shows the crowd source of each place as Perkiraan / Tidak tersedia, never actual", async () => {
    await openPlaces();
    const table = screen.getByRole("table", { name: "Daftar tempat wisata" });
    expect(within(table).getByText("Tidak tersedia")).toBeTruthy();
    expect(within(table).getByText("Perkiraan")).toBeTruthy();
    expect(within(table).queryByText(/aktual/i)).toBeNull();
    expect(callsTo(`GET ${BFF}/destinations/${TOKYO.id}/tourist-places`)[0]).toBe(`GET ${BFF}/destinations/${TOKYO.id}/tourist-places?page=1&per_page=20`);
  });

  it("the editor starts EMPTY, warns that saving replaces everything and labels data as Perkiraan", async () => {
    await openPlaces();
    await userEvent.click(screen.getByRole("button", { name: "Pola keramaian Senso-ji" }));
    const note = await screen.findByRole("note");
    expect(note.textContent).toContain("mengganti seluruh pola");
    expect(note.textContent).toContain("Tidak tersedia");
    expect(note.textContent).toContain("Perkiraan");
    await sourceShown("Tidak tersedia");
    expect(screen.getAllByRole("textbox").filter((el) => el.getAttribute("aria-label")?.includes(":00") && (el as HTMLInputElement).value !== "")).toHaveLength(0);
    expect(screen.getAllByRole("group")).toHaveLength(7);
  });

  it("sends only filled slots with day 0 = Minggu and the hour; double click = one PUT", async () => {
    await openPlaces();
    await userEvent.click(screen.getByRole("button", { name: "Pola keramaian Senso-ji" }));
    await userEvent.type(await screen.findByLabelText("Minggu 00:00"), "0");
    await userEvent.type(cell("Senin 09:00"), "40");
    await userEvent.type(cell("Sabtu 23:00"), "100");
    const release = holdWrites();
    await userEvent.dblClick(screen.getByRole("button", { name: "Simpan pola keramaian" }));
    release();
    await screen.findByText("Pola keramaian disimpan. Sumber data: Perkiraan.");
    expect(writes()).toEqual([put]);
    const body = bodyOf(put) as { patterns: { day_of_week: number; hour: number; level: number }[] };
    expect(body).toEqual({
      patterns: [
        { day_of_week: 0, hour: 0, level: 0 },
        { day_of_week: 1, hour: 9, level: 40 },
        { day_of_week: 6, hour: 23, level: 100 },
      ],
    });
    expect(new Set(body.patterns.map((p) => `${p.day_of_week}:${p.hour}`)).size).toBe(body.patterns.length);
  });

  it.each(["101", "-1", "1.5", "abc"])("level %s is rejected before any request", async (value) => {
    await openPlaces();
    await userEvent.click(screen.getByRole("button", { name: "Pola keramaian Senso-ji" }));
    await userEvent.type(await screen.findByLabelText("Selasa 10:00"), value);
    await userEvent.click(screen.getByRole("button", { name: "Simpan pola keramaian" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Selasa");
    expect(writes()).toEqual([]);
  });

  it("saving an EMPTY grid for a place with a stored estimate needs an explicit confirmation and then sends patterns: []", async () => {
    place = UENO_DETAIL;
    await openPlaces();
    await userEvent.click(screen.getByRole("button", { name: "Pola keramaian Ueno Park" }));
    await screen.findByLabelText("Minggu 00:00");
    await sourceShown("Perkiraan");
    await userEvent.click(screen.getByRole("button", { name: "Simpan pola keramaian" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("Hapus semua pola keramaian?");
    expect(dialog.textContent).toContain("Tidak tersedia");
    expect(writes()).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Batal" }));
    expect(writes()).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Simpan pola keramaian" }));
    await userEvent.click(screen.getByRole("button", { name: "Ya, hapus semua pola" }));
    await screen.findByText("Pola keramaian disimpan. Sumber data: Tidak tersedia.");
    expect(bodyOf(`PUT ${BFF}/admin/tourist-places/${UENO.id}/crowd-patterns`)).toEqual({ patterns: [] });
  });

  it("an empty grid for a place whose stored source is already unavailable needs no scary confirmation", async () => {
    await openPlaces();
    await userEvent.click(screen.getByRole("button", { name: "Pola keramaian Senso-ji" }));
    await sourceShown("Tidak tersedia");
    await userEvent.click(screen.getByRole("button", { name: "Simpan pola keramaian" }));
    await screen.findByText(/Pola keramaian disimpan/);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(bodyOf(put)).toEqual({ patterns: [] });
  });

  it("overwriting an existing estimate also asks first", async () => {
    place = UENO_DETAIL;
    await openPlaces();
    await userEvent.click(screen.getByRole("button", { name: "Pola keramaian Ueno Park" }));
    // Stored source is "estimated" although today's crowd block says "unavailable": the stored value wins.
    await sourceShown("Perkiraan");
    await userEvent.type(await screen.findByLabelText("Rabu 12:00"), "55");
    await userEvent.click(screen.getByRole("button", { name: "Simpan pola keramaian" }));
    expect(screen.getByRole("alertdialog").textContent).toContain("Ganti seluruh pola keramaian?");
    expect(writes()).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Ya, ganti seluruh pola" }));
    await screen.findByText(/Pola keramaian disimpan/);
    expect(writes()).toEqual([`PUT ${BFF}/admin/tourist-places/${UENO.id}/crowd-patterns`]);
  });

  it("delete a place needs confirmation", async () => {
    await openPlaces();
    await userEvent.click(screen.getByRole("button", { name: "Hapus Ueno Park" }));
    expect(writes()).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Ya, hapus tempat wisata" }));
    await screen.findByText('Tempat wisata "Ueno Park" dihapus.');
    expect(writes()).toEqual([`DELETE ${BFF}/admin/tourist-places/${UENO.id}`]);
  });

  it("edit sends only changes; removing one photo sends the remaining list", async () => {
    await openPlaces();
    await userEvent.click(screen.getByRole("button", { name: "Ubah Senso-ji" }));
    await screen.findByLabelText("Rating");
    expect(screen.getAllByAltText("Foto saat ini")).toHaveLength(2);
    await userEvent.click(screen.getAllByRole("button", { name: "Hapus foto ini" })[0] as HTMLElement);
    await userEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await screen.findByText("Tempat wisata diperbarui.");
    expect(bodyOf(`PATCH ${BFF}/admin/tourist-places/${SENSOJI.id}`)).toEqual({ photos: ["https://cdn.test/trevora/public/catalog/a/2.jpg"] });
  });

  it("create requires a destination and sends destination_id + name", async () => {
    mount("tab=places");
    expect((await screen.findByRole("button", { name: "Tambah tempat wisata" })).hasAttribute("disabled")).toBe(true);
    await userEvent.selectOptions(await screen.findByLabelText("Destinasi"), TOKYO.id);
    await screen.findByRole("table", { name: "Daftar tempat wisata" });
    await userEvent.click(screen.getByRole("button", { name: "Tambah tempat wisata" }));
    await userEvent.type(screen.getByLabelText("Nama tempat"), "Tokyo Tower");
    await userEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await screen.findByText("Tempat wisata ditambahkan.");
    expect(bodyOf(`POST ${BFF}/admin/tourist-places`)).toEqual({ destination_id: TOKYO.id, name: "Tokyo Tower" });
  });
});

describe("slow writes", () => {
  it("keeps Simpan disabled while the request is in flight", async () => {
    overrides[`POST ${BFF}/admin/countries`] = () => slow(ok(JAPAN_DETAIL, 201), 80);
    mount();
    await screen.findByRole("table", { name: "Daftar negara" });
    await userEvent.click(screen.getByRole("button", { name: "Tambah negara" }));
    await userEvent.type(screen.getByLabelText("Nama negara"), "Chile");
    await userEvent.type(screen.getByLabelText("Kode ISO (3 huruf)"), "CHL");
    await userEvent.type(screen.getByLabelText("Kode ISO2 (2 huruf)"), "CL");
    await userEvent.type(screen.getByLabelText("Mata uang (kode 3 huruf)"), "clp");
    await userEvent.type(screen.getByLabelText("Zona waktu (IANA)"), "America/Santiago");
    await userEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect((screen.getByRole("button", { name: "Simpan" }) as HTMLButtonElement).disabled).toBe(true);
    await screen.findByText("Negara ditambahkan.");
  });
});
