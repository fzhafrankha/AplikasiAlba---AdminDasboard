// Hand-written WebSocket double for tests (no real network). Install with installFakeWebSocket().
import { vi } from "vitest";

export class FakeWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static instances: FakeWebSocket[] = [];

  readyState: number = FakeWebSocket.CONNECTING;
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: ((ev: { code: number }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  closeCalls: number[] = [];

  constructor(readonly url: string) {
    FakeWebSocket.instances.push(this);
  }

  close(code = 1000): void {
    this.closeCalls.push(code);
    this.readyState = FakeWebSocket.CLOSED;
  }

  get ticket(): string {
    return new URL(this.url).searchParams.get("ticket") ?? "";
  }

  // Server accepts the upgrade and sends its `connected` event.
  accept(): void {
    this.readyState = FakeWebSocket.OPEN;
    this.onopen?.({});
    this.receive({ event: "connected", payload: { user_id: "u" } });
  }

  receive(envelope: unknown): void {
    this.onmessage?.({ data: typeof envelope === "string" ? envelope : JSON.stringify(envelope) });
  }

  // Server or network drops the socket (1006 = handshake refused / abnormal).
  drop(code = 1006): void {
    this.readyState = FakeWebSocket.CLOSED;
    this.onerror?.({});
    this.onclose?.({ code });
  }

  static get last(): FakeWebSocket {
    const ws = FakeWebSocket.instances.at(-1);
    if (!ws) throw new Error("no WebSocket was created");
    return ws;
  }

  static live(): FakeWebSocket[] {
    return FakeWebSocket.instances.filter((w) => w.readyState !== FakeWebSocket.CLOSED);
  }
}

export function installFakeWebSocket(): void {
  FakeWebSocket.instances = [];
  vi.stubGlobal("WebSocket", FakeWebSocket);
}
