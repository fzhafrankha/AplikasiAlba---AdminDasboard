// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LoginForm } from "./login-form";

const replace = vi.fn();
const router = { replace }; // stable identity, like Next's real router
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const fetchMock = vi.fn<typeof fetch>();
type Handler = (init: RequestInit | undefined) => Response;
let handlers: Record<string, Handler> = {};

function ok(data: unknown): Handler {
  return () => Response.json({ success: true, data });
}
function fail(status: number, code: string): Handler {
  return () => Response.json({ success: false, error: { code, message: "x", details: null } }, { status });
}
function callsTo(path: string): RequestInit[] {
  return fetchMock.mock.calls.filter(([url]) => url === path).map(([, init]) => init ?? {});
}

const SECRET = "JBSWY3DPEHPK3PXP";
const OTPAUTH = `otpauth://totp/Trevora:a@trevora.test?secret=${SECRET}`;

beforeEach(() => {
  replace.mockReset();
  fetchMock.mockReset();
  handlers = { "/api/auth/session": fail(401, "UNAUTHENTICATED") };
  fetchMock.mockImplementation((url, init) => {
    const handler = handlers[String(url)];
    return Promise.resolve(handler ? handler(init) : fail(404, "ROUTE_NOT_FOUND")(init));
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function submitCredentials(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.type(screen.getByLabelText("Email atau nomor HP"), "a@trevora.test");
  await user.type(screen.getByLabelText("Kata sandi"), "pw-123456");
  await user.click(screen.getByRole("button", { name: "Masuk" }));
}

async function toMfaStep(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  handlers["/api/auth/login"] = ok({ mfa_required: true, mfa_setup_required: false });
  render(<LoginForm />);
  await submitCredentials(user);
  await screen.findByLabelText("Kode verifikasi 6 digit");
}

describe("login flow", () => {
  it("first-time admin: shows the setup screen with secret and QR, then verifies and redirects to /", async () => {
    const user = userEvent.setup();
    handlers["/api/auth/login"] = ok({ mfa_required: true, mfa_setup_required: true });
    handlers["/api/auth/mfa/setup"] = ok({ secret: SECRET, otpauth_url: OTPAUTH });
    handlers["/api/auth/mfa/verify"] = ok({ user: { id: "u1", role: "admin" } });
    const { container } = render(<LoginForm />);
    await submitCredentials(user);

    expect(await screen.findByText(SECRET)).toBeTruthy();
    expect(container.querySelector("svg")).not.toBeNull();
    // credentials body carries only identifier/password
    expect(JSON.parse(callsTo("/api/auth/login")[0].body as string)).toEqual({
      identifier: "a@trevora.test",
      password: "pw-123456",
    });

    await user.type(screen.getByLabelText("Kode verifikasi 6 digit"), "123456");
    await user.click(screen.getByRole("button", { name: "Verifikasi" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    // the form never holds mfa_token: only the code goes out
    expect(JSON.parse(callsTo("/api/auth/mfa/verify")[0].body as string)).toEqual({ code: "123456" });
  });

  it("enrolled admin: goes straight to the code step without calling setup", async () => {
    const user = userEvent.setup();
    handlers["/api/auth/mfa/verify"] = ok({ user: { id: "u1", role: "admin" } });
    await toMfaStep(user);
    expect(callsTo("/api/auth/mfa/setup")).toHaveLength(0);
    await user.type(screen.getByLabelText("Kode verifikasi 6 digit"), "123456");
    await user.click(screen.getByRole("button", { name: "Verifikasi" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
  });

  it("INVALID_TOTP: shows the message and empties the field", async () => {
    const user = userEvent.setup();
    handlers["/api/auth/mfa/verify"] = fail(401, "INVALID_TOTP");
    await toMfaStep(user);
    const field = screen.getByLabelText("Kode verifikasi 6 digit") as HTMLInputElement;
    await user.type(field, "123456");
    await user.click(screen.getByRole("button", { name: "Verifikasi" }));

    expect(await screen.findByText("Kode salah atau sudah dipakai")).toBeTruthy();
    expect(field.value).toBe("");
    expect(replace).not.toHaveBeenCalled();
  });

  it("TOO_MANY_MFA_ATTEMPTS: locks the button with the matching message", async () => {
    const user = userEvent.setup();
    handlers["/api/auth/mfa/verify"] = fail(429, "TOO_MANY_MFA_ATTEMPTS");
    await toMfaStep(user);
    await user.type(screen.getByLabelText("Kode verifikasi 6 digit"), "123456");
    await user.click(screen.getByRole("button", { name: "Verifikasi" }));

    expect(await screen.findByText(/Terlalu banyak percobaan kode/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Verifikasi" }) as HTMLButtonElement).disabled).toBe(true);
    expect(callsTo("/api/auth/mfa/verify")).toHaveLength(1); // no automatic retry
  });

  it("rejects non-digit and wrong-length codes before any request", async () => {
    const user = userEvent.setup();
    await toMfaStep(user);
    const field = screen.getByLabelText("Kode verifikasi 6 digit");
    for (const bad of ["12ab56", "12345"]) {
      await user.clear(field);
      await user.type(field, bad);
      await user.click(screen.getByRole("button", { name: "Verifikasi" }));
      expect(await screen.findByText("Kode harus 6 digit angka")).toBeTruthy();
    }
    expect(callsTo("/api/auth/mfa/verify")).toHaveLength(0);
  });

  it("INVALID_MFA_TOKEN sends the user back to the credentials step with a message", async () => {
    const user = userEvent.setup();
    handlers["/api/auth/mfa/verify"] = fail(401, "INVALID_MFA_TOKEN");
    await toMfaStep(user);
    await user.type(screen.getByLabelText("Kode verifikasi 6 digit"), "123456");
    await user.click(screen.getByRole("button", { name: "Verifikasi" }));
    expect(await screen.findByText(/Sesi verifikasi berakhir/)).toBeTruthy();
    expect(screen.getByLabelText("Kata sandi")).toBeTruthy();
  });

  it("shows the message for wrong credentials and for non-admin accounts", async () => {
    const user = userEvent.setup();
    handlers["/api/auth/login"] = fail(401, "INVALID_CREDENTIALS");
    render(<LoginForm />);
    await submitCredentials(user);
    expect(await screen.findByText("Email/nomor HP atau kata sandi salah")).toBeTruthy();

    handlers["/api/auth/login"] = fail(403, "NOT_ADMIN");
    await user.click(screen.getByRole("button", { name: "Masuk" }));
    expect(await screen.findByText("Akun ini tidak memiliki akses ke dasbor admin")).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  it("does not send a request when credentials are empty", async () => {
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.click(screen.getByRole("button", { name: "Masuk" }));
    expect(await screen.findAllByText("Wajib diisi")).toHaveLength(2);
    expect(callsTo("/api/auth/login")).toHaveLength(0);
  });

  it("redirects to / when /api/auth/session says the user is already logged in", async () => {
    handlers["/api/auth/session"] = ok({ user: { id: "u1", role: "admin" } });
    render(<LoginForm />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
  });

  it("stays on the form when the session check fails (trevora_exp is never trusted)", async () => {
    render(<LoginForm />);
    expect(await screen.findByLabelText("Kata sandi")).toBeTruthy();
    await waitFor(() => expect(callsTo("/api/auth/session")).toHaveLength(1));
    expect(replace).not.toHaveBeenCalled();
  });
});

describe("forgot password link", () => {
  it("points from the login form to /forgot-password", () => {
    render(<LoginForm />);
    expect(screen.getByRole("link", { name: "Lupa kata sandi?" }).getAttribute("href")).toBe("/forgot-password");
  });
});

describe("emailed second factor", () => {
  it("is not offered unless the backend says so", async () => {
    await toMfaStep(userEvent.setup());
    expect(screen.queryByRole("button", { name: /email cadangan/ })).toBeNull();
  });

  it("sends a code on request and verifies it as the email method", async () => {
    const user = userEvent.setup();
    handlers["/api/auth/login"] = ok({ mfa_required: true, mfa_setup_required: false, mfa_email_available: true });
    handlers["/api/auth/mfa/email/send"] = ok({ sent_to: "c***@backup.example" });
    handlers["/api/auth/mfa/verify"] = ok({ user: { id: "u1", role: "admin" } });
    render(<LoginForm />);
    await submitCredentials(user);

    await user.click(await screen.findByRole("button", { name: /Pakai email cadangan/ }));
    // Nothing is mailed until asked, so a code already in the inbox can still be typed in.
    expect(callsTo("/api/auth/mfa/email/send")).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Kirim kode" }));
    expect(await screen.findByText(/c\*\*\*@backup\.example/)).toBeTruthy();
    await user.type(screen.getByLabelText("Kode dari email 6 digit"), "123456");
    await user.click(screen.getByRole("button", { name: "Verifikasi" }));

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    expect(JSON.parse(callsTo("/api/auth/mfa/verify")[0].body as string)).toEqual({ code: "123456", method: "email" });
  });
});
