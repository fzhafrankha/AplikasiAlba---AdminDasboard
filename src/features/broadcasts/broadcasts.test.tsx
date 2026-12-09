// @vitest-environment jsdom
import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { publicConfig } from "@/config/public";
import { makeQueryClient } from "@/lib/query";

let searchParams = new URLSearchParams();
vi.mock("next/navigation", () => ({ useSearchParams: () => searchParams }));

import { AMBIGUOUS_SEND_MESSAGE, BODY_MAX_LENGTH, TITLE_MAX_LENGTH } from "./constants";
import { BroadcastsPage } from "./broadcasts-page";

const UUID = "6f1c0a52-3b0e-4f7e-9d0a-1b2c3d4e5f60";

// Shape of notification.Broadcast (internal/notification/broadcast.go). audience = types.JSON[Audience] (omitempty fields).
function backendBroadcast(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    created_by: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    title: "Libur nasional",
    body: "Layanan tetap buka",
    audience: { roles: ["traveller"] },
    status: "queued",
    recipient_count: 3,
    sent_count: 0,
    error: null,
    created_at: "2026-12-09T03:00:00Z",
    started_at: null,
    finished_at: null,
    ...over,
  };
}

type Call = { method: string; path: string; body: unknown };
let calls: Call[] = [];
let listRows: Record<string, unknown>[];
let previewResponse: (() => Response | Promise<Response>) | null;
let createResponse: (() => Response | Promise<Response>) | null;
let listResponse: (() => Response) | null;
let previewCount: number;
let listTotal: number | null;
const fetchMock = vi.fn<typeof fetch>();

function failure(status: number, code: string): Response {
  return Response.json({ success: false, error: { code, message: "x", details: null } }, { status });
}

