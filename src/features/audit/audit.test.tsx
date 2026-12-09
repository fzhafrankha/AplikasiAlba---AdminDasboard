// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { publicConfig } from "@/config/public";
import { makeQueryClient } from "@/lib/query";

let searchParams = new URLSearchParams();
const replace = vi.fn<(url: string, opts?: unknown) => void>();
vi.mock("next/navigation", () => ({
  useSearchParams: () => searchParams,
  useRouter: () => ({ replace }),
  usePathname: () => "/audit",
}));

import { AuditPage } from "./audit-page";
import { TEXT_PREVIEW_LENGTH } from "./constants";

const ACTOR = "6f1c0a52-3b0e-4f7e-9d0a-1b2c3d4e5f60";

// Shape of audit.Log (internal/platform/audit/audit.go): pointers -> null, metadata = raw JSON or null.
function backendLog(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    actor_user_id: ACTOR,
    action: "admin.update_setting",
    target_type: "setting",
    target_id: null,
    metadata: { key: "booking_hold_hours", value: 12 },
    ip: "203.0.113.7",
    request_id: "req-abc-123",
    created_at: "2026-12-09T03:04:05.123456Z",
    ...over,
  };
}

type Call = { path: string };
let calls: Call[] = [];
let rows: Record<string, unknown>[] | null;
let total: number;
let response: (() => Response) | null;
const fetchMock = vi.fn<typeof fetch>();

function failure(status: number, code: string): Response {
  return Response.json({ success: false, error: { code, message: "x", details: null } }, { status });
}

