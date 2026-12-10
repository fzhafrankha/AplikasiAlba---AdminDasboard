import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { POST as login } from "./login/route";
import { POST as send } from "./mfa/email/send/route";
import { POST as verify } from "./mfa/verify/route";

const BASE = "http://backend.test/api/v1";
const ORIGIN = "http://localhost:3000";
const fetchMock = vi.fn<typeof fetch>();

beforeAll(() => {
  vi.stubEnv("TREVORA_API_BASE_URL", BASE);
  vi.stubEnv("TREVORA_BFF_SHARED_SECRET", "s".repeat(32));
});
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

function post(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`${ORIGIN}/api/auth/x`, {
    method: "POST",
    headers: { origin: ORIGIN, "content-type": "application/json", cookie: "trevora_mfa=mfa-token", ...headers },
    body: JSON.stringify(body),
  });
}

const sent = (): Record<string, unknown> => JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);

describe("emailed second factor routes", () => {
  it("login says when the email option exists", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ success: true, data: { mfa_required: true, mfa_token: "t", mfa_email_available: true } }),
    );
    const res = await login(post({ identifier: "a@trevora.test", password: "x" }));
    expect((await res.json()).data.mfa_email_available).toBe(true);
  });

  it("send uses the mfa cookie and relays the masked address", async () => {
    fetchMock.mockResolvedValue(Response.json({ success: true, data: { sent_to: "c***@backup.example" } }));
    const res = await send(post({}));
    expect((await res.json()).data.sent_to).toBe("c***@backup.example");
    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/auth/mfa/email/send`);
    expect(sent()).toEqual({ mfa_token: "mfa-token" });
  });

  it("send refuses a foreign origin or a missing mfa cookie without calling the backend", async () => {
    expect((await send(post({}, { origin: "http://evil.test" }))).status).toBe(403);
    expect((await send(post({}, { cookie: "" }))).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("verify passes the email method on, and only that method", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ success: false, error: { code: "INVALID_OTP", message: "x", details: null } }, { status: 400 }),
    );
    await verify(post({ code: "123456", method: "email" }));
    expect(sent()).toEqual({ mfa_token: "mfa-token", code: "123456", method: "email" });
    fetchMock.mockClear();
    expect((await verify(post({ code: "123456", method: "sms" }))).status).toBe(422);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
