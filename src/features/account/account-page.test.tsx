// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setRedirectToLogin } from "@/lib/api";
import { SessionProvider, useSession } from "@/lib/permissions";
import { QueryProvider } from "@/lib/query";

import { AccountPage } from "./account-page";

const fetchMock = vi.fn<typeof fetch>();
const redirect = vi.fn();
let name = "Admin Lama";
let backup = { email: "", verified: false };

const ok = (data: unknown = {}): Response => Response.json({ success: true, data });
const fail = (status: number, code: string): Response =>
  Response.json({ success: false, error: { code, message: "x", details: null } }, { status });
const session = (): Response =>
  ok({ user: { id: "u1", name, email: "admin@trevora.test", role: "admin", admin_roles: ["super_admin"] } });

let answer: (url: string, init?: RequestInit) => Response;

beforeEach(() => {
  name = "Admin Lama";
  backup = { email: "", verified: false };
  answer = () => ok();
  redirect.mockReset();
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url, init) => {
    if (url === "/api/auth/session") return session();
    if (url === "/api/bff/me/mfa-email" && init?.method === undefined) return ok(backup);
    return answer(url as string, init);
  });
  vi.stubGlobal("fetch", fetchMock);
  setRedirectToLogin(redirect);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// Stands in for the shell header, which shows the session name.
function HeaderName(): React.JSX.Element {
  return <p data-testid="header-name">{useSession().user?.name}</p>;
}

async function open(): Promise<ReturnType<typeof userEvent.setup>> {
  const user = userEvent.setup();
  render(
    <QueryProvider>
      <SessionProvider>
        <HeaderName />
        <Gate />
      </SessionProvider>
    </QueryProvider>,
  );
  await screen.findByLabelText("Nama");
  return user;
}

// The real shell renders pages only while the session is ready.
function Gate(): React.JSX.Element | null {
  return useSession().status === "ready" ? <AccountPage /> : null;
}

// Page loads are left out: these tests care about what the admin's actions send.
const LOADS = new Set(["/api/auth/session", "/api/bff/me/mfa-email"]);
const calls = (): string[] =>
  fetchMock.mock.calls.filter(([url, init]) => !LOADS.has(url as string) || init?.method !== undefined).map(([url]) => url as string);

async function fillPassword(user: ReturnType<typeof userEvent.setup>, next: string, again: string): Promise<void> {
  await user.type(screen.getByLabelText("Kata sandi saat ini"), "kata-sandi-lama");
  await user.type(screen.getByLabelText("Kata sandi baru"), next);
  await user.type(screen.getByLabelText("Ulangi kata sandi baru"), again);
  await user.click(screen.getByRole("button", { name: "Ganti kata sandi" }));
}

describe("account page", () => {
  it("saves the name, keeps the notice and updates the header", async () => {
    answer = () => {
      name = "Admin Baru";
      return ok();
    };
    const user = await open();
    expect(screen.getByText("admin@trevora.test")).toBeTruthy();
    const input = screen.getByLabelText("Nama");
    await user.clear(input);
    await user.type(input, "  Admin Baru ");
    await user.click(screen.getByRole("button", { name: "Simpan nama" }));

    expect(await screen.findByText("Nama diperbarui.")).toBeTruthy();
    await vi.waitFor(() => expect(screen.getByTestId("header-name").textContent).toBe("Admin Baru"));
    expect(screen.getByText("Nama diperbarui.")).toBeTruthy();
    const patch = fetchMock.mock.calls.find(([url]) => url === "/api/bff/me")!;
    expect(patch[1]?.method).toBe("PATCH");
    expect(JSON.parse(patch[1]?.body as string)).toEqual({ name: "Admin Baru" });
  });

  it("checks the new password before sending anything", async () => {
    const user = await open();
    await fillPassword(user, "pendek", "pendek");
    expect(screen.getByRole("alert").textContent).toMatch(/minimal 10/);
    await user.clear(screen.getByLabelText("Kata sandi saat ini"));
    await user.clear(screen.getByLabelText("Kata sandi baru"));
    await user.clear(screen.getByLabelText("Ulangi kata sandi baru"));
    await fillPassword(user, "kata-sandi-baru", "kata-sandi-beda");
    expect(screen.getByRole("alert").textContent).toMatch(/tidak sama/);
    expect(calls()).toEqual([]);
  });

  it("shows a wrong current password and stays signed in", async () => {
    answer = () => fail(401, "INVALID_PASSWORD");
    const user = await open();
    await fillPassword(user, "kata-sandi-baru", "kata-sandi-baru");
    expect(await screen.findByText("Kata sandi salah.")).toBeTruthy();
    expect(redirect).not.toHaveBeenCalled();
  });

  it("changes the password then sends the admin to log in again", async () => {
    const user = await open();
    await fillPassword(user, "kata-sandi-baru", "kata-sandi-baru");
    await user.click(await screen.findByRole("button", { name: "Masuk lagi" }));
    expect(redirect).toHaveBeenCalledOnce();
    const sent = fetchMock.mock.calls.find(([url]) => url === "/api/auth/change-password")!;
    expect(JSON.parse(sent[1]?.body as string)).toEqual({
      current_password: "kata-sandi-lama",
      new_password: "kata-sandi-baru",
    });
  });

  it("signs out everywhere only after confirming", async () => {
    const user = await open();
    await user.click(screen.getByRole("button", { name: "Keluar dari semua perangkat" }));
    expect(calls()).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Ya, keluarkan semua" }));
    await vi.waitFor(() => expect(redirect).toHaveBeenCalledOnce());
    expect(calls()).toContain("/api/auth/logout-all");
  });
});

describe("backup email", () => {
  it("registers an address with the password, then confirms it with the mailed code", async () => {
    answer = (url) => {
      backup = { email: "c@backup.example", verified: url === "/api/bff/me/mfa-email/verify" };
      return ok();
    };
    const user = await open();
    await user.type(await screen.findByLabelText("Alamat email cadangan"), "c@backup.example");
    await user.type(screen.getByLabelText("Kata sandi akun"), "kata-sandi-lama");
    await user.click(screen.getByRole("button", { name: "Kirim kode" }));

    expect(await screen.findByText(/belum diverifikasi/)).toBeTruthy();
    await user.type(screen.getByLabelText("Kode dari email cadangan"), "123456");
    await user.click(screen.getByRole("button", { name: "Verifikasi email" }));
    expect(await screen.findByText(/c@backup\.example · aktif/)).toBeTruthy();

    const posts = fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");
    expect(posts.map(([url, init]) => [url, JSON.parse(init?.body as string)])).toEqual([
      ["/api/bff/me/mfa-email", { email: "c@backup.example", current_password: "kata-sandi-lama" }],
      ["/api/bff/me/mfa-email/verify", { code: "123456" }],
    ]);
  });
});