beforeEach(() => {
  searchParams = new URLSearchParams();
  replace.mockReset();
  calls = [];
  rows = [backendLog()];
  total = 1;
  response = null;
  fetchMock.mockReset();
  fetchMock.mockImplementation((input) => {
    calls.push({ path: String(input) });
    return Promise.resolve(response?.() ?? Response.json({ success: true, data: rows, meta: { page: 1, per_page: 20, total } }));
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function mount(client: QueryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })): void {
  render(
    <QueryClientProvider client={client}>
      <AuditPage />
    </QueryClientProvider>,
  );
}

const query = (i = 0): URLSearchParams => new URL(calls[i].path, "http://x").searchParams;

describe("audit list", () => {
  it("shows time (UTC as given + local), actor, action, target, IP and request id", async () => {
    mount();
    const table = await screen.findByRole("table", { name: "Log audit" });
    for (const header of ["Waktu", "Pelaku", "Aksi", "Target", "IP", "Request ID"]) {
      expect(within(table).getByRole("columnheader", { name: header })).toBeTruthy();
    }
    expect(within(table).getByText(/2026-12-09T03:04:05\.123456Z/)).toBeTruthy();
    expect(within(table).getByText(ACTOR)).toBeTruthy();
    expect(within(table).getByText("admin.update_setting")).toBeTruthy();
    expect(within(table).getByText("setting")).toBeTruthy();
    expect(within(table).getByText("203.0.113.7")).toBeTruthy();
    expect(within(table).getByText("req-abc-123")).toBeTruthy();
    expect(calls).toHaveLength(1);
    expect(calls[0].path.startsWith("/api/bff/admin/audit-logs?")).toBe(true);
    expect(query().get("page")).toBe("1");
    expect(query().get("per_page")).toBe(String(publicConfig.pageSize));
  });

  it("an empty result (backend sends data: null) is an empty state, not an error", async () => {
    rows = null;
    total = 0;
    mount();
    expect(await screen.findByText("Tidak ada log yang cocok.")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("sends the filters from the URL", async () => {
    searchParams = new URLSearchParams(`actor_user_id=${ACTOR}&action=admin.create_broadcast&date_from=2026-12-01&date_to=2026-12-09&page=2`);
    mount();
    await screen.findByRole("table", { name: "Log audit" });
    const q = query();
    expect(Object.fromEntries(q.entries())).toEqual({
      actor_user_id: ACTOR,
      action: "admin.create_broadcast",
      date_from: "2026-12-01",
      date_to: "2026-12-09",
      page: "2",
      per_page: String(publicConfig.pageSize),
    });
    expect((screen.getByLabelText("ID admin pelaku (UUID)") as HTMLInputElement).value).toBe(ACTOR);
  });

  it("paginates through the URL", async () => {
    total = 45;
    mount();
    await screen.findByRole("table", { name: "Log audit" });
    await userEvent.setup().click(screen.getByRole("button", { name: "Berikutnya" }));
    expect(replace).toHaveBeenCalledTimes(1);
    expect(new URLSearchParams(replace.mock.calls[0][0].split("?")[1]).get("page")).toBe("2");
  });

  it("does not poll", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mount();
    await screen.findByRole("table", { name: "Log audit" });
    await act(() => vi.advanceTimersByTimeAsync(publicConfig.pollIntervalMs * 3));
    expect(calls).toHaveLength(1);
  });
});

describe("audit filters are validated before any request", () => {
  it("date_from after date_to in the URL: alert, no request", async () => {
    searchParams = new URLSearchParams("date_from=2026-12-10&date_to=2026-12-01");
    mount();
    expect((await screen.findByRole("alert")).textContent).toMatch(/tidak boleh setelah/i);
    await new Promise((r) => setTimeout(r, 30));
    expect(calls).toHaveLength(0);
  });

  it.each([
    ["actor_user_id=not-a-uuid", /harus berupa UUID/],
    ["date_from=2026-13-01", /YYYY-MM-DD/],
    ["date_to=01-12-2026", /YYYY-MM-DD/],
    ["date_from=2026-02-30", /YYYY-MM-DD/],
  ])("%s is rejected without a request", async (qs, message) => {
    searchParams = new URLSearchParams(qs);
    mount();
    expect((await screen.findAllByText(message)).length).toBeGreaterThan(0);
    await new Promise((r) => setTimeout(r, 30));
    expect(calls).toHaveLength(0);
  });

  it("the form blocks Terapkan with from > to and does not navigate", async () => {
    mount();
    await screen.findByRole("table", { name: "Log audit" });
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Dari tanggal"), "2026-12-10");
    await user.type(screen.getByLabelText("Sampai tanggal"), "2026-12-01");
    await user.click(screen.getByRole("button", { name: "Terapkan" }));
    expect((await screen.findAllByRole("alert")).map((a) => a.textContent).join(" ")).toMatch(/tidak boleh setelah/i);
    expect(replace).not.toHaveBeenCalled();
    expect(calls).toHaveLength(1);
  });

  it("a valid form navigates with the filters and resets the page", async () => {
    searchParams = new URLSearchParams("page=3");
    mount();
    await screen.findByRole("table", { name: "Log audit" });
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Aksi"), "admin.create_broadcast");
    await user.type(screen.getByLabelText("Dari tanggal"), "2026-12-01");
    await user.click(screen.getByRole("button", { name: "Terapkan" }));
    const target = replace.mock.calls[0][0];
    expect(target.startsWith("/audit?")).toBe(true);
    expect(Object.fromEntries(new URLSearchParams(target.split("?")[1]).entries())).toEqual({
      action: "admin.create_broadcast",
      date_from: "2026-12-01",
    });
  });
});

describe("audit renders everything as plain text", () => {
  it("HTML in action, target and metadata is shown as text", async () => {
    rows = [
      backendLog({
        action: "<img src=x onerror=alert(1)>",
        target_type: "<b>t</b>",
        metadata: { note: "<script>alert(1)</script><img src=x onerror=alert(2)>" },
      }),
    ];
    mount();
    const table = await screen.findByRole("table", { name: "Log audit" });
    expect(within(table).getByText("<img src=x onerror=alert(1)>")).toBeTruthy();
    expect(within(table).getByText("<b>t</b>")).toBeTruthy();
    expect(within(table).getByText(/<script>alert\(1\)<\/script>/)).toBeTruthy();
    expect(table.querySelector("img, script, b")).toBeNull();
  });

  it("long metadata is truncated with an expand control", async () => {
    const big = "x".repeat(TEXT_PREVIEW_LENGTH * 3);
    rows = [backendLog({ metadata: { blob: big } })];
    mount();
    const table = await screen.findByRole("table", { name: "Log audit" });
    expect(within(table).queryByText(new RegExp(big))).toBeNull();
    const toggle = within(table).getByRole("button", { name: "Tampilkan semua" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    await userEvent.setup().click(toggle);
    expect(within(table).getByText(new RegExp(big))).toBeTruthy();
    expect(within(table).getByRole("button", { name: "Ringkas" }).getAttribute("aria-expanded")).toBe("true");
  });

  it("null metadata and null actor render as a dash", async () => {
    rows = [backendLog({ metadata: null, actor_user_id: null, ip: null, request_id: null, target_type: null })];
    mount();
    const table = await screen.findByRole("table", { name: "Log audit" });
    expect(within(table).getAllByText("-").length).toBeGreaterThanOrEqual(4);
  });
});

describe("audit backend failures (Review Focus 3)", () => {
  it("429: one request, message, no retry loop", async () => {
    response = () => failure(429, "RATE_LIMITED");
    mount(makeQueryClient());
    expect((await screen.findByRole("alert")).textContent).toMatch(/terlalu banyak/i);
    await new Promise((r) => setTimeout(r, 50));
    expect(calls).toHaveLength(1);
  });

  it("503: one retry then ErrorState", async () => {
    response = () => failure(503, "BACKEND_UNAVAILABLE");
    mount(makeQueryClient());
    await screen.findByRole("alert", undefined, { timeout: 5000 });
    expect(calls).toHaveLength(2);
  });

  it("keeps the loaded rows under an error banner when a reload fails", async () => {
    mount();
    await screen.findByRole("table", { name: "Log audit" });
    response = () => failure(503, "BACKEND_UNAVAILABLE");
    await userEvent.setup().click(screen.getByRole("button", { name: "Muat ulang" }));
    await waitFor(() => expect(screen.getAllByRole("alert").length).toBeGreaterThan(0));
    expect(screen.getByText("admin.update_setting")).toBeTruthy();
  });
});
