import { getCloudflareContext } from "@opennextjs/cloudflare";
import { z } from "zod";

export type AllowRule = { method: string; pattern: RegExp };

const MIN_SECRET_LENGTH = 32;

// Request bodies larger than this are refused before (content-length) or while (streamed) reading.
// Mirrors the backend's 1 MB BODY_TOO_LARGE cap, so an anonymous client cannot make the shared
// isolate buffer more than the backend would accept anyway.
export const bffMaxBodyBytes = 1024 * 1024;
// Upper bound for a backend call. Generous for the slowest admin list; short enough that a hung
// backend frees the isolate. The client refresh timeout (publicConfig.refreshTimeoutMs) is longer
// on purpose so the BFF's 504 reaches the browser before the browser gives up.
export const bffBackendTimeoutMs = 30_000;
// Largest backend list response the BFF will parse to strip sensitive keys (100 rows per page max).
// Larger bodies are refused with 502 RESPONSE_TOO_LARGE, never passed through unfiltered.
export const bffSanitizeMaxBytes = 2 * 1024 * 1024;
// Placeholder committed in wrangler.jsonc: a deploy that forgot to set the real URL must fail loudly.
const UNSET_API_HOST_SUFFIX = ".invalid";

// Paths relative to /api/v1, matched against the normalized path (no leading or
// trailing slash, no "." / ".." / empty segments). Anything not listed is a 404.
// auth/* is deliberately absent: those calls have their own routes under app/api/auth.
const BFF_ALLOWLIST: readonly AllowRule[] = [
  ...(["GET", "POST", "PATCH", "PUT", "DELETE"] as const).map((method) => ({
    method,
    pattern: /^admin\/.+$/,
  })),
  { method: "GET", pattern: /^me$/ },
  // The admin's own name (account page).
  { method: "PATCH", pattern: /^me$/ },
  // The admin's backup sign-in email.
  { method: "GET", pattern: /^me\/mfa-email$/ },
  { method: "POST", pattern: /^me\/mfa-email(\/verify)?$/ },
  { method: "POST", pattern: /^uploads\/presign$/ },
  { method: "GET", pattern: /^bookings\/[^/]+$/ },
  { method: "POST", pattern: /^bookings\/[^/]+\/cancel$/ },
  // Schedule detail/actions only. Root create is guide-only on the backend; the list is admin/tour-schedules.
  { method: "GET", pattern: /^tour-schedules(\/.+)?$/ },
  ...(["POST", "PATCH", "DELETE"] as const).map((method) => ({
    method,
    pattern: /^tour-schedules\/.+$/,
  })),
  // Catalog reads for the admin catalog and visa pages (writes go through admin/**).
  { method: "GET", pattern: /^countries$/ },
  { method: "GET", pattern: /^countries\/[^/]+$/ },
  { method: "GET", pattern: /^destinations$/ },
  { method: "GET", pattern: /^destinations\/[^/]+$/ },
  { method: "GET", pattern: /^destinations\/[^/]+\/tourist-places$/ },
  { method: "GET", pattern: /^tourist-places\/[^/]+$/ },
  { method: "POST", pattern: /^chat-rooms(\/.+)?$/ },
  { method: "POST", pattern: /^ws\/ticket$/ },
];

const envSchema = z.object({
  TREVORA_API_BASE_URL: z
    .string()
    .url()
    .refine((value) => !new URL(value).hostname.toLowerCase().replace(/\.$/, "").endsWith(UNSET_API_HOST_SUFFIX), {
      message:
        "TREVORA_API_BASE_URL belum diatur: isi URL backend yang sebenarnya (lihat wrangler.jsonc vars atau .dev.vars).",
    }),
  TREVORA_BFF_SHARED_SECRET: z.string().min(MIN_SECRET_LENGTH),
});

export type ServerConfig = {
  apiBaseUrl: string;
  bffSecret: string;
  bffAllowlist: readonly AllowRule[];
};

export function parseServerConfig(
  env: Record<string, string | undefined>,
): ServerConfig {
  const parsed = envSchema.parse(env);
  return {
    apiBaseUrl: parsed.TREVORA_API_BASE_URL,
    bffSecret: parsed.TREVORA_BFF_SHARED_SECRET,
    bffAllowlist: BFF_ALLOWLIST,
  };
}

function readEnv(): Record<string, string | undefined> {
  const merged: Record<string, string | undefined> = { ...process.env };
  try {
    // Throws when there is no Cloudflare request context (plain next dev, vitest).
    const { env } = getCloudflareContext();
    for (const [key, value] of Object.entries(env as unknown as Record<string, unknown>)) {
      if (typeof value === "string") merged[key] = value;
    }
  } catch {
    // fall back to process.env only
  }
  return merged;
}

let cached: ServerConfig | undefined;

// Call at request time only; reads env lazily and memoizes.
export function getServerConfig(): ServerConfig {
  cached ??= parseServerConfig(readEnv());
  return cached;
}
