// @vitest-environment jsdom
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Permission } from "@/lib/permissions";

let granted: Permission[] = [];
vi.mock("@/lib/permissions", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/permissions")>()),
  useCan: (...perms: Permission[]) => perms.some((p) => granted.includes(p)),
}));

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace, push: vi.fn() }) }));

import { bodyOf, callsTo, fail, holdWrites, makeTestClient, ok, renderWithClient, routeFetch } from "../guides/test-utils";
import { ScheduleDetailPage } from "./schedule-detail";
import { REGISTERED, SCHED_CANCELLED, SCHED_CANCELLED_ID, SCHED_DRAFT, SCHED_DRAFT_ID, SCHED_PUB, SCHED_PUB_ID } from "./test-fixtures";

const READ: Permission[] = ["schedules.read"];
const OPS: Permission[] = ["schedules.read", "schedules.write"];

const url = (id: string, suffix = ""): string => `/api/bff/tour-schedules/${id}${suffix}`;

let current: Record<string, unknown>;
let registered: () => Response;
let writeResponse: (() => Response) | null;
let client = makeTestClient();

function mount(id: string): void {
  routeFetch((key) => {
    if (key === `GET ${url(id)}`) return ok(current);
    if (key === `GET ${url(id, "/registered-travellers")}`) return registered();
    if (key.startsWith("PATCH ") || key.startsWith("POST ") || key.startsWith("DELETE ")) {
      return writeResponse?.() ?? (key.startsWith("DELETE ") ? ok({ deleted: true }) : ok(current));
    }
    return undefined;
  });
  client = makeTestClient();
  client.setQueryData(["admin", "bookings"], { rows: 1 });
  client.setQueryData(["admin", "refunds"], { rows: 1 });
  client.setQueryData(["admin", "payments"], { untouched: true });
  renderWithClient(<ScheduleDetailPage id={id} />, client);
}

