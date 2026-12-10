"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { publicConfig } from "@/config/public";
import { ApiError } from "@/lib/api";
import { apiSend } from "@/lib/api-client";

import {
  WS_INITIAL_DELAY_MS,
  WS_JITTER_FLOOR,
  WS_MAX_ATTEMPTS,
  WS_MAX_DELAY_MS,
  WS_NORMAL_CLOSE_CODE,
  WS_POLICY_CLOSE_CODE,
  WS_START_DELAY_MS,
} from "./constants";
import { socketEventSchema, ticketSchema, type SocketEvent } from "./schemas";
import { wsBaseProblem } from "./ws-url";

// "connecting": ticket/handshake in flight, or waiting for the next backoff attempt.
// "closed": gave up (max attempts, dead session, session revoked); reconnect() starts over.
// "unconfigured": NEXT_PUBLIC_TREVORA_WS_URL is unusable on this page (see ws-url.ts). Terminal: no
// ticket is requested, no socket opened, reconnect() does nothing; list polling carries on.
export type ChatSocketStatus = "connecting" | "open" | "closed" | "unconfigured";
export type SocketListener = (event: SocketEvent) => void;
export type ChatSocket = {
  status: ChatSocketStatus;
  onMessage: (listener: SocketListener) => () => void;
  reconnect: () => void;
};

const HTTP_TOO_MANY = 429;
const HTTP_CLIENT_ERROR = 400;
const HTTP_SERVER_ERROR = 500;

// A 4xx other than 429 will not fix itself (dead session, no permission): stop instead of looping.
function isFatalTicketError(err: unknown): boolean {
  return err instanceof ApiError && err.status >= HTTP_CLIENT_ERROR && err.status < HTTP_SERVER_ERROR && err.status !== HTTP_TOO_MANY;
}

function backoffDelay(failures: number): number {
  const base = Math.min(WS_MAX_DELAY_MS, WS_INITIAL_DELAY_MS * 2 ** (failures - 1));
  return base * (WS_JITTER_FLOOR + (1 - WS_JITTER_FLOOR) * Math.random());
}

function socketUrl(ticket: string): string {
  const url = new URL(publicConfig.wsBaseUrl);
  url.searchParams.set("ticket", ticket); // the ticket is single-use; the access token never goes in a URL
  return url.toString();
}

function parseFrame(data: unknown): SocketEvent | null {
  if (typeof data !== "string") return null;
  try {
    const parsed = socketEventSchema.safeParse(JSON.parse(data));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

// One live WebSocket to the backend chat hub. Mount it ONCE per page and pass onMessage down.
// Every (re)connect first fetches a fresh single-use ticket. Frames are never logged.
export function useChatSocket(): ChatSocket {
  const [status, setStatus] = useState<ChatSocketStatus>("connecting");
  const listeners = useRef(new Set<SocketListener>());
  const restart = useRef<() => void>(() => undefined);

  useEffect(() => {
    const subscribed = listeners.current;
    let disposed = false;
    let busy = false; // a ticket request or a socket is in flight / live
    let failures = 0; // consecutive attempts that never reached the server's `connected` event
    let socket: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const giveUp = (): void => {
      busy = false;
      setStatus("closed");
    };
    const failed = (): void => {
      busy = false;
      failures += 1;
      if (failures >= WS_MAX_ATTEMPTS) return giveUp();
      setStatus("connecting");
      timer = setTimeout(() => void connect(), backoffDelay(failures));
    };

    const connect = async (): Promise<void> => {
      timer = undefined;
      if (disposed || busy) return;
      // Before the ticket request: a misconfigured URL must not burn a single-use ticket.
      if (wsBaseProblem(publicConfig.wsBaseUrl, globalThis.location) !== null) {
        setStatus("unconfigured");
        return;
      }
      busy = true;
      setStatus("connecting");
      let ticket: string;
      try {
        ticket = (await apiSend("POST", "ws/ticket", undefined, ticketSchema)).ticket;
      } catch (err) {
        if (disposed) return;
        return isFatalTicketError(err) ? giveUp() : failed();
      }
      if (disposed) return;
      let ws: WebSocket;
      try {
        ws = new WebSocket(socketUrl(ticket));
      } catch {
        return failed();
      }
      socket = ws;
      ws.onopen = () => setStatus("open");
      ws.onmessage = (ev: MessageEvent) => {
        const event = parseFrame(ev.data);
        if (!event) return;
        if (event.event === "connected") failures = 0;
        for (const listener of subscribed) listener(event);
      };
      // onerror is always followed by onclose; reconnects are scheduled only from here.
      ws.onclose = (ev: CloseEvent) => {
        socket = null;
        return ev.code === WS_POLICY_CLOSE_CODE ? giveUp() : failed();
      };
    };

    restart.current = () => {
      if (disposed || busy) return;
      clearTimeout(timer);
      failures = 0;
      void connect();
    };
    timer = setTimeout(() => void connect(), WS_START_DELAY_MS); // a StrictMode remount cancels this

    return () => {
      disposed = true;
      clearTimeout(timer);
      if (socket) {
        socket.onopen = null;
        socket.onmessage = null;
        socket.onclose = null;
        socket.onerror = null;
        socket.close(WS_NORMAL_CLOSE_CODE);
        socket = null;
      }
      subscribed.clear();
      restart.current = () => undefined;
    };
  }, []);

  const onMessage = useCallback((listener: SocketListener): (() => void) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);
  const reconnect = useCallback(() => restart.current(), []);

  return { status, onMessage, reconnect };
}
