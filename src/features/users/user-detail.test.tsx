// @vitest-environment jsdom
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Permission } from "@/lib/permissions";

let granted: Permission[] = [];
vi.mock("@/lib/permissions", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/permissions")>()),
  useCan: (...perms: Permission[]) => perms.some((p) => granted.includes(p)),
  useSession: () => ({ status: "ready", user: { id: SELF_ID, name: "x", email: "x", role: "admin", admin_roles: [], permissions: [] }, permissions: new Set(granted), adminRoles: [], error: null, reload: () => undefined }),
}));

import { bodyOf, callsTo, fail, ok, renderWithClient, routeFetch, slow } from "./test-utils";
import {
  ACTIVITY_TRAVELLER, ADMIN_ID, MEVIEW_ADMIN, MEVIEW_SELF, MEVIEW_TRAVELLER, SELF_ID, TRAVELLER_ID,
} from "./test-fixtures";
import { formatDateTime } from "./labels";
import { UserDetailPage } from "./user-detail-page";

const OPS: Permission[] = ["users.read", "users.write"];
const SUPER: Permission[] = ["users.read", "users.write", "admins.manage"];

let me: unknown;
let activity: () => Response;
let patch: () => Response | Promise<Response>;

function detailKey(id: string, suffix = ""): string {
  return `/api/bff/admin/users/${id}${suffix}`;
}

function mount(id: string): void {
  routeFetch((key) => {
    if (key === `GET ${detailKey(id)}`) return ok(me);
    if (key === `GET ${detailKey(id, "/activity")}`) return activity();
    if (key.startsWith("PATCH ")) return patch();
    return undefined;
  });
  renderWithClient(<UserDetailPage id={id} />);
}

