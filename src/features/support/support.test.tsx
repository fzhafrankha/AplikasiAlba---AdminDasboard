// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { publicConfig } from "@/config/public";
import { setRedirectToLogin } from "@/lib/api";
import type { Permission } from "@/lib/permissions";

let granted: Permission[] = [];
vi.mock("@/lib/permissions", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/permissions")>()),
  useCan: (...perms: Permission[]) => perms.some((p) => granted.includes(p)),
  useSession: () => ({
    status: "ready",
    user: { id: SELF_ID, name: "Sari", email: "x", role: "admin", admin_roles: ["support"], permissions: [] },
    permissions: new Set(granted),
    adminRoles: [],
    error: null,
    reload: () => undefined,
  }),
}));

let search = new URLSearchParams();
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push: replace }),
  usePathname: () => "/support",
  useSearchParams: () => search,
}));

import { ATTACHMENT_MAX_BYTES, HISTORY_LIMIT, WS_MAX_ATTEMPTS, WS_MAX_DELAY_MS } from "./constants";
import { FakeWebSocket, installFakeWebSocket } from "./fake-websocket";
import { SupportPage } from "./support-page";
import { bodyOf, callsTo, fail, fetchMock, json, ok, renderWithClient, routeFetch, slow } from "./test-utils";
import {
  FULL_PAGE, historyPage, inboxBody, message, ROOM_A, ROOM_ANSWERED, ROOM_B, ROOM_C,
  ROOM_OTHER, ROOM_UNANSWERED, SELF_ID,
} from "./test-fixtures";

const INBOX = "GET /api/bff/admin/support-inbox";
const HISTORY_A = `/api/bff/admin/chat-rooms/${ROOM_A}/messages`;
const SEND_A = `POST /api/bff/chat-rooms/${ROOM_A}/messages`;
const ASSIGN_A = `POST /api/bff/admin/chat-rooms/${ROOM_A}/assign`;

let inbox: () => Response | Promise<Response>;
let history: (url: string) => Response | Promise<Response>;
let send: () => Response | Promise<Response>;
let assign: () => Response | Promise<Response>;
let presign: () => Response;
let putUpload: () => Response;
let ticketN = 0;

function routes(): void {
  routeFetch((key) => {
    if (key.startsWith(INBOX)) return inbox();
    if (key.startsWith(`GET ${HISTORY_A}`)) return history(key);
    if (key === SEND_A) return send();
    if (key === ASSIGN_A) return assign();
    if (key === "POST /api/bff/ws/ticket") return ok({ ticket: `T${++ticketN}`, expires_in: 60 });
    if (key === "POST /api/bff/uploads/presign") return presign();
    if (key.startsWith("PUT https://storage.test/")) return putUpload();
    return undefined;
  });
}

beforeEach(() => {
  granted = ["support.chat"];
  search = new URLSearchParams();
  replace.mockReset();
  ticketN = 0;
  installFakeWebSocket();
  setRedirectToLogin(vi.fn());
  inbox = () => json(inboxBody([ROOM_UNANSWERED, ROOM_ANSWERED, ROOM_OTHER]));
  history = () => ok(historyPage(3, 3));
  send = () => ok(message({ id: "m-sent", sender_id: SELF_ID, content: "halo", created_at: "2026-12-09T09:00:00Z" }), 201);
  assign = () => ok({ assigned: true });
  presign = () => ok({ file_key: "private/chat/u/k.png", upload_url: "https://storage.test/up?sig=SECRET", method: "PUT", headers: { "Content-Type": "image/png" } }, 201);
  putUpload = () => new Response(null, { status: 200 });
  routes();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  focusReset();
});

async function focusReset(): Promise<void> {
  const { focusManager } = await import("@tanstack/react-query");
  focusManager.setFocused(undefined);
}

async function openSocket(): Promise<FakeWebSocket> {
  await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));
  const ws = FakeWebSocket.last;
  act(() => ws.accept());
  return ws;
}

