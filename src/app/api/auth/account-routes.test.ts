import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { POST as changePassword } from "./change-password/route";
import { POST as logoutAll } from "./logout-all/route";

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
    headers: { origin: ORIGIN, "content-type": "application/json", cookie: "trevora_at=access", ...headers },
    body: JSON.stringify(body),
  });
}

const valid = { current_password: "kata-sandi-lama", new_password: "kata-sandi-baru" };
const ok = (): Response => Response.json({ success: true, data: {} });
const cleared = (res: Response): boolean =>
  res.headers.getSetCookie().some((c) => c.startsWith("trevora_at=;") && c.includes("Max-Age=0"));

describe.each([
  ["change-password", changePassword, valid],
  ["logout-all", logoutAll, {}],
] as const)("POST /api/auth/%s", (path, route, body) => {
  it("calls the backend as the admin and clears the session on success", async () => {
    fetchMock.mockResolvedValue(ok());
    const res = await route(post(body));
    expect(res.status).toBe(200);
    expect(cleared(res)).toBe(true);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE}/auth/${path}`);
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer access");
  });

  it("relays a backend error and keeps the session", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ success: false, error: { code: "INVALID_PASSWORD", message: "x", details: null } }, { status: 401 }),
    );
    const res = await route(post(body));
    expect(res.status).toBe(401);
    expect(cleared(res)).toBe(false);
    expect((await res.json()).error.code).toBe("INVALID_PASSWORD");
  });

  it("refuses a foreign origin or a missing session without calling the backend", async () => {
    expect((await route(post(body, { origin: "http://evil.test" }))).status).toBe(403);
    const anonymous = await route(post(body, { cookie: "" }));
    expect(anonymous.status).toBe(401);
    // INVALID_TOKEN makes the browser refresh once and retry.
    expect((await anonymous.json()).error.code).toBe("INVALID_TOKEN");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("POST /api/auth/change-password body", () => {
  it("rejects a short new password", async () => {
    expect((await changePassword(post({ ...valid, new_password: "pendek" }))).status).toBe(422);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