beforeEach(() => {
  searchParams = new URLSearchParams();
  calls = [];
  listRows = [];
  previewResponse = null;
  createResponse = null;
  listResponse = null;
  previewCount = 3;
  listTotal = null;
  fetchMock.mockReset();
  fetchMock.mockImplementation((input, init) => {
    const path = String(input);
    const method = init?.method ?? "GET";
    const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({ method, path, body });
    if (method === "POST" && path === "/api/bff/admin/broadcasts/preview") {
      return Promise.resolve(previewResponse?.() ?? Response.json({ success: true, data: { recipient_count: previewCount } }));
    }
    if (method === "POST" && path === "/api/bff/admin/broadcasts") {
      return Promise.resolve(createResponse?.() ?? Response.json({ success: true, data: backendBroadcast() }, { status: 202 }));
    }
    if (method === "GET" && path.startsWith("/api/bff/admin/broadcasts")) {
      return Promise.resolve(
        listResponse?.() ?? Response.json({ success: true, data: listRows, meta: { page: 1, per_page: 20, total: listTotal ?? listRows.length } }),
      );
    }
    return Promise.resolve(failure(404, "NOT_FOUND"));
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  focusManager.setFocused(undefined);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const posts = (suffix = ""): Call[] => calls.filter((c) => c.method === "POST" && c.path === `/api/bff/admin/broadcasts${suffix}`);
const listGets = (): Call[] => calls.filter((c) => c.method === "GET");

function mount(client: QueryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })): void {
  render(
    <QueryClientProvider client={client}>
      <BroadcastsPage />
    </QueryClientProvider>,
  );
}

async function pickTraveller(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.click(screen.getByLabelText("Traveller"));
}

async function fillText(user: ReturnType<typeof userEvent.setup>, title = "Libur nasional", body = "Layanan tetap buka"): Promise<void> {
  await user.type(screen.getByLabelText("Judul"), title);
  await user.type(screen.getByLabelText("Isi pesan"), body);
}

async function previewTraveller(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await pickTraveller(user);
  await user.click(screen.getByRole("button", { name: "Hitung penerima" }));
  await screen.findByText("Penerima: 3");
}

const kirim = (): HTMLElement => screen.getByRole("button", { name: "Kirim" });

describe("broadcast form: preview is mandatory", () => {
  it("cannot send without a preview and never POSTs", async () => {
    mount();
    const user = userEvent.setup();
    await pickTraveller(user);
    await fillText(user);
    expect(kirim()).toHaveProperty("disabled", true);
    await user.click(kirim());
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(posts()).toHaveLength(0);
  });

  it("preview posts only the audience, shows the count and enables Kirim", async () => {
    mount();
    const user = userEvent.setup();
    await pickTraveller(user);
    await fillText(user);
    await user.click(screen.getByRole("button", { name: "Hitung penerima" }));
    await screen.findByText("Penerima: 3");
    expect(posts("/preview")).toEqual([{ method: "POST", path: "/api/bff/admin/broadcasts/preview", body: { roles: ["traveller"] } }]);
    expect(kirim()).toHaveProperty("disabled", false);
  });

  it("a preview with 0 recipients does not enable Kirim", async () => {
    previewCount = 0;
    mount();
    const user = userEvent.setup();
    await pickTraveller(user);
    await fillText(user);
    await user.click(screen.getByRole("button", { name: "Hitung penerima" }));
    await screen.findByText("Penerima: 0");
    expect(kirim()).toHaveProperty("disabled", true);
  });

  it("changing the audience, the title or the body invalidates the preview", async () => {
    mount();
    const user = userEvent.setup();
    await fillText(user);
    await previewTraveller(user);
    expect(kirim()).toHaveProperty("disabled", false);

    await user.click(screen.getByLabelText("Tour guide"));
    expect(kirim()).toHaveProperty("disabled", true);
    expect(screen.queryByText("Penerima: 3")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Hitung penerima" }));
    await screen.findByText("Penerima: 3");
    expect(kirim()).toHaveProperty("disabled", false);
    await user.type(screen.getByLabelText("Judul"), "!");
    expect(kirim()).toHaveProperty("disabled", true);

    await user.click(screen.getByRole("button", { name: "Hitung penerima" }));
    await screen.findByText("Penerima: 3");
    await user.type(screen.getByLabelText("Isi pesan"), "!");
    expect(kirim()).toHaveProperty("disabled", true);
  });

  it("a slow preview that answers after the audience changed does not validate the new audience", async () => {
    let release: (r: Response) => void = () => undefined;
    previewResponse = () => new Promise<Response>((resolve) => { release = resolve; });
    mount();
    const user = userEvent.setup();
    await fillText(user);
    await pickTraveller(user);
    await user.click(screen.getByRole("button", { name: "Hitung penerima" }));
    await user.click(screen.getByLabelText("Tour guide")); // audience changes while the preview is in flight
    await act(async () => {
      release(Response.json({ success: true, data: { recipient_count: 9 } }));
    });
    expect(screen.queryByText("Penerima: 9")).toBeNull();
    expect(kirim()).toHaveProperty("disabled", true);
  });
});

describe("broadcast form: exactly one audience kind", () => {
  it("shows only the inputs of the chosen kind", async () => {
    mount();
    const user = userEvent.setup();
    expect(screen.getByLabelText("Traveller")).toBeTruthy();
    expect(screen.queryByLabelText("ID negara (UUID)")).toBeNull();

    await user.click(screen.getByLabelText("Traveller dengan trip ke negara"));
    expect(screen.getByLabelText("ID negara (UUID)")).toBeTruthy();
    expect(screen.queryByLabelText("Traveller")).toBeNull();
    expect(screen.queryByLabelText("ID jadwal tur (UUID)")).toBeNull();
    expect(screen.queryByLabelText("ID destinasi (UUID)")).toBeNull();

    await user.click(screen.getByLabelText("Peserta jadwal tur"));
    expect(screen.getByLabelText("ID jadwal tur (UUID)")).toBeTruthy();
    expect(screen.queryByLabelText("ID negara (UUID)")).toBeNull();

    await user.click(screen.getByLabelText("Guide pada destinasi"));
    expect(screen.getByLabelText("ID destinasi (UUID)")).toBeTruthy();
    expect(screen.queryByLabelText("ID jadwal tur (UUID)")).toBeNull();
  });

  it.each([
    ["Traveller dengan trip ke negara", "ID negara (UUID)", { segment: "trip_country", country_id: UUID }],
    ["Peserta jadwal tur", "ID jadwal tur (UUID)", { segment: "schedule_participants", tour_schedule_id: UUID }],
    ["Guide pada destinasi", "ID destinasi (UUID)", { segment: "destination_guides", destination_id: UUID }],
  ])("%s sends only its segment and id, never roles", async (kind, idLabel, expected) => {
    mount();
    const user = userEvent.setup();
    await pickTraveller(user); // leftover roles choice must not leak into another kind
    await user.click(screen.getByLabelText(kind));
    await user.type(screen.getByLabelText(idLabel), UUID);
    await user.click(screen.getByRole("button", { name: "Hitung penerima" }));
    await screen.findByText("Penerima: 3");
    expect(posts("/preview")[0].body).toEqual(expected);
  });

  it("rejects a non-UUID id and an empty role selection before any request", async () => {
    mount();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Hitung penerima" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/minimal satu peran/i);

    await user.click(screen.getByLabelText("Traveller dengan trip ke negara"));
    await user.type(screen.getByLabelText("ID negara (UUID)"), "bukan-uuid");
    await user.click(screen.getByRole("button", { name: "Hitung penerima" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/UUID/);
    expect(posts("/preview")).toHaveLength(0);
  });

  it("sends both roles in a stable order", async () => {
    mount();
    const user = userEvent.setup();
    await user.click(screen.getByLabelText("Tour guide"));
    await user.click(screen.getByLabelText("Traveller"));
    await user.click(screen.getByRole("button", { name: "Hitung penerima" }));
    await screen.findByText("Penerima: 3");
    expect(posts("/preview")[0].body).toEqual({ roles: ["traveller", "tour_guide"] });
  });
});

describe("broadcast form: text limits", () => {
  it("shows counters and blocks Kirim for an over-long title or body, with no request", async () => {
    expect(TITLE_MAX_LENGTH).toBe(100);
    expect(BODY_MAX_LENGTH).toBe(500);
    mount();
    const user = userEvent.setup();
    await previewTraveller(user);
    await user.click(screen.getByLabelText("Judul"));
    await user.paste("a".repeat(TITLE_MAX_LENGTH + 1));
    await user.click(screen.getByLabelText("Isi pesan"));
    await user.paste("b".repeat(BODY_MAX_LENGTH + 1));
    expect(screen.getByText("101/100")).toBeTruthy();
    expect(screen.getByText("501/500")).toBeTruthy();
    expect(screen.getAllByRole("alert").map((a) => a.textContent).join(" ")).toMatch(/Judul maksimal 100[\s\S]*Isi pesan maksimal 500/);
    await user.click(screen.getByRole("button", { name: "Hitung penerima" }));
    await screen.findByText("Penerima: 3");
    expect(kirim()).toHaveProperty("disabled", true);
    expect(posts()).toHaveLength(0);
  });

  it("counts characters like the backend (runes): 100 emoji fit in the title", async () => {
    mount();
    const user = userEvent.setup();
    await user.click(screen.getByLabelText("Judul"));
    await user.paste("😀".repeat(TITLE_MAX_LENGTH));
    expect(screen.getByText("100/100")).toBeTruthy();
    expect(screen.queryByText(/Judul maksimal/)).toBeNull();
  });

  it("empty or blank text blocks Kirim", async () => {
    mount();
    const user = userEvent.setup();
    await previewTraveller(user);
    await user.type(screen.getByLabelText("Judul"), "   ");
    await user.type(screen.getByLabelText("Isi pesan"), "isi");
    await user.click(screen.getByRole("button", { name: "Hitung penerima" }));
    await screen.findByText("Penerima: 3");
    expect(kirim()).toHaveProperty("disabled", true);
  });
});

describe("broadcast form: confirm and send once", () => {
  async function toConfirm(user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> {
    await fillText(user);
    await previewTraveller(user);
    await user.click(kirim());
    return screen.findByRole("alertdialog");
  }

  it("Kirim opens a confirm dialog with the recipient count and does not POST; Batal closes it", async () => {
    mount();
    const user = userEvent.setup();
    const dialog = await toConfirm(user);
    expect(within(dialog).getByText("Kirim ke 3 penerima?")).toBeTruthy();
    expect(posts()).toHaveLength(0);
    await user.click(within(dialog).getByRole("button", { name: "Batal" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(posts()).toHaveLength(0);
  });

  it("confirming posts {title, body, audience} once, resets the form and needs a new preview", async () => {
    mount();
    const user = userEvent.setup();
    const dialog = await toConfirm(user);
    await user.click(within(dialog).getByRole("button", { name: "Ya, kirim" }));
    expect(await screen.findByText(/Broadcast masuk antrean/)).toBeTruthy();
    expect(posts()).toEqual([
      {
        method: "POST",
        path: "/api/bff/admin/broadcasts",
        body: { title: "Libur nasional", body: "Layanan tetap buka", audience: { roles: ["traveller"] } },
      },
    ]);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(kirim()).toHaveProperty("disabled", true);
    await waitFor(() => expect(listGets().length).toBeGreaterThanOrEqual(2)); // list invalidated
  });

  it("double click on the confirm button sends exactly one POST", async () => {
    // the second click lands while the first POST is still in flight
    createResponse = () =>
      new Promise<Response>((resolve) => setTimeout(() => resolve(Response.json({ success: true, data: backendBroadcast() }, { status: 202 })), 100));
    mount();
    const user = userEvent.setup();
    const dialog = await toConfirm(user);
    await user.dblClick(within(dialog).getByRole("button", { name: "Ya, kirim" }));
    await screen.findByText(/Broadcast masuk antrean/);
    expect(posts()).toHaveLength(1);
  });

  it("double click on Kirim opens one dialog and sends nothing", async () => {
    mount();
    const user = userEvent.setup();
    await fillText(user);
    await previewTraveller(user);
    await user.dblClick(kirim());
    expect(screen.getAllByRole("alertdialog")).toHaveLength(1);
    expect(posts()).toHaveLength(0);
  });

  it.each([
    ["NO_RECIPIENTS", 422, /Tidak ada penerima/],
    ["INVALID_AUDIENCE", 422, /Target penerima tidak valid/],
    ["TOO_MANY_BROADCASTS", 429, /Batas 10 broadcast per jam/],
  ])("maps %s on create, closes the dialog and does not retry", async (code, status, text) => {
    createResponse = () => failure(status, code);
    mount();
    const user = userEvent.setup();
    const dialog = await toConfirm(user);
    await user.click(within(dialog).getByRole("button", { name: "Ya, kirim" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(text);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(posts()).toHaveLength(1);
  });

  it("maps INVALID_AUDIENCE on preview", async () => {
    previewResponse = () => failure(422, "INVALID_AUDIENCE");
    mount();
    const user = userEvent.setup();
    await pickTraveller(user);
    await user.click(screen.getByRole("button", { name: "Hitung penerima" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Target penerima tidak valid/);
    expect(kirim()).toHaveProperty("disabled", true);
  });
});

describe("broadcast list", () => {
  it("shows progress, failure reason as plain text, and the body as text", async () => {
    listRows = [
      backendBroadcast({ id: "a1111111-1111-4111-8111-111111111111", status: "sending", sent_count: 1000, recipient_count: 2500 }),
      backendBroadcast({
        id: "b2222222-2222-4222-8222-222222222222",
        status: "failed",
        error: "<img src=x onerror=alert(1)>",
        title: "<b>tebal</b>",
        body: "<script>alert(1)</script>",
      }),
    ];
    mount();
    const table = await screen.findByRole("table", { name: "Daftar broadcast" });
    expect(within(table).getByText("1000 / 2500")).toBeTruthy();
    expect(within(table).getByText("<img src=x onerror=alert(1)>")).toBeTruthy();
    expect(within(table).getByText("<b>tebal</b>")).toBeTruthy();
    expect(table.querySelector("img, script, b")).toBeNull();
  });

  it("reads ?status= from the URL, narrowing unknown values to all", async () => {
    searchParams = new URLSearchParams("status=sent");
    mount();
    await screen.findByRole("table", { name: "Daftar broadcast" });
    expect(listGets()[0].path).toBe("/api/bff/admin/broadcasts?status=sent&page=1&per_page=20");
    cleanup();
    calls = [];
    searchParams = new URLSearchParams("status=bogus");
    mount();
    await screen.findByRole("table", { name: "Daftar broadcast" });
    expect(listGets()[0].path).toBe("/api/bff/admin/broadcasts?page=1&per_page=20");
  });

  it("429 on the list: one request, message shown, no retry loop", async () => {
    listResponse = () => failure(429, "RATE_LIMITED");
    mount(makeQueryClient());
    expect((await screen.findByRole("alert")).textContent).toMatch(/terlalu banyak/i);
    await new Promise((r) => setTimeout(r, 50));
    expect(listGets()).toHaveLength(1);
  });

  it("503 on the list: one retry then ErrorState", async () => {
    listResponse = () => failure(503, "BACKEND_UNAVAILABLE");
    mount(makeQueryClient());
    await screen.findByRole("alert", undefined, { timeout: 5000 });
    expect(listGets()).toHaveLength(2);
  });
});

describe("broadcast progress polling", () => {
  const tick = (ms: number): Promise<void> => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

  async function mountPolling(): Promise<void> {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mount();
    await screen.findByRole("table", { name: "Daftar broadcast" });
  }

  it("polls at pollIntervalMs while queued/sending and stops once sent", async () => {
    listRows = [backendBroadcast({ status: "queued" })];
    await mountPolling();
    expect(listGets()).toHaveLength(1);

    await tick(publicConfig.pollIntervalMs - 1000);
    expect(listGets()).toHaveLength(1); // never faster than the interval

    listRows = [backendBroadcast({ status: "sending", sent_count: 1 })];
    await tick(1000);
    await waitFor(() => expect(listGets()).toHaveLength(2));

    listRows = [backendBroadcast({ status: "sent", sent_count: 3 })];
    await tick(publicConfig.pollIntervalMs);
    await waitFor(() => expect(listGets()).toHaveLength(3));
    await screen.findByText("3 / 3");

    await tick(publicConfig.pollIntervalMs * 3);
    expect(listGets()).toHaveLength(3); // stopped
  });

  it("does not poll at all when nothing is queued or sending", async () => {
    listRows = [backendBroadcast({ status: "sent" }), backendBroadcast({ id: "d4444444-4444-4444-8444-444444444444", status: "failed", error: "boom" })];
    await mountPolling();
    await tick(publicConfig.pollIntervalMs * 3);
    expect(listGets()).toHaveLength(1);
  });

  it("is paused while the tab is hidden", async () => {
    listRows = [backendBroadcast({ status: "sending" })];
    await mountPolling();
    focusManager.setFocused(false);
    await tick(publicConfig.pollIntervalMs * 2);
    expect(listGets()).toHaveLength(1);
  });

  it("pollIntervalMs is not faster than 30 s", () => {
    expect(publicConfig.pollIntervalMs).toBeGreaterThanOrEqual(30000);
  });
});

describe("confirm dialog: keyboard, focus and content", () => {
  async function openDialog(user: ReturnType<typeof userEvent.setup>, title = "Libur nasional", body = "Layanan tetap buka"): Promise<HTMLElement> {
    await fillText(user, title, body);
    await previewTraveller(user);
    await user.click(kirim());
    return screen.findByRole("alertdialog");
  }

  it("moves focus to Batal on open and is not declared modal", async () => {
    mount();
    const user = userEvent.setup();
    const dialog = await openDialog(user);
    await waitFor(() => expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "Batal" })));
    expect(dialog.getAttribute("aria-modal")).toBeNull();
  });

  it("Escape closes the dialog without sending and returns focus to Kirim", async () => {
    mount();
    const user = userEvent.setup();
    await openDialog(user);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(document.activeElement).toBe(kirim());
    expect(posts()).toHaveLength(0);
  });

  it("Batal also returns focus to Kirim", async () => {
    mount();
    const user = userEvent.setup();
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole("button", { name: "Batal" }));
    expect(document.activeElement).toBe(kirim());
  });

  it("Enter pressed twice on 'Ya, kirim' sends exactly one POST", async () => {
    createResponse = () =>
      new Promise<Response>((resolve) => setTimeout(() => resolve(Response.json({ success: true, data: backendBroadcast() }, { status: 202 })), 100));
    mount();
    const user = userEvent.setup();
    const dialog = await openDialog(user);
    within(dialog).getByRole("button", { name: "Ya, kirim" }).focus();
    await user.keyboard("{Enter}{Enter}");
    await screen.findByText(/Broadcast masuk antrean/);
    expect(posts()).toHaveLength(1);
  });

  it("shows the message body as plain text next to the title", async () => {
    mount();
    const user = userEvent.setup();
    await fillText(user, "Judul <b>x</b>", "Baris 1 <script>1</script>");
    await previewTraveller(user);
    await user.click(kirim());
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Judul <b>x</b>")).toBeTruthy();
    expect(within(dialog).getByText("Baris 1 <script>1</script>")).toBeTruthy();
    expect(dialog.querySelector("b, script")).toBeNull();
  });
});

describe("ambiguous send failures (no idempotency key on the backend)", () => {
  async function sendAndFail(user: ReturnType<typeof userEvent.setup>): Promise<void> {
    await fillText(user);
    await previewTraveller(user);
    await user.click(kirim());
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Ya, kirim" }));
  }

  it.each([
    ["a 502", () => failure(502, "BAD_GATEWAY")],
    ["a 503", () => failure(503, "BACKEND_UNAVAILABLE")],
    ["a network error", () => Promise.reject(new TypeError("Failed to fetch"))],
  ])("%s drops the preview, closes the dialog, refetches the list, warns and never resends", async (_name, makeResponse) => {
    createResponse = makeResponse;
    mount();
    const user = userEvent.setup();
    await screen.findByRole("table", { name: "Daftar broadcast" });
    const listBefore = listGets().length;
    await sendAndFail(user);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(AMBIGUOUS_SEND_MESSAGE);
    expect(alert.textContent).toMatch(/tidak dapat dihubungi/i); // plus the mapped error
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.queryByText("Penerima: 3")).toBeNull();
    expect(kirim()).toHaveProperty("disabled", true);
    await waitFor(() => expect(listGets().length).toBeGreaterThan(listBefore));
    await new Promise((r) => setTimeout(r, 50));
    expect(posts()).toHaveLength(1);
  });

  it("a 422 keeps the preview so the admin can fix and retry", async () => {
    createResponse = () => failure(422, "NO_RECIPIENTS");
    mount();
    const user = userEvent.setup();
    await sendAndFail(user);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).not.toContain(AMBIGUOUS_SEND_MESSAGE);
    expect(screen.getByText("Penerima: 3")).toBeTruthy();
    expect(kirim()).toHaveProperty("disabled", false);
  });
});

describe("after a successful send", () => {
  it("resets the status filter and the page so the new row shows and polling starts", async () => {
    searchParams = new URLSearchParams("status=sent");
    listTotal = 45;
    mount();
    await screen.findByRole("table", { name: "Daftar broadcast" });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Berikutnya" }));
    await waitFor(() => expect(listGets().at(-1)?.path).toBe("/api/bff/admin/broadcasts?status=sent&page=2&per_page=20"));

    await fillText(user);
    await previewTraveller(user);
    await user.click(kirim());
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Ya, kirim" }));
    await screen.findByText(/Broadcast masuk antrean/);
    await waitFor(() => expect(listGets().at(-1)?.path).toBe("/api/bff/admin/broadcasts?page=1&per_page=20"));
    expect((screen.getByLabelText("Status") as HTMLSelectElement).value).toBe("");
  });
});