describe("inbox", () => {
  it("lists rooms with name, role, subject, preview, assignment and the unanswered badge", async () => {
    renderWithClient(<SupportPage />);
    const list = await screen.findByRole("list", { name: "Daftar percakapan" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    const a = within(rows[0]!);
    expect(a.getByText("Siti Aminah")).toBeTruthy();
    expect(a.getByText("Payment Problem")).toBeTruthy();
    expect(a.getByText("Halo, booking saya bermasalah")).toBeTruthy();
    expect(a.getByText("Belum dibalas")).toBeTruthy();
    expect(a.getByText("Belum diambil")).toBeTruthy();
    const b = within(rows[1]!);
    expect(b.queryByText("Belum dibalas")).toBeNull();
    expect(b.getByText("Ditangani Anda")).toBeTruthy();
    expect(within(rows[2]!).getByText("Ditangani admin lain")).toBeTruthy();
    expect(within(rows[0]!).getByRole("link").getAttribute("href")).toBe(`/support?room=${ROOM_A}`);
  });

  it("takes the initial unanswered filter from the URL and sends it to the backend; default sends none", async () => {
    search = new URLSearchParams("unanswered=true");
    const { unmount } = renderWithClient(<SupportPage />);
    await screen.findByRole("list", { name: "Daftar percakapan" });
    expect(callsTo(INBOX)[0]).toContain("unanswered=true");
    expect(screen.getByRole("button", { name: "Belum dibalas" }).getAttribute("aria-pressed")).toBe("true");
    unmount();
    cleanup();
    search = new URLSearchParams();
    fetchMock.mockClear();
    renderWithClient(<SupportPage />);
    await screen.findByRole("list", { name: "Daftar percakapan" });
    expect(callsTo(INBOX)[0]).not.toContain("unanswered");
  });

  it("toggling the filter writes it to the URL and resets the page", async () => {
    search = new URLSearchParams("page=3");
    renderWithClient(<SupportPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Belum dibalas" }));
    expect(replace).toHaveBeenCalledWith("/support?unanswered=true");
  });

  it("503 with no data shows an error with retry and does not retry on its own; 429 gets its own message", async () => {
    inbox = () => fail(503, "BACKEND_UNAVAILABLE");
    renderWithClient(<SupportPage />);
    const alert = await screen.findByText("Server tidak dapat dihubungi. Coba lagi nanti.");
    expect(alert.closest('[role="alert"]')).toBeTruthy();
    await new Promise((r) => setTimeout(r, 100));
    expect(callsTo(INBOX)).toHaveLength(1);
    inbox = () => fail(429, "RATE_LIMITED");
    await userEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
    await screen.findByText("Terlalu banyak permintaan. Tunggu sebentar, lalu coba lagi.");
    expect(callsTo(INBOX)).toHaveLength(2);
  });

  it("keeps the last good rooms when a later refresh fails, with a banner", async () => {
    renderWithClient(<SupportPage />);
    await screen.findAllByText("Siti Aminah");
    inbox = () => fail(503, "BACKEND_UNAVAILABLE");
    await userEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
    await screen.findByRole("alert");
    expect(screen.getAllByText("Siti Aminah")).toHaveLength(2);
  });
});

describe("conversation", () => {
  beforeEach(() => {
    search = new URLSearchParams(`room=${ROOM_A}`);
  });

  it("loads history oldest first with sender labels and ignores an invalid room param", async () => {
    renderWithClient(<SupportPage />);
    const log = await screen.findByRole("log", { name: "Percakapan" });
    await within(log).findByText("pesan 1");
    const texts = within(log).getAllByText(/^pesan \d$/).map((n) => n.textContent);
    expect(texts).toEqual(["pesan 1", "pesan 2", "pesan 3"]);
    expect(within(log).getAllByText("Siti Aminah").length).toBe(3);
    expect(callsTo(`GET ${HISTORY_A}`)[0]).toContain(`limit=${HISTORY_LIMIT}`);

    cleanup();
    fetchMock.mockClear();
    search = new URLSearchParams("room=../../admin/users");
    renderWithClient(<SupportPage />);
    await screen.findByText("Pilih percakapan di daftar.");
    expect(callsTo("GET /api/bff/admin/chat-rooms")).toHaveLength(0);
  });

  it("pages older history with the before cursor and hides the button on a short page", async () => {
    history = (key) =>
      key.includes("before=")
        ? ok(historyPage(5, 10))
        : ok(historyPage(FULL_PAGE, 40));
    renderWithClient(<SupportPage />);
    await screen.findByText("pesan 40");
    expect(screen.queryByText("pesan 10")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Muat pesan sebelumnya" }));
    await screen.findByText("pesan 10");
    expect(callsTo(`GET ${HISTORY_A}`)[1]).toContain(`before=m-${String(40 - FULL_PAGE + 1).padStart(3, "0")}`);
    expect(screen.queryByRole("button", { name: "Muat pesan sebelumnya" })).toBeNull();
    // older page sits above the newer ones
    const order = screen.getAllByText(/^pesan \d+$/).map((n) => n.textContent);
    expect(order.indexOf("pesan 10")).toBeLessThan(order.indexOf("pesan 11"));
  });

  it("renders message text as plain text, never as HTML", async () => {
    history = () => ok([message({ id: "m-x", content: "<img src=x onerror=alert(1)><b>bold</b>" })]);
    renderWithClient(<SupportPage />);
    const log = await screen.findByRole("log", { name: "Percakapan" });
    await within(log).findByText("<img src=x onerror=alert(1)><b>bold</b>");
    expect(log.querySelector("img")).toBeNull();
    expect(log.querySelector("b")).toBeNull();
  });

  it("shows attachments as safe new-tab links and refuses non-http urls", async () => {
    history = () =>
      ok([
        message({ id: "m-1", type: "image", content: null, file_url: "https://storage.test/a.png?sig=1", created_at: "2026-12-09T08:01:00Z" }),
        message({ id: "m-2", type: "document", content: null, file_url: "javascript:alert(1)", created_at: "2026-12-09T08:02:00Z" }),
        message({ id: "m-3", type: "image", content: null, created_at: "2026-12-09T08:03:00Z" }),
      ]);
    renderWithClient(<SupportPage />);
    const link = await screen.findByRole("link", { name: "Buka lampiran gambar" });
    expect(link.getAttribute("href")).toBe("https://storage.test/a.png?sig=1");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
    expect(screen.queryByRole("link", { name: /dokumen/ })).toBeNull();
    expect(screen.getAllByText("Lampiran tidak tersedia")).toHaveLength(2);
  });

  it("history error keeps loaded messages and shows a banner", async () => {
    renderWithClient(<SupportPage />);
    await screen.findByText("pesan 3");
    history = () => fail(503, "BACKEND_UNAVAILABLE");
    await userEvent.click(screen.getByRole("button", { name: "Muat ulang percakapan" }));
    await waitFor(() => expect(screen.getAllByRole("alert").length).toBeGreaterThan(0));
    expect(screen.getByText("pesan 3")).toBeTruthy();
  });
});

describe("sending", () => {
  beforeEach(() => {
    search = new URLSearchParams(`room=${ROOM_A}`);
  });

  it("double click sends exactly one POST, clears the box, and the WS echo of the same id shows once", async () => {
    send = () => slow(ok(message({ id: "m-sent", sender_id: SELF_ID, content: "halo", created_at: "2026-12-09T09:00:00Z" }), 201));
    renderWithClient(<SupportPage />);
    await screen.findByText("pesan 3");
    const ws = await openSocket();
    await userEvent.type(screen.getByLabelText("Pesan"), "  halo  ");
    const button = screen.getByRole("button", { name: "Kirim" });
    fireEvent.click(button);
    fireEvent.click(button);
    const log = screen.getByRole("log", { name: "Percakapan" });
    await within(log).findByText("halo");
    expect(callsTo(SEND_A)).toHaveLength(1);
    expect(bodyOf(SEND_A)).toEqual({ type: "text", content: "halo" });
    expect((screen.getByLabelText("Pesan") as HTMLTextAreaElement).value).toBe("");
    act(() => ws.receive({ event: "message:new", payload: message({ id: "m-sent", sender_id: SELF_ID, content: "halo", created_at: "2026-12-09T09:00:00Z" }) }));
    expect(within(log).getAllByText("halo")).toHaveLength(1);
    expect(screen.getByText("Anda")).toBeTruthy();
  });

  it("disables the message box and the file input while a send is pending, then re-enables them", async () => {
    send = () => slow(ok(message({ id: "m-sent", sender_id: SELF_ID, content: "halo", created_at: "2026-12-09T09:00:00Z" }), 201), 150);
    renderWithClient(<SupportPage />);
    await screen.findByText("pesan 3");
    const box = screen.getByLabelText("Pesan") as HTMLTextAreaElement;
    const fileInput = screen.getByLabelText("Lampiran") as HTMLInputElement;
    await userEvent.type(box, "halo");
    fireEvent.click(screen.getByRole("button", { name: "Kirim" }));
    await waitFor(() => expect(box.disabled).toBe(true));
    expect(fileInput.disabled).toBe(true);
    expect(box.value).toBe("halo"); // not wiped mid-send
    await waitFor(() => expect(box.disabled).toBe(false));
    expect(fileInput.disabled).toBe(false);
    expect(box.value).toBe("");
  });

  it("does not send an empty or whitespace-only message", async () => {
    renderWithClient(<SupportPage />);
    await screen.findByText("pesan 3");
    await userEvent.type(screen.getByLabelText("Pesan"), "   ");
    await userEvent.click(screen.getByRole("button", { name: "Kirim" }));
    expect(callsTo(SEND_A)).toHaveLength(0);
    expect(screen.getByRole("alert").textContent).toContain("Tulis pesan");
  });

  it("keeps the draft and shows the backend reason when the send fails (429, one request)", async () => {
    send = () => fail(429, "RATE_LIMITED");
    renderWithClient(<SupportPage />);
    await screen.findByText("pesan 3");
    await userEvent.type(screen.getByLabelText("Pesan"), "halo");
    await userEvent.click(screen.getByRole("button", { name: "Kirim" }));
    await screen.findByText("Terlalu banyak permintaan. Tunggu sebentar, lalu coba lagi.");
    expect(callsTo(SEND_A)).toHaveLength(1);
    expect((screen.getByLabelText("Pesan") as HTMLTextAreaElement).value).toBe("halo");
  });

  it("rejects a too long message before any request", async () => {
    renderWithClient(<SupportPage />);
    await screen.findByText("pesan 3");
    fireEvent.change(screen.getByLabelText("Pesan"), { target: { value: "x".repeat(4001) } });
    await userEvent.click(screen.getByRole("button", { name: "Kirim" }));
    expect(callsTo(SEND_A)).toHaveLength(0);
    expect(screen.getByRole("alert").textContent).toContain("4000");
  });

  function pick(file: File): void {
    fireEvent.change(screen.getByLabelText("Lampiran"), { target: { files: [file] } });
  }

  it("validates attachment type and size before presign", async () => {
    renderWithClient(<SupportPage />);
    await screen.findByText("pesan 3");
    pick(new File(["x"], "a.txt", { type: "text/plain" }));
    expect(screen.getByRole("alert").textContent).toContain("Tipe file tidak didukung");
    const big = new File(["x"], "big.png", { type: "image/png" });
    Object.defineProperty(big, "size", { value: ATTACHMENT_MAX_BYTES + 1 });
    pick(big);
    expect(screen.getByRole("alert").textContent).toContain("Ukuran file maksimal 10 MB");
    await userEvent.click(screen.getByRole("button", { name: "Kirim" }));
    expect(callsTo("POST /api/bff/uploads/presign")).toHaveLength(0);
    expect(callsTo(SEND_A)).toHaveLength(0);
  });

  it("uploads through presign (purpose chat_attachment), a credential-less PUT, then sends the file key", async () => {
    renderWithClient(<SupportPage />);
    await screen.findByText("pesan 3");
    pick(new File(["png"], "foto.png", { type: "image/png" }));
    await userEvent.click(screen.getByRole("button", { name: "Kirim" }));
    await waitFor(() => expect(callsTo(SEND_A)).toHaveLength(1));
    expect(bodyOf("POST /api/bff/uploads/presign")).toMatchObject({ purpose: "chat_attachment", content_type: "image/png" });
    const put = fetchMock.mock.calls.find(([url]) => String(url).startsWith("https://storage.test/"));
    expect(put?.[1]?.method).toBe("PUT");
    expect(put?.[1]?.credentials).toBe("omit");
    expect(bodyOf(SEND_A)).toEqual({ type: "image", content: "private/chat/u/k.png" });
  });

  it("a failed storage PUT sends no message and keeps the file", async () => {
    putUpload = () => new Response("no", { status: 403 });
    renderWithClient(<SupportPage />);
    await screen.findByText("pesan 3");
    pick(new File(["png"], "foto.png", { type: "image/png" }));
    await userEvent.click(screen.getByRole("button", { name: "Kirim" }));
    await screen.findByText(/Gagal mengunggah lampiran/);
    expect(callsTo(SEND_A)).toHaveLength(0);
    expect(screen.getByText("foto.png")).toBeTruthy();
  });
});

describe("room info after the inbox drops the room", () => {
  it("keeps the last known room (name, sender labels, ownership) once my reply removes it from the unanswered list", async () => {
    search = new URLSearchParams(`room=${ROOM_A}&unanswered=true`);
    let replied = false;
    inbox = () => json(inboxBody(replied ? [] : [ROOM_UNANSWERED]));
    send = () => {
      replied = true;
      return ok(message({ id: "m-sent", sender_id: SELF_ID, content: "halo", created_at: "2026-12-09T09:00:00Z" }), 201);
    };
    renderWithClient(<SupportPage />);
    await screen.findByRole("heading", { name: "Siti Aminah" });
    expect(screen.getByRole("button", { name: "Ambil alih" })).toBeTruthy();
    await userEvent.type(screen.getByLabelText("Pesan"), "halo");
    await userEvent.click(screen.getByRole("button", { name: "Kirim" }));
    const log = screen.getByRole("log", { name: "Percakapan" });
    await within(log).findByText("halo");
    await screen.findByText("Semua percakapan sudah dibalas."); // the inbox refetch dropped the room
    expect(screen.getByRole("heading", { name: "Siti Aminah" })).toBeTruthy();
    expect(within(log).getAllByText("Siti Aminah")).toHaveLength(3);
    expect(screen.queryByRole("button", { name: "Ambil alih" })).toBeNull();
  });
});

describe("live updates", () => {
  beforeEach(() => {
    search = new URLSearchParams(`room=${ROOM_A}`);
  });

  it("shows a message:new for the open room, ignores other rooms, and refreshes the inbox", async () => {
    renderWithClient(<SupportPage />);
    await screen.findByText("pesan 3");
    const ws = await openSocket();
    const inboxCalls = callsTo(INBOX).length;
    act(() => ws.receive({ event: "message:new", payload: message({ id: "m-live", content: "baru dari WS", created_at: "2026-12-09T10:00:00Z" }) }));
    await screen.findByText("baru dari WS");
    act(() => ws.receive({ event: "message:new", payload: message({ id: "m-other", chat_room_id: ROOM_B, content: "ruang lain", created_at: "2026-12-09T10:01:00Z" }) }));
    expect(screen.queryByText("ruang lain")).toBeNull();
    await waitFor(() => expect(callsTo(INBOX).length).toBeGreaterThan(inboxCalls));
  });

  it("a reconnect (second connected event) resyncs inbox and history", async () => {
    renderWithClient(<SupportPage />);
    await screen.findByText("pesan 3");
    const ws = await openSocket();
    const before = { inbox: callsTo(INBOX).length, history: callsTo(`GET ${HISTORY_A}`).length };
    act(() => ws.receive({ event: "connected", payload: { user_id: SELF_ID } }));
    await waitFor(() => expect(callsTo(INBOX).length).toBe(before.inbox + 1));
    expect(callsTo(`GET ${HISTORY_A}`).length).toBe(before.history + 1);
  });

  it("resyncs inbox and history exactly once on every connected event, then stays off the poll", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderWithClient(
      <StrictMode>
        <SupportPage />
      </StrictMode>,
    );
    await screen.findByText("pesan 3");
    // two failed attempts (outage), well under one poll interval
    for (let i = 0; i < 2; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(WS_MAX_DELAY_MS);
      });
      act(() => FakeWebSocket.last.drop());
    }
    await act(async () => {
      await vi.advanceTimersByTimeAsync(WS_MAX_DELAY_MS);
    });
    const before = { inbox: callsTo(INBOX).length, history: callsTo(`GET ${HISTORY_A}`).length };
    expect(FakeWebSocket.live()).toHaveLength(1);
    act(() => FakeWebSocket.last.accept()); // the FIRST connected of this page
    await waitFor(() => expect(callsTo(INBOX).length).toBe(before.inbox + 1));
    await waitFor(() => expect(callsTo(`GET ${HISTORY_A}`).length).toBe(before.history + 1));
    // polling is stopped while open, and nothing else resyncs
    await act(async () => {
      await vi.advanceTimersByTimeAsync(publicConfig.pollIntervalMs * 3);
    });
    expect(callsTo(INBOX).length).toBe(before.inbox + 1);
    expect(callsTo(`GET ${HISTORY_A}`).length).toBe(before.history + 1);
  });

  it("unmount closes the socket", async () => {
    const { unmount } = renderWithClient(<SupportPage />);
    await screen.findByText("pesan 3");
    await openSocket();
    unmount();
    expect(FakeWebSocket.live()).toHaveLength(0);
  });
});

describe("polling fallback", () => {
  async function inboxAfter(ms: number): Promise<number> {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
    return callsTo(INBOX).length;
  }

  it("polls at pollIntervalMs while the socket is down and stops once it is open", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderWithClient(<SupportPage />);
    await screen.findAllByText("Siti Aminah");
    const base = callsTo(INBOX).length;
    expect(await inboxAfter(publicConfig.pollIntervalMs - 1000)).toBe(base);
    expect(await inboxAfter(1000)).toBe(base + 1);
    expect(await inboxAfter(publicConfig.pollIntervalMs)).toBe(base + 2);

    const ws = FakeWebSocket.last;
    act(() => ws.accept());
    const open = callsTo(INBOX).length;
    expect(await inboxAfter(publicConfig.pollIntervalMs * 3)).toBe(open);

    act(() => ws.drop()); // down again: polling resumes (never faster than the interval)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    const down = callsTo(INBOX).length;
    expect(await inboxAfter(publicConfig.pollIntervalMs - 1000)).toBe(down);
    expect(await inboxAfter(1000)).toBe(down + 1);
  });
});

