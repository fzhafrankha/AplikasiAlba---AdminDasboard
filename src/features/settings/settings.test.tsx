// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { makeQueryClient } from "@/lib/query";
import type { Permission } from "@/lib/permissions";

let granted: Permission[] = [];
vi.mock("@/lib/permissions", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/permissions")>()),
  useCan: (...perms: Permission[]) => perms.some((p) => granted.includes(p)),
}));

import {
  COMMISSION_MAX,
  CURRENCIES_MAX_COUNT,
  HOLD_HOURS_MAX,
  HOLD_HOURS_MIN,
} from "./constants";
import { SETTINGS_KEY } from "./queries";
import { SettingsPage } from "./settings-page";

// GET /admin/settings = map key -> raw JSON value (settings.Service.All). Seed values: migrations/000001_core.up.sql.
function seedSettings(): Record<string, unknown> {
  return {
    commission_rate_default: 10,
    refund_policy: {
      tiers: [
        { min_hours_before: 168, percent: 100 },
        { min_hours_before: 48, percent: 50 },
        { min_hours_before: 0, percent: 0 },
      ],
    },
    supported_currencies: ["IDR", "USD", "SGD", "MYR", "PHP", "THB", "VND"],
    booking_hold_hours: 24,
  };
}

type Call = { method: string; path: string; body: unknown };
let calls: Call[] = [];
let store: Record<string, unknown>;
let getResponse: (() => Response) | null;
let putResponse: (() => Response) | null;
let putDelayMs = 0;
const fetchMock = vi.fn<typeof fetch>();

const KEY_BY_PATH: Record<string, string> = {
  "commission-rate": "commission_rate_default",
  "refund-policy": "refund_policy",
  "supported-currencies": "supported_currencies",
  "booking-hold-hours": "booking_hold_hours",
};
const BODY_FIELD: Record<string, string> = {
  "commission-rate": "rate",
  "refund-policy": "tiers",
  "supported-currencies": "currencies",
  "booking-hold-hours": "hours",
};

function failure(status: number, code: string): Response {
  return Response.json({ success: false, error: { code, message: "x", details: null } }, { status });
}

