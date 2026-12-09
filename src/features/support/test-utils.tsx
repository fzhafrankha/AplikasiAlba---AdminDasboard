import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { vi } from "vitest";

export const fetchMock = vi.fn<typeof fetch>();

export function ok(data: unknown, status = 200): Response {
  return Response.json({ success: true, data }, { status });
}

export function fail(status: number, code: string, message = "x"): Response {
  return Response.json({ success: false, error: { code, message, details: null } }, { status });
}

export function json(body: unknown): Response {
  return Response.json(body);
}

// Routes the mocked backend by "METHOD /api/bff/path?query"; unknown routes are 404.
export function routeFetch(handler: (key: string, init?: RequestInit) => Response | Promise<Response> | undefined): void {
  fetchMock.mockReset();
  fetchMock.mockImplementation((url, init) => {
    const key = `${init?.method ?? "GET"} ${String(url)}`;
    return Promise.resolve(handler(key, init) ?? fail(404, "ROUTE_NOT_FOUND"));
  });
  vi.stubGlobal("fetch", fetchMock);
}

// Resolves after `ms`, so a second click can land while the first request is still in flight.
export function slow(response: Response, ms = 60): Promise<Response> {
  return new Promise((resolve) => setTimeout(() => resolve(response), ms));
}

export function callsTo(prefix: string): string[] {
  return fetchMock.mock.calls
    .map(([url, init]) => `${init?.method ?? "GET"} ${String(url)}`)
    .filter((key) => key.startsWith(prefix));
}

export function bodyOf(key: string): unknown {
  const call = fetchMock.mock.calls.find(([url, init]) => `${init?.method ?? "GET"} ${String(url)}` === key);
  return JSON.parse(String(call?.[1]?.body));
}

export function renderWithClient(ui: ReactElement): ReturnType<typeof render> & { rerenderPage: (next: ReactElement) => void } {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrap = (node: ReactElement): ReactElement => <QueryClientProvider client={client}>{node}</QueryClientProvider>;
  const result = render(wrap(ui));
  // Same client and same tree position, so component state survives (unlike a bare rerender).
  return { ...result, rerenderPage: (next) => result.rerender(wrap(next)) };
}