describe("connection status", () => {
  it("after the attempt limit shows 'Koneksi terputus' and a working reconnect button", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderWithClient(<SupportPage />);
    for (let i = 0; i < WS_MAX_ATTEMPTS; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(WS_MAX_DELAY_MS);
      });
      act(() => FakeWebSocket.last.drop());
    }
    expect(screen.getByText("Koneksi terputus")).toBeTruthy();
    const tickets = ticketN;
    fireEvent.click(screen.getByRole("button", { name: "Sambungkan ulang" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(ticketN).toBe(tickets + 1);
    act(() => FakeWebSocket.last.accept());
    expect(screen.queryByText("Koneksi terputus")).toBeNull();
    expect(screen.getByText("Terhubung")).toBeTruthy();
  });
});

describe("unconfigured realtime (I-2)", () => {
  const original = publicConfig.wsBaseUrl;
  afterEach(() => {
    Object.defineProperty(publicConfig, "wsBaseUrl", { value: original, configurable: true, writable: true });
  });

  it("names NEXT_PUBLIC_TREVORA_WS_URL, has no reconnect button, never asks for a ticket and keeps polling", async () => {
    Object.defineProperty(publicConfig, "wsBaseUrl", { value: "ws://localhost:8080/api/v1/ws", configurable: true, writable: true });
    vi.stubGlobal("location", { hostname: "admin.example.com", protocol: "https:" });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderWithClient(<SupportPage />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(screen.getByText("Chat realtime tidak dikonfigurasi")).toBeTruthy();
    expect(screen.getByText(/NEXT_PUBLIC_TREVORA_WS_URL/)).toBeTruthy();
    expect(screen.queryByText("Koneksi terputus")).toBeNull();
    expect(screen.queryByRole("button", { name: "Sambungkan ulang" })).toBeNull();
    expect(ticketN).toBe(0);
    expect(FakeWebSocket.instances).toHaveLength(0);
    const before = callsTo(INBOX).length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(publicConfig.pollIntervalMs);
    });
    expect(callsTo(INBOX).length).toBeGreaterThan(before);
  });
});