beforeEach(() => {
  granted = OPS;
  current = SCHED_PUB;
  registered = () => ok(REGISTERED);
  writeResponse = null;
  replace.mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("detail and registered travellers", () => {
  it("shows the schedule (API strings, no conversion) and exactly what the travellers endpoint gives", async () => {
    mount(SCHED_PUB_ID);
    expect(await screen.findByRole("heading", { name: "Tokyo City Tour" })).toBeTruthy();
    expect(screen.getByText("2026-12-20 09:00-17:00 (Asia/Tokyo)")).toBeTruthy();
    expect(screen.getByText("Rp 1.500.000")).toBeTruthy();
    expect(screen.getByText("Shibuya Station")).toBeTruthy();
    const table = await screen.findByRole("table", { name: "Peserta terdaftar" });
    expect(within(table).getByText("Tia T.")).toBeTruthy();
    expect(within(table).getByText("Budi S.")).toBeTruthy();
    expect(screen.getByText(/Total peserta: 2/)).toBeTruthy();
    expect(callsTo("GET").sort()).toEqual([`GET ${url(SCHED_PUB_ID)}`, `GET ${url(SCHED_PUB_ID, "/registered-travellers")}`]);
  });

  it("a travellers failure is isolated: the schedule stays and a retry is offered", async () => {
    registered = () => fail(503, "BACKEND_UNAVAILABLE");
    mount(SCHED_PUB_ID);
    expect(await screen.findByRole("heading", { name: "Tokyo City Tour" })).toBeTruthy();
    expect((await screen.findByRole("alert")).textContent).toContain("Server tidak dapat dihubungi");
  });

  it("TOUR_SCHEDULE_NOT_FOUND shows the backend message and encodes the id", async () => {
    routeFetch(() => fail(404, "TOUR_SCHEDULE_NOT_FOUND"));
    renderWithClient(<ScheduleDetailPage id="a/b" />);
    expect((await screen.findByRole("alert")).textContent).toContain("Jadwal tour tidak ditemukan.");
    expect(callsTo("GET")[0]).toBe("GET /api/bff/tour-schedules/a%2Fb");
  });

  it("an empty list says so", async () => {
    registered = () => ok({ total_people: 0, bookings: [] });
    mount(SCHED_PUB_ID);
    expect(await screen.findByText("Belum ada peserta terdaftar.")).toBeTruthy();
  });
});

describe("permissions and status gating", () => {
  it.each([["finance/support/content (schedules.read only)", READ]])("hides every action for %s", async (_name, perms) => {
    granted = perms;
    mount(SCHED_PUB_ID);
    await screen.findByRole("heading", { name: "Tokyo City Tour" });
    for (const name of ["Ubah jadwal", "Publikasikan", "Batalkan jadwal", "Hapus jadwal"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
  });

  it("a draft can be published, edited, cancelled and deleted", async () => {
    current = SCHED_DRAFT;
    mount(SCHED_DRAFT_ID);
    for (const name of ["Ubah jadwal", "Publikasikan", "Batalkan jadwal", "Hapus jadwal"]) {
      expect(await screen.findByRole("button", { name })).toBeTruthy();
    }
  });

  it("a published schedule cannot be published again", async () => {
    mount(SCHED_PUB_ID);
    await screen.findByRole("button", { name: "Ubah jadwal" });
    expect(screen.queryByRole("button", { name: "Publikasikan" })).toBeNull();
  });

  it("a cancelled schedule offers no edit, publish or cancel; shows the reason", async () => {
    current = SCHED_CANCELLED;
    mount(SCHED_CANCELLED_ID);
    expect(await screen.findByText("Cuaca buruk")).toBeTruthy();
    for (const name of ["Ubah jadwal", "Publikasikan", "Batalkan jadwal"]) expect(screen.queryByRole("button", { name })).toBeNull();
  });
});

describe("publish", () => {
  it("double click sends exactly one POST", async () => {
    current = SCHED_DRAFT;
    mount(SCHED_DRAFT_ID);
    const button = await screen.findByRole("button", { name: "Publikasikan" });
    const release = holdWrites();
    await userEvent.dblClick(button);
    release();
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("dipublikasikan"));
    expect(callsTo("POST")).toEqual([`POST ${url(SCHED_DRAFT_ID, "/publish")}`]);
  });

  it("maps GUIDE_NOT_VERIFIED", async () => {
    current = SCHED_DRAFT;
    writeResponse = () => fail(403, "GUIDE_NOT_VERIFIED");
    mount(SCHED_DRAFT_ID);
    await userEvent.click(await screen.findByRole("button", { name: "Publikasikan" }));
    expect((await screen.findByRole("alert")).textContent).toContain("belum diverifikasi");
    expect(callsTo("POST").length).toBe(1);
  });
});

describe("cancel", () => {
  async function openCancel(): Promise<HTMLElement> {
    await userEvent.click(await screen.findByRole("button", { name: "Batalkan jadwal" }));
    return screen.getByRole("alertdialog");
  }

  it("explains the consequences for bookings and needs a reason of at least 3 characters, before any request", async () => {
    mount(SCHED_PUB_ID);
    const dialog = await openCancel();
    expect(dialog.textContent).toContain("refund 100%");
    await userEvent.click(within(dialog).getByRole("button", { name: "Ya, batalkan jadwal" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Alasan");
    await userEvent.type(within(dialog).getByLabelText(/Alasan pembatalan/), "ab");
    await userEvent.click(within(dialog).getByRole("button", { name: "Ya, batalkan jadwal" }));
    expect(callsTo("POST")).toEqual([]);
  });

  it("double click on confirm sends exactly one POST with the trimmed reason", async () => {
    mount(SCHED_PUB_ID);
    const dialog = await openCancel();
    await userEvent.type(within(dialog).getByLabelText(/Alasan pembatalan/), "  Cuaca buruk  ");
    const release = holdWrites();
    await userEvent.dblClick(within(dialog).getByRole("button", { name: "Ya, batalkan jadwal" }));
    release();
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("dibatalkan"));
    expect(callsTo("POST")).toEqual([`POST ${url(SCHED_PUB_ID, "/cancel")}`]);
    expect(bodyOf(`POST ${url(SCHED_PUB_ID, "/cancel")}`)).toEqual({ reason: "Cuaca buruk" });
  });

  it("a successful cancel invalidates bookings and refunds (and not unrelated areas)", async () => {
    mount(SCHED_PUB_ID);
    const dialog = await openCancel();
    await userEvent.type(within(dialog).getByLabelText(/Alasan pembatalan/), "Cuaca buruk");
    await userEvent.click(within(dialog).getByRole("button", { name: "Ya, batalkan jadwal" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("dibatalkan"));
    expect(client.getQueryState(["admin", "bookings"])?.isInvalidated).toBe(true);
    expect(client.getQueryState(["admin", "refunds"])?.isInvalidated).toBe(true);
    expect(client.getQueryState(["admin", "payments"])?.isInvalidated).toBe(false);
  });

  it("a failed cancel invalidates nothing", async () => {
    writeResponse = () => fail(422, "SCHEDULE_CLOSED");
    mount(SCHED_PUB_ID);
    const dialog = await openCancel();
    await userEvent.type(within(dialog).getByLabelText(/Alasan pembatalan/), "Cuaca buruk");
    await userEvent.click(within(dialog).getByRole("button", { name: "Ya, batalkan jadwal" }));
    await waitFor(() => expect(screen.getAllByRole("alert").length).toBeGreaterThan(0));
    expect(client.getQueryState(["admin", "bookings"])?.isInvalidated).toBe(false);
    expect(client.getQueryState(["admin", "refunds"])?.isInvalidated).toBe(false);
  });

  it("Batal closes the dialog without a request; a 429 is shown and not retried", async () => {
    mount(SCHED_PUB_ID);
    let dialog = await openCancel();
    await userEvent.click(within(dialog).getByRole("button", { name: "Batal" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    writeResponse = () => fail(429, "RATE_LIMITED");
    dialog = await openCancel();
    await userEvent.type(within(dialog).getByLabelText(/Alasan pembatalan/), "Cuaca buruk");
    await userEvent.click(within(dialog).getByRole("button", { name: "Ya, batalkan jadwal" }));
    await waitFor(() => expect(screen.getAllByRole("alert").some((a) => a.textContent?.includes("Terlalu banyak"))).toBe(true));
    expect(callsTo("POST").length).toBe(1);
  });
});

describe("delete", () => {
  it("needs confirmation; double click sends one DELETE; then returns to the list", async () => {
    current = SCHED_DRAFT;
    mount(SCHED_DRAFT_ID);
    await userEvent.click(await screen.findByRole("button", { name: "Hapus jadwal" }));
    expect(callsTo("DELETE")).toEqual([]);
    const release = holdWrites();
    await userEvent.dblClick(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Ya, hapus jadwal" }));
    release();
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/schedules"));
    expect(callsTo("DELETE")).toEqual([`DELETE ${url(SCHED_DRAFT_ID)}`]);
  });

  it("a successful delete drops the schedule's detail and travellers queries from the cache", async () => {
    current = SCHED_DRAFT;
    mount(SCHED_DRAFT_ID);
    await userEvent.click(await screen.findByRole("button", { name: "Hapus jadwal" }));
    expect(client.getQueryState(["admin", "schedules", "detail", SCHED_DRAFT_ID])).toBeDefined();
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Ya, hapus jadwal" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/schedules"));
    expect(client.getQueryState(["admin", "schedules", "detail", SCHED_DRAFT_ID])).toBeUndefined();
    expect(client.getQueryState(["admin", "schedules", "registered", SCHED_DRAFT_ID])).toBeUndefined();
  });

  it("a refused delete keeps the cached detail", async () => {
    writeResponse = () => fail(422, "SCHEDULE_HAS_ACTIVE_BOOKINGS");
    mount(SCHED_PUB_ID);
    await userEvent.click(await screen.findByRole("button", { name: "Hapus jadwal" }));
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Ya, hapus jadwal" }));
    await screen.findAllByRole("alert");
    expect(client.getQueryState(["admin", "schedules", "detail", SCHED_PUB_ID])).toBeDefined();
  });

  it("maps SCHEDULE_HAS_ACTIVE_BOOKINGS and stays on the page", async () => {
    writeResponse = () => fail(422, "SCHEDULE_HAS_ACTIVE_BOOKINGS");
    mount(SCHED_PUB_ID);
    await userEvent.click(await screen.findByRole("button", { name: "Hapus jadwal" }));
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Ya, hapus jadwal" }));
    expect((await screen.findAllByRole("alert")).some((a) => a.textContent?.includes("booking aktif"))).toBe(true);
    expect(replace).not.toHaveBeenCalled();
  });
});

describe("edit", () => {
  const patchKey = `PATCH ${url(SCHED_PUB_ID)}`;

  async function openEdit(): Promise<void> {
    await userEvent.click(await screen.findByRole("button", { name: "Ubah jadwal" }));
  }
  async function setField(label: RegExp, value: string): Promise<void> {
    const input = await screen.findByLabelText(label);
    await userEvent.clear(input);
    if (value !== "") await userEvent.type(input, value);
  }
  const submit = (): Promise<void> => userEvent.click(screen.getByRole("button", { name: "Simpan perubahan" }));

  it("offers only the fields the backend PATCH accepts (no destination, currency, guide or status)", async () => {
    mount(SCHED_PUB_ID);
    await openEdit();
    for (const label of [/Judul/, /Deskripsi/, /^Tanggal/, /Jam mulai/, /Jam selesai/, /Kapasitas/, /Harga/, /Titik kumpul/]) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
    for (const label of [/Destinasi/, /Mata uang/, /Status/, /Guide/]) expect(screen.queryByLabelText(label)).toBeNull();
  });

  it("sends only the changed fields; price and capacity as numbers", async () => {
    mount(SCHED_PUB_ID);
    await openEdit();
    await setField(/Kapasitas/, "5");
    await setField(/Harga/, "1750000");
    await submit();
    await waitFor(() => expect(callsTo("PATCH").length).toBe(1));
    expect(bodyOf(patchKey)).toEqual({ capacity: 5, price: 1750000 });
    expect((await screen.findByRole("status")).textContent).toContain("diperbarui");
  });

  it("no change = no request", async () => {
    mount(SCHED_PUB_ID);
    await openEdit();
    await submit();
    expect((await screen.findByRole("alert")).textContent).toContain("Tidak ada perubahan");
    expect(callsTo("PATCH")).toEqual([]);
  });

  it.each([
    ["Judul", /Judul/, "ab", "Judul"],
    ["Kapasitas di bawah peserta terdaftar", /Kapasitas/, "0", "Kapasitas"],
    ["Kapasitas terlalu besar", /Kapasitas/, "501", "Kapasitas"],
    ["Harga nol", /Harga/, "0", "Harga"],
    ["Harga IDR berdesimal", /Harga/, "1500.5", "bilangan bulat"],
    ["Harga bukan angka", /Harga/, "abc", "Harga"],
  ])("%s is refused before any request", async (_name, label, value, text) => {
    mount(SCHED_PUB_ID);
    await openEdit();
    await setField(label, value);
    await submit();
    expect((await screen.findByRole("alert")).textContent).toContain(text);
    expect(callsTo("PATCH")).toEqual([]);
  });

  it("end time must be after start time", async () => {
    mount(SCHED_PUB_ID);
    await openEdit();
    await setField(/Jam selesai/, "08:00");
    await submit();
    expect((await screen.findByRole("alert")).textContent).toContain("Jam selesai");
    expect(callsTo("PATCH")).toEqual([]);
  });

  it("capacity below the registered headcount is refused client-side", async () => {
    current = { ...SCHED_PUB, booked_count: 3, capacity: 5 };
    mount(SCHED_PUB_ID);
    await openEdit();
    await setField(/Kapasitas/, "2");
    await submit();
    expect((await screen.findByRole("alert")).textContent).toContain("3");
    expect(callsTo("PATCH")).toEqual([]);
  });

  it("double click on save sends one PATCH with only the changed field", async () => {
    mount(SCHED_PUB_ID);
    await openEdit();
    await setField(/Judul/, "Tokyo Night Tour");
    const release = holdWrites();
    await userEvent.dblClick(screen.getByRole("button", { name: "Simpan perubahan" }));
    release();
    await waitFor(() => expect(screen.getByRole("status")).toBeTruthy());
    expect(callsTo("PATCH").length).toBe(1);
    expect(bodyOf(patchKey)).toEqual({ title: "Tokyo Night Tour" });
  });

  it("maps backend rejections (CAPACITY_BELOW_BOOKED)", async () => {
    writeResponse = () => fail(422, "CAPACITY_BELOW_BOOKED");
    mount(SCHED_PUB_ID);
    await openEdit();
    await setField(/Judul/, "Tokyo Night Tour");
    await submit();
    expect((await screen.findByRole("alert")).textContent).toContain("Kapasitas tidak boleh di bawah");
  });
});
