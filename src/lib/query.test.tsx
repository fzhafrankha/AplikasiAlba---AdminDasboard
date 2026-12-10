// @vitest-environment jsdom
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { ErrorState } from "@/components/error-state";
import { publicConfig } from "@/config/public";

import { ApiError } from "./api";
import { apiGet } from "./api-client";
import { makeQueryClient, SENSITIVE_QUERY_OPTIONS } from "./query";

const fetchMock = vi.fn<typeof fetch>();
const schema = z.object({ name: z.string() });
let responses: Response[] = [];

function fail(status: number, code: string): Response {
  return Response.json({ success: false, error: { code, message: "x", details: null } }, { status });
}

beforeEach(() => {
  fetchMock.mockReset();
  responses = [];
  fetchMock.mockImplementation(() => Promise.resolve(responses.shift() ?? fail(500, "EXHAUSTED")));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Widget(): React.JSX.Element {
  const q = useQuery({ queryKey: ["w"], queryFn: () => apiGet("admin/thing", schema) });
  if (q.isPending) return <p>memuat</p>;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  return <p>halo {q.data.name}</p>;
}

function renderWidget(): void {
  const client = makeQueryClient();
  // Keep the retry policy under test, only remove the real-time backoff.
  client.setDefaultOptions({ queries: { ...client.getDefaultOptions().queries, retryDelay: 0 } });
  render(
    <QueryClientProvider client={client}>
      <Widget />
    </QueryClientProvider>,
  );
}

describe("query retry policy (Review Focus 3)", () => {
  it("does not retry a 429", async () => {
    responses = [fail(429, "RATE_LIMITED"), fail(429, "RATE_LIMITED")];
    renderWidget();
    await screen.findByRole("alert");
    await new Promise((r) => setTimeout(r, 50)); // give a (wrong) retry time to happen
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not retry other 4xx", async () => {
    responses = [fail(404, "PAYMENT_NOT_FOUND"), fail(404, "PAYMENT_NOT_FOUND")];
    renderWidget();
    await screen.findByRole("alert");
    await new Promise((r) => setTimeout(r, 50));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("retries a 503 exactly once, then shows ErrorState; 'Coba lagi' triggers one new request", async () => {
    const user = userEvent.setup();
    responses = [fail(503, "BACKEND_UNAVAILABLE"), fail(503, "BACKEND_UNAVAILABLE")];
    renderWidget();
    await screen.findByRole("alert");
    expect(fetchMock).toHaveBeenCalledTimes(1 + publicConfig.queryMaxRetries);

    responses = [Response.json({ success: true, data: { name: "Trevora" } })];
    await user.click(screen.getByRole("button", { name: "Coba lagi" }));
    await screen.findByText("halo Trevora");
    expect(fetchMock).toHaveBeenCalledTimes(1 + publicConfig.queryMaxRetries + 1);
  });

  it("retries a network error once", async () => {
    fetchMock.mockReset();
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    renderWidget();
    await screen.findByRole("alert");
    expect(fetchMock).toHaveBeenCalledTimes(1 + publicConfig.queryMaxRetries);
  });

  it("does not retry a deterministic schema mismatch", async () => {
    responses = [Response.json({ success: true, data: { name: 5 } }), Response.json({ success: true, data: { name: 5 } })];
    renderWidget();
    await screen.findByRole("alert");
    await new Promise((r) => setTimeout(r, 50));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("query defaults", () => {
  it("uses config for stale/gc time and does not refetch on focus", () => {
    const q = makeQueryClient().getDefaultOptions().queries;
    expect(q?.staleTime).toBe(publicConfig.queryStaleTimeMs);
    expect(q?.gcTime).toBe(publicConfig.queryGcTimeMs);
    expect(q?.refetchOnWindowFocus).toBe(false);
  });

  it("SENSITIVE_QUERY_OPTIONS never lets data linger", () => {
    expect(SENSITIVE_QUERY_OPTIONS).toEqual({ gcTime: 0, staleTime: 0 });
  });

  it("ApiError type is what the retry policy keys on", () => {
    expect(new ApiError(429, "X", "x").status).toBe(429);
  });
});
