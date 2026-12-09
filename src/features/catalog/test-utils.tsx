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

export function makeTestClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

export function renderWithClient(ui: ReactElement, client: QueryClient = makeTestClient()): ReturnType<typeof render> {
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

// Holds every non-GET request until the returned release() is called, so a double click is tested
// while the first request is still in flight (a mocked fetch otherwise answers within the same tick).
export function holdWrites(): () => void {
  const base = fetchMock.getMockImplementation();
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  fetchMock.mockImplementation(async (url, init) => {
    if (init?.method !== undefined && init.method !== "GET") await gate;
    return (base as typeof fetch)(url, init);
  });
  return release;
}
