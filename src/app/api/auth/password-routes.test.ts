import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { POST as forgot } from "./forgot-password/route";
import { POST as reset } from "./reset-password/route";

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

function post(body: unknown, origin: string = ORIGIN): Request {
  return new Request(`${ORIGIN}/api/auth/x`, {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const valid = { email: "a@trevora.test", code: "123456", new_password: "kata-sandi-baru" };

describe.each([
  ["forgot-password", forgot, { email: valid.email }],
  ["reset-password", reset, valid],
] as const)("POST /api/auth/%s", (path, route, body) => {
  it("forwards the body to the backend and relays the answer", async () => {
    fetchMock.mockResolvedValue(Response.json({ success: true, data: { ok: true } }));
    const res = await route(post(body));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE}/auth/${path}`);
    expect(JSON.parse(init.body as string)).toEqual(body);
  });

  it("relays backend errors", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ success: false, error: { code: "INVALID_OTP", message: "x", details: null } }, { status: 400 }),
    );
    const res = await route(post(body));
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("INVALID_OTP");
  });

  it("rejects a foreign origin and a bad body without calling the backend", async () => {
    expect((await route(post(body, "http://evil.test"))).status).toBe(403);
    expect((await route(post({}))).status).toBe(422);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
