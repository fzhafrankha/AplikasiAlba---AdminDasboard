// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ForgotForm } from "./forgot-form";

const fetchMock = vi.fn<typeof fetch>();
const ok = (): Response => Response.json({ success: true, data: {} });
const fail = (status: number, code: string): Response =>
  Response.json({ success: false, error: { code, message: "x", details: null } }, { status });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function bodyOf(call: number): unknown {
  return JSON.parse((fetchMock.mock.calls[call][1] as RequestInit).body as string);
}

async function requestCode(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.type(screen.getByLabelText("Email"), "a@trevora.test");
  await user.click(screen.getByRole("button", { name: "Kirim kode" }));
}

async function fillReset(user: ReturnType<typeof userEvent.setup>, password: string): Promise<void> {
  await user.type(await screen.findByLabelText("Kode 6 digit"), "123456");
  await user.type(screen.getByLabelText("Kata sandi baru"), password);
  await user.click(screen.getByRole("button", { name: "Ganti kata sandi" }));
}

describe("forgot password flow", () => {
  it("requests a code, sets the new password, then links back to login", async () => {
    const user = userEvent.setup();
    fetchMock.mockImplementation(async () => ok());
    render(<ForgotForm />);
    await requestCode(user);
    expect(await screen.findByText(/Kalau email itu terdaftar/)).toBeTruthy();
    await fillReset(user, "kata-sandi-baru");

    expect(await screen.findByText(/Kata sandi sudah diganti/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Masuk" }).getAttribute("href")).toBe("/login");
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/auth/forgot-password",
      "/api/auth/reset-password",
    ]);
    expect(bodyOf(0)).toEqual({ email: "a@trevora.test" });
    expect(bodyOf(1)).toEqual({ email: "a@trevora.test", code: "123456", new_password: "kata-sandi-baru" });
  });

  it("keeps the form and shows the reason when the code is wrong", async () => {
    const user = userEvent.setup();
    fetchMock.mockImplementation(async (url) => (url === "/api/auth/reset-password" ? fail(400, "INVALID_OTP") : ok()));
    render(<ForgotForm />);
    await requestCode(user);
    await fillReset(user, "kata-sandi-baru");

    expect((await screen.findByRole("alert")).textContent).toContain("Kode verifikasi salah");
    expect(screen.getByRole("button", { name: "Ganti kata sandi" })).toBeTruthy();
  });

  it("refuses a password under 8 characters without calling the server", async () => {
    const user = userEvent.setup();
    fetchMock.mockImplementation(async () => ok());
    render(<ForgotForm />);
    await requestCode(user);
    await fillReset(user, "pendek");

    expect(await screen.findByText("Minimal 8 karakter")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("server HTML cannot submit natively before hydration", () => {
    const html = renderToString(<ForgotForm />);
    expect(html).toMatch(/<form[^>]*method="post"/);
    expect(html.match(/<button[^>]*type="submit"[^>]*>/)?.[0]).toMatch(/\sdisabled/);
  });
});