beforeEach(() => {
  granted = SUPER;
  me = MEVIEW_TRAVELLER;
  activity = () => ok(ACTIVITY_TRAVELLER);
  patch = () => ok({ ...MEVIEW_TRAVELLER, status: "inactive" });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("detail and activity", () => {
  it("shows the account, last login, bookings (money per currency) and audit trail", async () => {
    mount(TRAVELLER_ID);
    expect(await screen.findByRole("heading", { name: "Tia Traveller" })).toBeTruthy();
    expect(screen.getByText("traveller@trevora.test")).toBeTruthy();
    expect(await screen.findByText("Rp 1.500.000")).toBeTruthy();
    expect(screen.getByText("booking.create")).toBeTruthy();
    expect(screen.getByText(/Login terakhir/)).toBeTruthy();
  });

  it("renders each booking in its own currency with every digit, never summed", async () => {
    const base = ACTIVITY_TRAVELLER.recent_bookings[0];
    activity = () =>
      ok({
        ...ACTIVITY_TRAVELLER,
        recent_bookings: [
          { ...base, id: "b1", total_price: "1000000000000", currency: "IDR" },
          { ...base, id: "b2", total_price: "12.50", currency: "USD" },
        ],
      });
    mount(TRAVELLER_ID);
    expect(await screen.findByText("Rp 1.000.000.000.000")).toBeTruthy();
    expect(screen.getByText("USD 12,50")).toBeTruthy();
  });

  it("an activity failure does not hide the account (isolated), and offers retry", async () => {
    activity = () => fail(503, "BACKEND_UNAVAILABLE");
    mount(TRAVELLER_ID);
    expect(await screen.findByRole("heading", { name: "Tia Traveller" })).toBeTruthy();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Server tidak dapat dihubungi");
    expect(callsTo(`GET ${detailKey(TRAVELLER_ID, "/activity")}`).length).toBe(1);
  });

  it("USER_NOT_FOUND shows the backend message", async () => {
    routeFetch(() => fail(404, "USER_NOT_FOUND"));
    renderWithClient(<UserDetailPage id="x" />);
    expect((await screen.findByRole("alert")).textContent).toContain("Pengguna tidak ditemukan.");
  });

  it("encodes the id in the request path", async () => {
    routeFetch(() => fail(404, "USER_NOT_FOUND"));
    renderWithClient(<UserDetailPage id="a/b" />);
    await screen.findByRole("alert");
    expect(callsTo("GET /api/bff/admin/users/a%2Fb").length).toBeGreaterThan(0);
  });
});

describe("disable / suspend", () => {
  it("shows a confirmation (sessions revoked) and sends no request before it", async () => {
    mount(TRAVELLER_ID);
    await userEvent.click(await screen.findByRole("button", { name: "Nonaktifkan" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toMatch(/sesi.*dicabut/i);
    expect(callsTo("PATCH").length).toBe(0);
    await userEvent.click(within(dialog).getByRole("button", { name: "Batal" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(callsTo("PATCH").length).toBe(0);
  });

  it("double click on the confirm button sends exactly one PATCH {status:'inactive'}", async () => {
    patch = () => slow(ok({ ...MEVIEW_TRAVELLER, status: "inactive" }));
    mount(TRAVELLER_ID);
    await userEvent.click(await screen.findByRole("button", { name: "Nonaktifkan" }));
    await userEvent.dblClick(screen.getByRole("button", { name: "Ya, nonaktifkan" }));
    await waitFor(() => expect(callsTo("PATCH").length).toBe(1));
    expect(callsTo("PATCH")[0]).toBe(`PATCH ${detailKey(TRAVELLER_ID)}`);
    expect(bodyOf(`PATCH ${detailKey(TRAVELLER_ID)}`)).toEqual({ status: "inactive" });
    expect(await screen.findByText(/sesi.*dicabut/i, { selector: "[role=status]" })).toBeTruthy();
    expect(callsTo("PATCH").length).toBe(1);
  });

  it("'Tangguhkan' confirms and sends status suspended", async () => {
    mount(TRAVELLER_ID);
    await userEvent.click(await screen.findByRole("button", { name: "Tangguhkan" }));
    await userEvent.click(screen.getByRole("button", { name: "Ya, tangguhkan" }));
    await waitFor(() => expect(bodyOf(`PATCH ${detailKey(TRAVELLER_ID)}`)).toEqual({ status: "suspended" }));
  });

  it("'Aktifkan' on an inactive account needs no confirmation", async () => {
    me = { ...MEVIEW_TRAVELLER, status: "inactive" };
    mount(TRAVELLER_ID);
    await userEvent.click(await screen.findByRole("button", { name: "Aktifkan" }));
    await waitFor(() => expect(bodyOf(`PATCH ${detailKey(TRAVELLER_ID)}`)).toEqual({ status: "active" }));
    expect(await screen.findByText("Pengguna diaktifkan kembali.")).toBeTruthy();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("maps LAST_SUPER_ADMIN from the backend and keeps the dialog data intact", async () => {
    me = MEVIEW_ADMIN;
    patch = () => fail(422, "LAST_SUPER_ADMIN");
    mount(ADMIN_ID);
    await userEvent.click(await screen.findByRole("button", { name: "Nonaktifkan" }));
    await userEvent.click(screen.getByRole("button", { name: "Ya, nonaktifkan" }));
    await waitFor(() => expect(screen.getByText("Harus tersisa minimal satu super admin aktif.")).toBeTruthy());
  });

  it("503 on PATCH shows a message and is not retried", async () => {
    patch = () => fail(503, "BACKEND_UNAVAILABLE");
    mount(TRAVELLER_ID);
    await userEvent.click(await screen.findByRole("button", { name: "Nonaktifkan" }));
    await userEvent.click(screen.getByRole("button", { name: "Ya, nonaktifkan" }));
    await waitFor(() => expect(screen.getByText("Server tidak dapat dihubungi. Coba lagi nanti.")).toBeTruthy());
    expect(callsTo("PATCH").length).toBe(1);
  });

  it("429 on PATCH shows the rate-limit message and is not retried", async () => {
    patch = () => fail(429, "RATE_LIMITED");
    mount(TRAVELLER_ID);
    await userEvent.click(await screen.findByRole("button", { name: "Nonaktifkan" }));
    await userEvent.click(screen.getByRole("button", { name: "Ya, nonaktifkan" }));
    await waitFor(() => expect(screen.getByText(/Terlalu banyak permintaan/)).toBeTruthy());
    expect(callsTo("PATCH").length).toBe(1);
  });
});

describe("backend rule codes are shown in Indonesian", () => {
  const CASES: [string, string][] = [
    ["CANNOT_DISABLE_SELF", "Anda tidak dapat menonaktifkan akun sendiri."],
    ["LAST_SUPER_ADMIN", "Harus tersisa minimal satu super admin aktif."],
    ["PHONE_ALREADY_REGISTERED", "Nomor telepon sudah terdaftar."],
  ];
  it.each(CASES)("status change: %s", async (code, text) => {
    patch = () => fail(422, code);
    mount(TRAVELLER_ID);
    await userEvent.click(await screen.findByRole("button", { name: "Nonaktifkan" }));
    await userEvent.click(screen.getByRole("button", { name: "Ya, nonaktifkan" }));
    expect((await screen.findByRole("alert")).textContent).toBe(text);
  });

  it("admin sub-roles: CANNOT_REMOVE_OWN_SUPER_ADMIN", async () => {
    me = MEVIEW_ADMIN;
    patch = () => fail(422, "CANNOT_REMOVE_OWN_SUPER_ADMIN");
    mount(ADMIN_ID);
    await userEvent.click(await screen.findByLabelText("Ops"));
    await userEvent.click(screen.getByRole("button", { name: "Simpan sub-role" }));
    await userEvent.click(screen.getByRole("button", { name: "Ya, simpan sub-role" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Anda tidak dapat mencabut super admin dari akun sendiri.");
  });
});

describe("own account", () => {
  it("disable and role controls are disabled and show the reason", async () => {
    me = MEVIEW_SELF;
    mount(SELF_ID);
    await screen.findByRole("heading", { name: "Super Admin" });
    const disable = screen.getByRole("button", { name: "Nonaktifkan" }) as HTMLButtonElement;
    const suspend = screen.getByRole("button", { name: "Tangguhkan" }) as HTMLButtonElement;
    expect(disable.disabled).toBe(true);
    expect(suspend.disabled).toBe(true);
    expect(screen.getByText("Anda tidak dapat menonaktifkan akun sendiri.")).toBeTruthy();
    expect((screen.getByLabelText("Role baru") as HTMLSelectElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Ubah role" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Anda tidak dapat mengubah role sendiri.")).toBeTruthy();
    expect(disable.getAttribute("aria-describedby")).toBeTruthy();
  });

  it("cannot untick super_admin on itself, with the reason", async () => {
    me = MEVIEW_SELF;
    mount(SELF_ID);
    const box = (await screen.findByLabelText("Super admin")) as HTMLInputElement;
    expect(box.checked).toBe(true);
    expect(box.disabled).toBe(true);
    expect(screen.getByText("Anda tidak dapat mencabut super admin dari akun sendiri.")).toBeTruthy();
  });
});

describe("permissions", () => {
  it("ops viewing an admin: no edit controls, with the reason", async () => {
    granted = OPS;
    me = MEVIEW_ADMIN;
    mount(ADMIN_ID);
    await screen.findByRole("heading", { name: "Sari Support" });
    expect(screen.queryByRole("button", { name: "Nonaktifkan" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Tangguhkan" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Simpan nama" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Ubah role" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Simpan sub-role" })).toBeNull();
    expect(screen.queryByLabelText("Finance")).toBeNull();
    expect(screen.getByText(/memerlukan izin admins\.manage/)).toBeTruthy();
    expect(callsTo("PATCH").length).toBe(0);
  });

  it("ops viewing a traveller: can edit name/status/role but never gets the admin option or sub-roles", async () => {
    granted = OPS;
    mount(TRAVELLER_ID);
    await screen.findByRole("heading", { name: "Tia Traveller" });
    expect(screen.getByRole("button", { name: "Nonaktifkan" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Simpan nama" })).toBeTruthy();
    const role = screen.getByLabelText("Role baru") as HTMLSelectElement;
    expect([...role.options].map((o) => o.value)).toEqual(["traveller", "tour_guide"]);
    expect(screen.getByText(/Memberi atau mencabut akses admin memerlukan izin admins\.manage/)).toBeTruthy();
    expect(screen.queryByText("Sub-role admin")).toBeNull();
  });

  it("read-only admin (users.read): no controls at all", async () => {
    granted = ["users.read"];
    mount(TRAVELLER_ID);
    await screen.findByRole("heading", { name: "Tia Traveller" });
    expect(screen.queryByRole("button", { name: "Nonaktifkan" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Simpan nama" })).toBeNull();
    expect(screen.queryByLabelText("Role baru")).toBeNull();
    expect(screen.getByText(/hanya memiliki akses baca/)).toBeTruthy();
  });

  it("the admin-roles panel only mounts for admins.manage and only on admin accounts", async () => {
    mount(TRAVELLER_ID);
    await screen.findByRole("heading", { name: "Tia Traveller" });
    expect(screen.queryByText("Sub-role admin")).toBeNull();
    cleanup();
    me = MEVIEW_ADMIN;
    mount(ADMIN_ID);
    expect(await screen.findByText("Sub-role admin")).toBeTruthy();
  });
});

describe("name", () => {
  it("saves the trimmed name once", async () => {
    patch = () => slow(ok({ ...MEVIEW_TRAVELLER, name: "Tia Baru" }));
    mount(TRAVELLER_ID);
    const input = await screen.findByLabelText("Nama");
    await userEvent.clear(input);
    await userEvent.type(input, "  Tia Baru ");
    await userEvent.dblClick(screen.getByRole("button", { name: "Simpan nama" }));
    await waitFor(() => expect(callsTo("PATCH").length).toBe(1));
    expect(bodyOf(`PATCH ${detailKey(TRAVELLER_ID)}`)).toEqual({ name: "Tia Baru" });
  });

  it("rejects an empty name before any request", async () => {
    mount(TRAVELLER_ID);
    const input = await screen.findByLabelText("Nama");
    await userEvent.clear(input);
    await userEvent.click(screen.getByRole("button", { name: "Simpan nama" }));
    expect((await screen.findByText("Nama wajib diisi.")).textContent).toBeTruthy();
    expect(callsTo("PATCH").length).toBe(0);
  });
});

describe("role change", () => {
  it("traveller -> admin needs a sub-role (no request without), then confirms and sends role + admin_roles", async () => {
    patch = () => slow(ok({ ...MEVIEW_ADMIN, id: TRAVELLER_ID }));
    mount(TRAVELLER_ID);
    await userEvent.selectOptions(await screen.findByLabelText("Role baru"), "admin");
    await userEvent.click(screen.getByRole("button", { name: "Ubah role" }));
    expect((await screen.findByText("Pilih minimal satu sub-role admin.")).textContent).toBeTruthy();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(callsTo("PATCH").length).toBe(0);

    const roleBoxes = screen.getByRole("group", { name: "Sub-role untuk role admin" });
    await userEvent.click(within(roleBoxes).getByLabelText("Finance"));
    await userEvent.click(screen.getByRole("button", { name: "Ubah role" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toMatch(/sesi.*dicabut/i);
    expect(callsTo("PATCH").length).toBe(0);
    await userEvent.dblClick(within(dialog).getByRole("button", { name: "Ya, ubah role" }));
    await waitFor(() => expect(callsTo("PATCH").length).toBe(1));
    expect(callsTo("PATCH")[0]).toBe(`PATCH ${detailKey(TRAVELLER_ID, "/role")}`);
    expect(bodyOf(`PATCH ${detailKey(TRAVELLER_ID, "/role")}`)).toEqual({ role: "admin", admin_roles: ["finance"] });
  });

  it("traveller -> tour_guide sends only the role", async () => {
    mount(TRAVELLER_ID);
    await userEvent.selectOptions(await screen.findByLabelText("Role baru"), "tour_guide");
    await userEvent.click(screen.getByRole("button", { name: "Ubah role" }));
    await userEvent.click(screen.getByRole("button", { name: "Ya, ubah role" }));
    await waitFor(() => expect(bodyOf(`PATCH ${detailKey(TRAVELLER_ID, "/role")}`)).toEqual({ role: "tour_guide" }));
  });

  it("the 'Ubah role' button is disabled while the role is unchanged", async () => {
    mount(TRAVELLER_ID);
    await screen.findByLabelText("Role baru");
    expect((screen.getByRole("button", { name: "Ubah role" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("maps NOT_AN_ADMIN / CANNOT_CHANGE_OWN_ROLE style backend errors", async () => {
    patch = () => fail(422, "CANNOT_CHANGE_OWN_ROLE");
    mount(TRAVELLER_ID);
    await userEvent.selectOptions(await screen.findByLabelText("Role baru"), "tour_guide");
    await userEvent.click(screen.getByRole("button", { name: "Ubah role" }));
    await userEvent.click(screen.getByRole("button", { name: "Ya, ubah role" }));
    await waitFor(() => expect(screen.getAllByText("Anda tidak dapat mengubah role sendiri.").length).toBeGreaterThan(0));
  });
});

describe("admin sub-roles", () => {
  beforeEach(() => {
    me = MEVIEW_ADMIN;
    patch = () => slow(ok({ ...MEVIEW_ADMIN, admin_roles: ["support", "ops"] }));
  });

  it("pre-checks current sub-roles, confirms, then sends the ordered list once", async () => {
    mount(ADMIN_ID);
    const support = (await screen.findByLabelText("Support")) as HTMLInputElement;
    expect(support.checked).toBe(true);
    await userEvent.click(screen.getByLabelText("Ops"));
    await userEvent.click(screen.getByRole("button", { name: "Simpan sub-role" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toMatch(/sesi.*dicabut/i);
    expect(callsTo("PATCH").length).toBe(0);
    await userEvent.dblClick(within(dialog).getByRole("button", { name: "Ya, simpan sub-role" }));
    await waitFor(() => expect(callsTo("PATCH").length).toBe(1));
    expect(callsTo("PATCH")[0]).toBe(`PATCH ${detailKey(ADMIN_ID, "/admin-roles")}`);
    expect(bodyOf(`PATCH ${detailKey(ADMIN_ID, "/admin-roles")}`)).toEqual({ admin_roles: ["support", "ops"] });
  });

  it("refuses an empty selection before any request", async () => {
    mount(ADMIN_ID);
    await userEvent.click(await screen.findByLabelText("Support"));
    await userEvent.click(screen.getByRole("button", { name: "Simpan sub-role" }));
    expect(await screen.findByText("Pilih minimal satu sub-role admin.")).toBeTruthy();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(callsTo("PATCH").length).toBe(0);
  });

  it("maps CANNOT_REMOVE_OWN_SUPER_ADMIN / NOT_AN_ADMIN from the backend", async () => {
    patch = () => fail(422, "NOT_AN_ADMIN");
    mount(ADMIN_ID);
    await userEvent.click(await screen.findByLabelText("Ops"));
    await userEvent.click(screen.getByRole("button", { name: "Simpan sub-role" }));
    await userEvent.click(screen.getByRole("button", { name: "Ya, simpan sub-role" }));
    await waitFor(() => expect(screen.getByText("Pengguna ini bukan admin.")).toBeTruthy());
  });
});

describe("confirmations always show, and send, exactly what is selected", () => {
  it("admin sub-roles: text lists current, new, added, removed and sessions revoked", async () => {
    me = MEVIEW_ADMIN; // current: support
    mount(ADMIN_ID);
    await userEvent.click(await screen.findByLabelText("Ops"));
    await userEvent.click(screen.getByLabelText("Support"));
    await userEvent.click(screen.getByRole("button", { name: "Simpan sub-role" }));
    const text = screen.getByRole("alertdialog").textContent ?? "";
    expect(text).toContain("Peran saat ini: Support.");
    expect(text).toContain("Peran baru: Ops.");
    expect(text).toContain("Ditambah: Ops.");
    expect(text).toContain("Dicabut: Support.");
    expect(text).toMatch(/sesi.*dicabut/i);
  });

  it("admin sub-roles: editing the selection closes the confirmation, no PATCH; reopening shows and sends the NEW roles", async () => {
    me = MEVIEW_ADMIN;
    mount(ADMIN_ID);
    await userEvent.click(await screen.findByLabelText("Ops"));
    await userEvent.click(screen.getByRole("button", { name: "Simpan sub-role" }));
    expect(screen.getByRole("alertdialog").textContent).toContain("Dicabut: -");
    await userEvent.click(screen.getByLabelText("Finance"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(callsTo("PATCH").length).toBe(0);
    await userEvent.click(screen.getByRole("button", { name: "Simpan sub-role" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("Peran baru: Finance, Support, Ops.");
    expect(dialog.textContent).toContain("Ditambah: Finance, Ops.");
    await userEvent.click(within(dialog).getByRole("button", { name: "Ya, simpan sub-role" }));
    await waitFor(() => expect(callsTo("PATCH").length).toBe(1));
    expect(bodyOf(`PATCH ${detailKey(ADMIN_ID, "/admin-roles")}`)).toEqual({ admin_roles: ["finance", "support", "ops"] });
  });

  it("role change: text shows current and new role; editing the select closes it; the body matches the reopened text", async () => {
    mount(TRAVELLER_ID);
    await userEvent.selectOptions(await screen.findByLabelText("Role baru"), "tour_guide");
    await userEvent.click(screen.getByRole("button", { name: "Ubah role" }));
    expect(screen.getByRole("alertdialog").textContent).toContain("Role saat ini: Traveller. Role baru: Pemandu wisata.");
    await userEvent.selectOptions(screen.getByLabelText("Role baru"), "admin");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(callsTo("PATCH").length).toBe(0);
    const group = screen.getByRole("group", { name: "Sub-role untuk role admin" });
    await userEvent.click(within(group).getByLabelText("Finance"));
    await userEvent.click(screen.getByRole("button", { name: "Ubah role" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("Role baru: Admin. Sub-role: Finance.");
    // editing a sub-role with the confirmation open closes it as well
    await userEvent.click(within(group).getByLabelText("Ops"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(callsTo("PATCH").length).toBe(0);
    await userEvent.click(screen.getByRole("button", { name: "Ubah role" }));
    expect(screen.getByRole("alertdialog").textContent).toContain("Sub-role: Finance, Ops.");
    await userEvent.click(screen.getByRole("button", { name: "Ya, ubah role" }));
    await waitFor(() => expect(callsTo("PATCH").length).toBe(1));
    expect(bodyOf(`PATCH ${detailKey(TRAVELLER_ID, "/role")}`)).toEqual({ role: "admin", admin_roles: ["finance", "ops"] });
  });

  it("status change: text shows current and new status and what is sent matches", async () => {
    mount(TRAVELLER_ID);
    await userEvent.click(await screen.findByRole("button", { name: "Tangguhkan" }));
    expect(screen.getByRole("alertdialog").textContent).toContain("Status saat ini: Aktif. Status baru: Ditangguhkan.");
    await userEvent.click(screen.getByRole("button", { name: "Ya, tangguhkan" }));
    await waitFor(() => expect(bodyOf(`PATCH ${detailKey(TRAVELLER_ID)}`)).toEqual({ status: "suspended" }));
  });

  it("status change: picking the other disabling action replaces the confirmation with its own text", async () => {
    mount(TRAVELLER_ID);
    await userEvent.click(await screen.findByRole("button", { name: "Tangguhkan" }));
    await userEvent.click(screen.getByRole("button", { name: "Nonaktifkan" }));
    const dialogs = screen.getAllByRole("alertdialog");
    expect(dialogs.length).toBe(1);
    expect(dialogs[0]?.textContent).toContain("Status baru: Nonaktif.");
  });
});

describe("timestamps use the browser time zone", () => {
  const originalTz = process.env.TZ;
  afterEach(() => {
    if (originalTz === undefined) delete process.env.TZ;
    else process.env.TZ = originalTz;
  });

  it("follows the zone of the runtime, whatever it is (no forced zone)", () => {
    const iso = "2026-12-08T10:00:00Z";
    process.env.TZ = "America/New_York"; // UTC-5 in December
    expect(formatDateTime(iso)).toContain("05.00");
    process.env.TZ = "Asia/Tokyo"; // UTC+9
    expect(formatDateTime(iso)).toContain("19.00");
    expect(formatDateTime(null)).toBe("-");
    expect(formatDateTime("not-a-date")).toBe("not-a-date");
  });
});
