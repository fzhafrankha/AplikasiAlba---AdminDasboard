// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { StrictMode, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { publicConfig } from "@/config/public";
import { setRedirectToLogin } from "@/lib/api";

import {
  WS_INITIAL_DELAY_MS,
  WS_MAX_ATTEMPTS,
  WS_MAX_DELAY_MS,
  WS_NORMAL_CLOSE_CODE,
  WS_POLICY_CLOSE_CODE,
} from "./constants";
import { FakeWebSocket, installFakeWebSocket } from "./fake-websocket";
import type { SocketEvent } from "./schemas";
import { callsTo, fail, fetchMock, ok, routeFetch } from "./test-utils";
import { useChatSocket } from "./use-chat-socket";

const TICKET_CALL = "POST /api/bff/ws/ticket";
let ticketCount = 0;
let ticketResponse: () => Response | Promise<Response>;

function mountRoutes(): void {
  ticketCount = 0;
  ticketResponse = () => ok({ ticket: `T${++ticketCount}`, expires_in: 60 });
  routeFetch((key) => (key === TICKET_CALL ? ticketResponse() : undefined));
}

async function flush(ms = 0): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

const tickets = (): number => callsTo(TICKET_CALL).length;

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(1); // no jitter reduction: delay == base
  installFakeWebSocket();
  mountRoutes();
  setRedirectToLogin(vi.fn());
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("useChatSocket", () => {
  it("requests a ticket, connects with it in the URL and reports open", async () => {
    const { result } = renderHook(() => useChatSocket());
    expect(result.current.status).toBe("connecting");
    await flush();
    expect(tickets()).toBe(1);
    expect(FakeWebSocket.last.url).toContain("/api/v1/ws");
    expect(FakeWebSocket.last.ticket).toBe("T1");
    act(() => FakeWebSocket.last.accept());
    expect(result.current.status).toBe("open");
  });

  it("every reconnect requests a NEW ticket, after the exponential delay", async () => {
    const { result } = renderHook(() => useChatSocket());
    await flush();
    act(() => FakeWebSocket.last.accept());
    act(() => FakeWebSocket.last.drop(1012)); // server restart
    expect(result.current.status).toBe("connecting");

    await flush(WS_INITIAL_DELAY_MS - 1);
    expect(tickets()).toBe(1);
    await flush(1);
    expect(tickets()).toBe(2);
    expect(FakeWebSocket.last.ticket).toBe("T2");

    // handshake refused repeatedly (no `connected`): delays double, a new ticket each time
    act(() => FakeWebSocket.last.drop());
    await flush(WS_INITIAL_DELAY_MS * 2 - 1);
    expect(tickets()).toBe(2);
    await flush(1);
    expect(tickets()).toBe(3);
    act(() => FakeWebSocket.last.drop());
    await flush(WS_INITIAL_DELAY_MS * 4 - 1);
    expect(tickets()).toBe(3);
    await flush(1);
    expect(tickets()).toBe(4);
    expect(FakeWebSocket.instances.map((w) => w.ticket)).toEqual(["T1", "T2", "T3", "T4"]);
  });

  it("caps the delay at WS_MAX_DELAY_MS", async () => {
    renderHook(() => useChatSocket());
    await flush();
    for (let i = 1; i < WS_MAX_ATTEMPTS; i++) {
      act(() => FakeWebSocket.last.drop());
      await flush(WS_MAX_DELAY_MS); // never needs more than the cap
      expect(tickets()).toBe(i + 1);
    }
  });

  it("applies jitter: a low random draw shortens the delay but never below the floor", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    renderHook(() => useChatSocket());
    await flush();
    act(() => FakeWebSocket.last.drop());
    await flush(WS_INITIAL_DELAY_MS / 2 - 1);
    expect(tickets()).toBe(1);
    await flush(1);
    expect(tickets()).toBe(2);
  });

  it("gives up after WS_MAX_ATTEMPTS, reports closed, and a manual reconnect starts over", async () => {
    const { result } = renderHook(() => useChatSocket());
    await flush();
    for (let i = 1; i < WS_MAX_ATTEMPTS; i++) {
      act(() => FakeWebSocket.last.drop());
      await flush(WS_MAX_DELAY_MS);
    }
    expect(tickets()).toBe(WS_MAX_ATTEMPTS);
    act(() => FakeWebSocket.last.drop());
    expect(result.current.status).toBe("closed");

    await flush(WS_MAX_DELAY_MS * 10);
    expect(tickets()).toBe(WS_MAX_ATTEMPTS);
    expect(vi.getTimerCount()).toBe(0);

    act(() => result.current.reconnect());
    expect(result.current.status).toBe("connecting");
    await flush();
    expect(tickets()).toBe(WS_MAX_ATTEMPTS + 1);
    expect(FakeWebSocket.last.ticket).toBe(`T${WS_MAX_ATTEMPTS + 1}`);
    act(() => FakeWebSocket.last.accept());
    expect(result.current.status).toBe("open");
  });

  it("reconnect() while a connection is live or pending does not open a second socket", async () => {
    const { result } = renderHook(() => useChatSocket());
    await flush();
    act(() => result.current.reconnect());
    act(() => FakeWebSocket.last.accept());
    act(() => result.current.reconnect());
    await flush();
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(tickets()).toBe(1);
  });

  it("the failure count restarts after the server's connected event", async () => {
    const { result } = renderHook(() => useChatSocket());
    await flush();
    for (let i = 1; i < WS_MAX_ATTEMPTS; i++) {
      act(() => FakeWebSocket.last.drop());
      await flush(WS_MAX_DELAY_MS);
    }
    act(() => FakeWebSocket.last.accept());
    for (let i = 1; i < WS_MAX_ATTEMPTS; i++) {
      act(() => FakeWebSocket.last.drop());
      await flush(WS_MAX_DELAY_MS);
    }
    expect(result.current.status).toBe("connecting"); // still trying, not given up
  });

  it("does not loop on a dead session (401 on the ticket) and does not retry", async () => {
    ticketResponse = () => fail(401, "TOKEN_REVOKED");
    const { result } = renderHook(() => useChatSocket());
    await flush(WS_MAX_DELAY_MS * 10);
    expect(result.current.status).toBe("closed");
    expect(FakeWebSocket.instances).toHaveLength(0);
    expect(tickets()).toBe(1);
  });

  it("treats a 503 on the ticket as a failed attempt and backs off", async () => {
    let n = 0;
    ticketResponse = () => (++n === 1 ? fail(503, "BACKEND_UNAVAILABLE") : ok({ ticket: `T${n}`, expires_in: 60 }));
    const { result } = renderHook(() => useChatSocket());
    await flush();
    expect(tickets()).toBe(1);
    expect(result.current.status).toBe("connecting");
    await flush(WS_INITIAL_DELAY_MS);
    expect(tickets()).toBe(2);
    expect(FakeWebSocket.instances).toHaveLength(1);
  });

  it("does not reconnect after a policy close (session revoked)", async () => {
    const { result } = renderHook(() => useChatSocket());
    await flush();
    act(() => FakeWebSocket.last.accept());
    act(() => FakeWebSocket.last.drop(WS_POLICY_CLOSE_CODE));
    expect(result.current.status).toBe("closed");
    await flush(WS_MAX_DELAY_MS * 3);
    expect(tickets()).toBe(1);
  });

  it("delivers parsed events to listeners until they unsubscribe; ignores junk frames", async () => {
    const { result } = renderHook(() => useChatSocket());
    const seen: SocketEvent[] = [];
    let off = (): void => undefined;
    act(() => {
      off = result.current.onMessage((e) => seen.push(e));
    });
    await flush();
    act(() => FakeWebSocket.last.accept());
    act(() => FakeWebSocket.last.receive("not json"));
    act(() => FakeWebSocket.last.receive({ nope: 1 }));
    act(() => FakeWebSocket.last.receive({ event: "message:new", payload: { id: "m1" } }));
    expect(seen.map((e) => e.event)).toEqual(["connected", "message:new"]);
    off();
    act(() => FakeWebSocket.last.receive({ event: "message:new", payload: { id: "m2" } }));
    expect(seen).toHaveLength(2);
  });

  describe("unmount", () => {
    it("closes an open socket normally, removes handlers and listeners, and never reconnects", async () => {
      const { result, unmount } = renderHook(() => useChatSocket());
      const seen: SocketEvent[] = [];
      act(() => {
        result.current.onMessage((e) => seen.push(e));
      });
      await flush();
      const ws = FakeWebSocket.last;
      act(() => ws.accept());
      const before = seen.length;
      unmount();
      expect(ws.closeCalls).toEqual([WS_NORMAL_CLOSE_CODE]);
      expect(ws.onclose).toBeNull();
      expect(ws.onmessage).toBeNull();
      expect(ws.onerror).toBeNull();
      expect(ws.onopen).toBeNull();
      expect(vi.getTimerCount()).toBe(0);
      await flush(WS_MAX_DELAY_MS * 5);
      expect(tickets()).toBe(1);
      expect(FakeWebSocket.instances).toHaveLength(1);
      expect(seen).toHaveLength(before);
    });

    it("cancels a pending backoff timer", async () => {
      const { unmount } = renderHook(() => useChatSocket());
      await flush();
      act(() => FakeWebSocket.last.drop());
      expect(vi.getTimerCount()).toBeGreaterThan(0);
      unmount();
      expect(vi.getTimerCount()).toBe(0);
      await flush(WS_MAX_DELAY_MS * 5);
      expect(tickets()).toBe(1);
    });

    it("does not create a socket when the ticket resolves after unmount", async () => {
      let release: (r: Response) => void = () => undefined;
      ticketResponse = () => new Promise<Response>((resolve) => (release = resolve));
      const { unmount } = renderHook(() => useChatSocket());
      await flush();
      expect(tickets()).toBe(1);
      unmount();
      await act(async () => {
        release(ok({ ticket: "T-late", expires_in: 60 }));
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(FakeWebSocket.instances).toHaveLength(0);
      expect(vi.getTimerCount()).toBe(0);
    });

    it("StrictMode double mount yields exactly one ticket and one live socket", async () => {
      const wrapper = ({ children }: { children: ReactNode }): React.JSX.Element => <StrictMode>{children}</StrictMode>;
      const { result, unmount } = renderHook(() => useChatSocket(), { wrapper });
      await flush();
      act(() => FakeWebSocket.last.accept());
      expect(tickets()).toBe(1);
      expect(FakeWebSocket.live()).toHaveLength(1);
      expect(result.current.status).toBe("open");
      unmount();
      expect(FakeWebSocket.live()).toHaveLength(0);
      expect(fetchMock).toHaveBeenCalled();
    });
  });
});

describe("useChatSocket WebSocket URL guard (I-2)", () => {
  const original = publicConfig.wsBaseUrl;
  function setWs(url: string): void {
    Object.defineProperty(publicConfig, "wsBaseUrl", { value: url, configurable: true, writable: true });
  }
  function setPage(hostname: string, protocol: string): void {
    vi.stubGlobal("location", { hostname, protocol });
  }
  afterEach(() => setWs(original));

  it.each([
    ["localhost base on a deployed page", "ws://localhost:8080/api/v1/ws", "admin.example.com", "https:"],
    ["127.0.0.1 base on a deployed page", "ws://127.0.0.1:8080/ws", "admin.example.com", "http:"],
    ["ws: base on an https page", "ws://api.example.com/api/v1/ws", "admin.example.com", "https:"],
    ["unparseable base", "not a url", "admin.example.com", "https:"],
    ["http scheme base", "https://api.example.com/api/v1/ws", "admin.example.com", "https:"],
  ])("refuses %s: no ticket, no socket, terminal unconfigured, no timers", async (_n, base, host, proto) => {
    setWs(base);
    setPage(host, proto);
    const { result } = renderHook(() => useChatSocket());
    await flush();
    expect(result.current.status).toBe("unconfigured");
    expect(tickets()).toBe(0);
    expect(FakeWebSocket.instances).toHaveLength(0);
    act(() => result.current.reconnect());
    await flush(WS_MAX_DELAY_MS * 10);
    expect(result.current.status).toBe("unconfigured");
    expect(tickets()).toBe(0);
    expect(FakeWebSocket.instances).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("connects with a valid wss: base on a deployed https page", async () => {
    setWs("wss://api.example.com/api/v1/ws");
    setPage("admin.example.com", "https:");
    const { result } = renderHook(() => useChatSocket());
    await flush();
    expect(tickets()).toBe(1);
    expect(FakeWebSocket.last.url).toBe("wss://api.example.com/api/v1/ws?ticket=T1");
    act(() => FakeWebSocket.last.accept());
    expect(result.current.status).toBe("open");
  });

  it("connects with a localhost ws: base on a localhost page", async () => {
    setWs("ws://localhost:8080/api/v1/ws");
    setPage("localhost", "http:");
    const { result } = renderHook(() => useChatSocket());
    await flush();
    expect(tickets()).toBe(1);
    act(() => FakeWebSocket.last.accept());
    expect(result.current.status).toBe("open");
  });
});