describe("assign", () => {
  it("takes over an unassigned room with exactly one POST even on double click", async () => {
    search = new URLSearchParams(`room=${ROOM_A}`);
    assign = () => slow(ok({ assigned: true }));
    renderWithClient(<SupportPage />);
    await screen.findByText("pesan 3");
    const button = await screen.findByRole("button", { name: "Ambil alih" });
    fireEvent.click(button);
    fireEvent.click(button);
    await screen.findByText("Percakapan diambil alih.");
    expect(callsTo(ASSIGN_A)).toHaveLength(1);
  });

  it("asks for confirmation before taking a room from another admin, and hides the button for my own room", async () => {
    search = new URLSearchParams(`room=${ROOM_C}`);
    routeFetch((key) => {
      if (key.startsWith(INBOX)) return inbox();
      if (key.startsWith(`GET /api/bff/admin/chat-rooms/${ROOM_C}/messages`)) return ok(historyPage(1, 1, ROOM_C));
      if (key === `POST /api/bff/admin/chat-rooms/${ROOM_C}/assign`) return assign();
      return undefined;
    });
    renderWithClient(<SupportPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Ambil alih" }));
    expect(callsTo(`POST /api/bff/admin/chat-rooms/${ROOM_C}/assign`)).toHaveLength(0);
    expect(screen.getByText(/sedang ditangani admin lain/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Ya, ambil alih" }));
    await screen.findByText("Percakapan diambil alih.");
    expect(callsTo(`POST /api/bff/admin/chat-rooms/${ROOM_C}/assign`)).toHaveLength(1);

    cleanup();
    search = new URLSearchParams(`room=${ROOM_B}`);
    routeFetch((key) => (key.startsWith(INBOX) ? inbox() : key.includes("/messages") ? ok([]) : undefined));
    renderWithClient(<SupportPage />);
    await screen.findByRole("heading", { name: "Alex Tanaka" });
    expect(screen.queryByRole("button", { name: "Ambil alih" })).toBeNull();
  });

  it("asks for confirmation when the room's ownership is unknown (room not on the loaded inbox page)", async () => {
    search = new URLSearchParams(`room=${ROOM_A}`);
    inbox = () => json(inboxBody([ROOM_ANSWERED])); // ROOM_A is not on the page
    renderWithClient(<SupportPage />);
    await screen.findByText("pesan 3");
    await screen.findAllByText("Alex Tanaka");
    await userEvent.click(screen.getByRole("button", { name: "Ambil alih" }));
    expect(callsTo(ASSIGN_A)).toHaveLength(0);
    expect(screen.getByText(/belum diketahui/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Batal" }));
    expect(screen.queryByText(/belum diketahui/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Ambil alih" }));
    await userEvent.click(screen.getByRole("button", { name: "Ya, ambil alih" }));
    await screen.findByText("Percakapan diambil alih.");
    expect(callsTo(ASSIGN_A)).toHaveLength(1);
  });

  it("shows the backend reason when assigning fails", async () => {
    search = new URLSearchParams(`room=${ROOM_A}`);
    assign = () => fail(404, "CHAT_ROOM_NOT_FOUND");
    renderWithClient(<SupportPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Ambil alih" }));
    await screen.findByText("Ruang chat tidak ditemukan.");
  });
});
