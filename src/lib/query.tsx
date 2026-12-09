"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";

import { publicConfig } from "@/config/public";

import { ApiError } from "./api";

const HTTP_SERVER_ERROR = 500;
// Deterministic: the same response would fail validation again.
const NO_RETRY_CODES = new Set(["BAD_RESPONSE_SHAPE"]);

// Backend 4xx (incl. 429) never retries; 5xx and network errors retry up to queryMaxRetries.
function shouldRetry(failureCount: number, error: Error): boolean {
  if (failureCount >= publicConfig.queryMaxRetries) return false;
  if (error instanceof ApiError) return error.status >= HTTP_SERVER_ERROR && !NO_RETRY_CODES.has(error.code);
  return true;
}

export function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: shouldRetry,
        refetchOnWindowFocus: false,
        staleTime: publicConfig.queryStaleTimeMs,
        gcTime: publicConfig.queryGcTimeMs,
      },
    },
  });
}

// Spread into useQuery for data that must not linger in memory (KYC, documents, refund
// accounts, payment proofs). Prefer SensitiveReveal, which keeps data out of the cache entirely.
export const SENSITIVE_QUERY_OPTIONS: { gcTime: 0; staleTime: 0 } = { gcTime: 0, staleTime: 0 };

export function QueryProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [client] = useState(makeQueryClient);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
