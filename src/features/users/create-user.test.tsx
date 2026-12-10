// @vitest-environment jsdom
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Permission } from "@/lib/permissions";

let granted: Permission[] = [];
vi.mock("@/lib/permissions", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/permissions")>()),
  useCan: (...perms: Permission[]) => perms.some((p) => granted.includes(p)),
  useSession: () => ({ status: "ready", user: { id: SELF_ID, name: "x", email: "x", role: "admin", admin_roles: [], permissions: [] }, permissions: new Set(granted), adminRoles: [], error: null, reload: () => undefined }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/users",
  useSearchParams: () => new URLSearchParams(),
}));

import { bodyOf, callsTo, fail, json, ok, renderWithClient, routeFetch } from "./test-utils";
import { listBody, OTHER_ADMIN, SELF_ID, TRAVELLER } from "./test-fixtures";
import { UsersPage } from "./users-page";

const CREATE = "POST /api/bff/admin/users";
const VALID_PASSWORD = "correct-horse-battery";
let createResponse: () => Response;

beforeEach(() => {
  granted = ["users.read", "users.write", "admins.manage"];
  createResponse = () => ok(OTHER_ADMIN, 201);
  routeFetch((key) => {
    if (key.startsWith("GET /api/bff/admin/users?")) return json(listBody([TRAVELLER]));
    if (key === CREATE) return createResponse();
    return undefined;
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function openAdminForm(): Promise<ReturnType<typeof userEvent.setup>> {
  const user = userEvent.setup();
  renderWithClient(<UsersPage />);
  await user.click(await screen.findByRole("button", { name: "Tambah admin" }));
  return user;
}

async function fill(user: ReturnType<typeof userEvent.setup>, password: string): Promise<void> {
  await user.type(screen.getByLabelText("Nama"), "Sari Baru");
  await user.type(screen.getByLabelText("Email"), "sari.baru@trevora.test");
  await user.type(screen.getByLabelText("Password"), password);
}

describe("create account form", () => {
  it("password field: new-password autocomplete, hidden by default, show/hide toggle", async () => {
    const user = await openAdminForm();
    const field = screen.getByLabelText("Password") as HTMLInputElement;
    expect(field.type).toBe("password");
    expect(field.getAttribute("autocomplete")).toBe("new-password");
    await user.click(screen.getByRole("button", { name: "Tampilkan password" }));
    expect(field.type).toBe("text");
    await user.click(screen.getByRole("button", { name: "Sembunyikan password" }));
    expect(field.type).toBe("password");
  });

  it("rejects a password shorter than 10 characters before any request", async () => {
    const user = await openAdminForm();
    await fill(user, "short-9ch");
    await user.click(screen.getByLabelText("Support"));
    await user.click(screen.getByRole("button", { name: "Buat akun" }));
    expect((await screen.findByRole("alert")).textContent).toContain("minimal 10 karakter");
    expect(callsTo(CREATE).length).toBe(0);
  });

  it("rejects a new admin without any admin role before any request", async () => {
    const user = await openAdminForm();
    await fill(user, VALID_PASSWORD);
    await user.click(screen.getByRole("button", { name: "Buat akun" }));
    expect((await screen.findByRole("alert")).textContent).toContain("sub-role");
    expect(callsTo(CREATE).length).toBe(0);
  });

  it("creates an admin with role=admin and the chosen sub-roles, and never echoes the password", async () => {
    const user = await openAdminForm();
    await fill(user, VALID_PASSWORD);
    await user.click(screen.getByLabelText("Support"));
    await user.click(screen.getByRole("button", { name: "Buat akun" }));
    await screen.findByText(/Akun dibuat/);
    expect(bodyOf(CREATE)).toEqual({
      role: "admin",
      admin_roles: ["support"],
      name: "Sari Baru",
      email: "sari.baru@trevora.test",
      password: VALID_PASSWORD,
    });
    expect(document.body.innerHTML).not.toContain(VALID_PASSWORD);
    expect(document.body.textContent).toContain("TOTP");
  });

  it("double click on 'Buat akun' sends exactly one POST", async () => {
    const user = await openAdminForm();
    await fill(user, VALID_PASSWORD);
    await user.click(screen.getByLabelText("Ops"));
    await user.dblClick(screen.getByRole("button", { name: "Buat akun" }));
    await screen.findByText(/Akun dibuat/);
    expect(callsTo(CREATE).length).toBe(1);
  });

  it("the plain-user form creates a traveller or tour guide, never an admin option", async () => {
    granted = ["users.read", "users.write"];
    const user = userEvent.setup();
    renderWithClient(<UsersPage />);
    await user.click(await screen.findByRole("button", { name: "Tambah pengguna" }));
    const role = screen.getByLabelText("Role akun") as HTMLSelectElement;
    expect([...role.options].map((o) => o.value)).toEqual(["traveller", "tour_guide"]);
    expect(screen.queryByLabelText("Support")).toBeNull();
    await fill(user, VALID_PASSWORD);
    await user.selectOptions(role, "tour_guide");
    await user.click(screen.getByRole("button", { name: "Buat akun" }));
    await screen.findByText(/Akun dibuat/);
    expect(bodyOf(CREATE)).toEqual({ role: "tour_guide", name: "Sari Baru", email: "sari.baru@trevora.test", password: VALID_PASSWORD });
  });

  it("maps EMAIL_ALREADY_REGISTERED and keeps the form open", async () => {
    createResponse = () => fail(409, "EMAIL_ALREADY_REGISTERED");
    const user = await openAdminForm();
    await fill(user, VALID_PASSWORD);
    await user.click(screen.getByLabelText("Support"));
    await user.click(screen.getByRole("button", { name: "Buat akun" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Email sudah terdaftar."));
    expect(screen.getByRole("button", { name: "Buat akun" })).toBeTruthy();
  });

  it("maps a server-side ADMIN_ROLES_REQUIRED", async () => {
    createResponse = () => fail(422, "ADMIN_ROLES_REQUIRED");
    const user = await openAdminForm();
    await fill(user, VALID_PASSWORD);
    await user.click(screen.getByLabelText("Support"));
    await user.click(screen.getByRole("button", { name: "Buat akun" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Admin wajib memiliki minimal satu sub-role."));
  });
});