beforeEach(() => {
  granted = ["settings.write"];
  calls = [];
  store = seedSettings();
  getResponse = null;
  putResponse = null;
  putDelayMs = 0;
  fetchMock.mockReset();
  fetchMock.mockImplementation((input, init) => {
    const path = String(input);
    const method = init?.method ?? "GET";
    const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({ method, path, body });
    if (method === "GET" && path === "/api/bff/admin/settings") {
      return Promise.resolve(getResponse?.() ?? Response.json({ success: true, data: store }));
    }
    const put = /^\/api\/bff\/admin\/settings\/([a-z-]+)$/.exec(path);
    if (method === "PUT" && put) {
      if (putResponse) return Promise.resolve(putResponse());
      const name = put[1];
      const sent = body as Record<string, unknown>;
      store = {
        ...store,
        [KEY_BY_PATH[name]]: name === "refund-policy" ? { tiers: sent.tiers } : sent[BODY_FIELD[name]],
      };
      return new Promise((resolve) => setTimeout(() => resolve(Response.json({ success: true, data: store })), putDelayMs));
    }
    return Promise.resolve(failure(404, "NOT_FOUND"));
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const puts = (): Call[] => calls.filter((c) => c.method === "PUT");

function mount(client: QueryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })): void {
  render(
    <QueryClientProvider client={client}>
      <SettingsPage />
    </QueryClientProvider>,
  );
}

async function loaded(): Promise<void> {
  await screen.findByLabelText("Komisi default (%)");
}

describe("settings: display", () => {
  it("shows all four settings with the values from the backend, tiers sorted descending", async () => {
    mount();
    await loaded();
    expect(screen.getByLabelText("Komisi default (%)")).toHaveProperty("value", "10");
    expect(screen.getByLabelText("Mata uang yang didukung")).toHaveProperty("value", "IDR, USD, SGD, MYR, PHP, THB, VND");
    expect(screen.getByLabelText("Lama penahanan booking (jam)")).toHaveProperty("value", "24");
    const hours = [1, 2, 3].map((n) => (screen.getByLabelText(`Jam minimal tier ${n}`) as HTMLInputElement).value);
    expect(hours).toEqual(["168", "48", "0"]);
  });

  it("shows tiers in descending order even when the backend returns them unsorted", async () => {
    store.refund_policy = { tiers: [{ min_hours_before: 0, percent: 0 }, { min_hours_before: 48, percent: 50 }, { min_hours_before: 168, percent: 100 }] };
    mount();
    await loaded();
    expect((screen.getByLabelText("Jam minimal tier 1") as HTMLInputElement).value).toBe("168");
    expect((screen.getByLabelText("Jam minimal tier 3") as HTMLInputElement).value).toBe("0");
  });

  it("explains what each setting affects and warns about the bank account before adding a currency", async () => {
    mount();
    await loaded();
    expect(screen.getByText(/rekening bank platform yang aktif/i)).toBeTruthy();
    expect(screen.getAllByText(/Berlaku untuk/i).length).toBeGreaterThanOrEqual(4);
  });
});

describe("settings: read-only role", () => {
  it("sees the values but no save/add/remove buttons, and sends no PUT", async () => {
    granted = [];
    mount();
    await loaded();
    expect(screen.getByLabelText("Lama penahanan booking (jam)")).toHaveProperty("value", "24");
    expect(screen.queryByRole("button", { name: /simpan/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /tambah tier/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /hapus tier/i })).toBeNull();
    expect(puts()).toHaveLength(0);
  });
});

describe("settings: validation happens before any request", () => {
  it("rejects hold hours 73 (limit is the named constant)", async () => {
    expect(HOLD_HOURS_MAX).toBe(72);
    mount();
    await loaded();
    const user = userEvent.setup();
    const field = screen.getByLabelText("Lama penahanan booking (jam)");
    await user.clear(field);
    await user.type(field, String(HOLD_HOURS_MAX + 1));
    await user.click(screen.getByRole("button", { name: "Simpan lama penahanan" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/1 sampai 72/);
    expect(puts()).toHaveLength(0);
  });

  it.each(["0", "", "1.5", "abc"])("rejects hold hours %j", async (value) => {
    expect(HOLD_HOURS_MIN).toBe(1);
    mount();
    await loaded();
    const user = userEvent.setup();
    const field = screen.getByLabelText("Lama penahanan booking (jam)");
    await user.clear(field);
    if (value) await user.type(field, value);
    await user.click(screen.getByRole("button", { name: "Simpan lama penahanan" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(puts()).toHaveLength(0);
  });

  it.each(["100.5", "-1", "", "abc", "10%"])("rejects commission %j", async (value) => {
    expect(COMMISSION_MAX).toBe(100);
    mount();
    await loaded();
    const user = userEvent.setup();
    const field = screen.getByLabelText("Komisi default (%)");
    await user.clear(field);
    if (value) await user.type(field, value);
    await user.click(screen.getByRole("button", { name: "Simpan komisi" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(puts()).toHaveLength(0);
  });

  it("rejects a refund policy without a tier with min_hours_before 0", async () => {
    mount();
    await loaded();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Hapus tier 3" })); // the 0 h tier
    await user.click(screen.getByRole("button", { name: "Simpan kebijakan refund" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/0 jam/);
    expect(puts()).toHaveLength(0);
  });

  it("rejects an empty tier list", async () => {
    mount();
    await loaded();
    const user = userEvent.setup();
    for (let n = 3; n >= 1; n -= 1) await user.click(screen.getByRole("button", { name: `Hapus tier ${n}` }));
    await user.click(screen.getByRole("button", { name: "Simpan kebijakan refund" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/minimal satu tier/i);
    expect(puts()).toHaveLength(0);
  });

  it("rejects duplicate min_hours_before, percent above 100 and fractional hours", async () => {
    mount();
    await loaded();
    const user = userEvent.setup();
    const save = screen.getByRole("button", { name: "Simpan kebijakan refund" });

    const hours2 = screen.getByLabelText("Jam minimal tier 2");
    await user.clear(hours2);
    await user.type(hours2, "168");
    await user.click(save);
    expect((await screen.findByRole("alert")).textContent).toMatch(/duplikat|sama/i);

    await user.clear(hours2);
    await user.type(hours2, "48");
    const percent1 = screen.getByLabelText("Persen refund tier 1");
    await user.clear(percent1);
    await user.type(percent1, "101");
    await user.click(save);
    expect((await screen.findByRole("alert")).textContent).toMatch(/0 sampai 100/);

    await user.clear(percent1);
    await user.type(percent1, "100");
    await user.clear(hours2);
    await user.type(hours2, "47.5");
    await user.click(save);
    expect((await screen.findByRole("alert")).textContent).toMatch(/bilangan bulat/i);
    expect(puts()).toHaveLength(0);
  });

  it.each([
    ["duplicate code", "IDR, USD, IDR", /duplikat|sama/i],
    ["lowercase code", "IDR, usd", /3 huruf kapital/i],
    ["4-letter code", "IDR, USDT", /3 huruf kapital/i],
    ["digits", "IDR, 123", /3 huruf kapital/i],
    ["empty list", "  ", /minimal 1/i],
  ])("rejects currencies: %s", async (_name, text, message) => {
    mount();
    await loaded();
    const user = userEvent.setup();
    const field = screen.getByLabelText("Mata uang yang didukung");
    await user.clear(field);
    await user.type(field, text);
    await user.click(screen.getByRole("button", { name: "Simpan mata uang" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(message);
    expect(puts()).toHaveLength(0);
  });

  it(`rejects more than ${CURRENCIES_MAX_COUNT} currencies`, async () => {
    mount();
    await loaded();
    const user = userEvent.setup();
    const field = screen.getByLabelText("Mata uang yang didukung");
    const codes = Array.from({ length: CURRENCIES_MAX_COUNT + 1 }, (_, i) => `A${String.fromCharCode(65 + Math.floor(i / 26))}${String.fromCharCode(65 + (i % 26))}`);
    await user.clear(field);
    await user.click(field);
    await user.paste(codes.join(","));
    await user.click(screen.getByRole("button", { name: "Simpan mata uang" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/30/);
    expect(puts()).toHaveLength(0);
  });
});

describe("settings: saving", () => {
  it("saves hold hours 12 with body {hours:12} and keeps the saved value in the form", async () => {
    mount();
    await loaded();
    const user = userEvent.setup();
    const field = screen.getByLabelText("Lama penahanan booking (jam)");
    await user.clear(field);
    await user.type(field, "12");
    await user.click(screen.getByRole("button", { name: "Simpan lama penahanan" }));
    expect(await screen.findByText("Lama penahanan booking tersimpan.")).toBeTruthy();
    expect(puts()).toEqual([{ method: "PUT", path: "/api/bff/admin/settings/booking-hold-hours", body: { hours: 12 } }]);
    expect(screen.getByLabelText("Lama penahanan booking (jam)")).toHaveProperty("value", "12");
  });

  it("replaces the cache from the server's all-settings answer, not from what was typed", async () => {
    // The server answers with different values than the request (another admin changed commission, hold is normalised to 13).
    const answer = { ...seedSettings(), commission_rate_default: 15, booking_hold_hours: 13 };
    putResponse = () => Response.json({ success: true, data: answer });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    mount(client);
    await loaded();
    const user = userEvent.setup();
    const field = screen.getByLabelText("Lama penahanan booking (jam)");
    await user.clear(field);
    await user.type(field, "12");
    await user.click(screen.getByRole("button", { name: "Simpan lama penahanan" }));
    await screen.findByText("Lama penahanan booking tersimpan.");
    expect(client.getQueryData(SETTINGS_KEY)).toMatchObject({ commission_rate_default: "15", booking_hold_hours: 13 });

    // A fresh mount reads that cache (staleTime Infinity: no new GET) and shows the server's values.
    cleanup();
    const getsBefore = calls.filter((c) => c.method === "GET").length;
    mount(client);
    await loaded();
    expect(screen.getByLabelText("Lama penahanan booking (jam)")).toHaveProperty("value", "13");
    expect(screen.getByLabelText("Komisi default (%)")).toHaveProperty("value", "15");
    expect(calls.filter((c) => c.method === "GET")).toHaveLength(getsBefore);
  });

  it("sends the exact bodies for commission, refund policy (sorted descending) and currencies", async () => {
    mount();
    await loaded();
    const user = userEvent.setup();

    const rate = screen.getByLabelText("Komisi default (%)");
    await user.clear(rate);
    await user.type(rate, "12.5");
    await user.click(screen.getByRole("button", { name: "Simpan komisi" }));
    await screen.findByText("Komisi default tersimpan.");

    await user.click(screen.getByRole("button", { name: "Tambah tier" }));
    await user.type(screen.getByLabelText("Jam minimal tier 4"), "24");
    await user.type(screen.getByLabelText("Persen refund tier 4"), "25");
    await user.click(screen.getByRole("button", { name: "Simpan kebijakan refund" }));
    await screen.findByText("Kebijakan refund tersimpan.");

    const cur = screen.getByLabelText("Mata uang yang didukung");
    await user.clear(cur);
    await user.type(cur, "IDR, USD");
    await user.click(screen.getByRole("button", { name: "Simpan mata uang" }));
    await screen.findByText("Mata uang tersimpan.");

    expect(puts().map((c) => [c.path.split("/").pop(), c.body])).toEqual([
      ["commission-rate", { rate: 12.5 }],
      [
        "refund-policy",
        {
          tiers: [
            { min_hours_before: 168, percent: 100 },
            { min_hours_before: 48, percent: 50 },
            { min_hours_before: 24, percent: 25 },
            { min_hours_before: 0, percent: 0 },
          ],
        },
      ],
      ["supported-currencies", { currencies: ["IDR", "USD"] }],
    ]);
  });

  it("double click on save sends exactly one PUT", async () => {
    putDelayMs = 100; // the second click lands while the first PUT is in flight
    mount();
    await loaded();
    const user = userEvent.setup();
    const field = screen.getByLabelText("Lama penahanan booking (jam)");
    await user.clear(field);
    await user.type(field, "12");
    await user.dblClick(screen.getByRole("button", { name: "Simpan lama penahanan" }));
    await screen.findByText("Lama penahanan booking tersimpan.");
    expect(puts()).toHaveLength(1);
  });

  it("saving one setting keeps an unsaved edit in another form", async () => {
    mount();
    await loaded();
    const user = userEvent.setup();
    const hold = screen.getByLabelText("Lama penahanan booking (jam)");
    await user.clear(hold);
    await user.type(hold, "36"); // not saved
    const rate = screen.getByLabelText("Komisi default (%)");
    await user.clear(rate);
    await user.type(rate, "15");
    await user.click(screen.getByRole("button", { name: "Simpan komisi" }));
    await screen.findByText("Komisi default tersimpan.");
    expect(screen.getByLabelText("Lama penahanan booking (jam)")).toHaveProperty("value", "36");
    expect(puts()).toHaveLength(1);
  });

  it("shows the backend reason on a failed save and keeps the draft", async () => {
    putResponse = () => failure(400, "VALIDATION_ERROR");
    mount();
    await loaded();
    const user = userEvent.setup();
    const field = screen.getByLabelText("Lama penahanan booking (jam)");
    await user.clear(field);
    await user.type(field, "12");
    await user.click(screen.getByRole("button", { name: "Simpan lama penahanan" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Input tidak valid/);
    expect(screen.getByLabelText("Lama penahanan booking (jam)")).toHaveProperty("value", "12");
    expect(puts()).toHaveLength(1);
  });

  it("scopes each form's messages to that form", async () => {
    mount();
    await loaded();
    const user = userEvent.setup();
    const field = screen.getByLabelText("Lama penahanan booking (jam)");
    await user.clear(field);
    await user.type(field, "99");
    await user.click(screen.getByRole("button", { name: "Simpan lama penahanan" }));
    const alert = await screen.findByRole("alert");
    expect(within(screen.getByRole("form", { name: "Lama penahanan booking" })).getByRole("alert")).toBe(alert);
  });
});

describe("settings: backend failures (Review Focus 3)", () => {
  it("429 on load: one request, message shown, no retry loop", async () => {
    getResponse = () => failure(429, "RATE_LIMITED");
    mount(makeQueryClient());
    expect((await screen.findByRole("alert")).textContent).toMatch(/terlalu banyak/i);
    await new Promise((r) => setTimeout(r, 50));
    expect(calls.filter((c) => c.method === "GET")).toHaveLength(1);
  });

  it("503 on load: one retry then ErrorState; 'Coba lagi' sends exactly one new request", async () => {
    getResponse = () => failure(503, "BACKEND_UNAVAILABLE");
    mount(makeQueryClient());
    await screen.findByRole("alert", undefined, { timeout: 5000 });
    expect(calls.filter((c) => c.method === "GET")).toHaveLength(2);
    getResponse = null;
    await userEvent.setup().click(screen.getByRole("button", { name: "Coba lagi" }));
    await loaded();
    expect(calls.filter((c) => c.method === "GET")).toHaveLength(3);
  });

  it("a 503 on save is shown without retrying the mutation", async () => {
    putResponse = () => failure(503, "BACKEND_UNAVAILABLE");
    mount();
    await loaded();
    const user = userEvent.setup();
    const field = screen.getByLabelText("Lama penahanan booking (jam)");
    await user.clear(field);
    await user.type(field, "12");
    await user.click(screen.getByRole("button", { name: "Simpan lama penahanan" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/tidak dapat dihubungi/i));
    expect(puts()).toHaveLength(1);
  });
});
