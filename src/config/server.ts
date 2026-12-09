import { getCloudflareContext } from "@opennextjs/cloudflare";
import { z } from "zod";

export type AllowRule = { method: string; pattern: RegExp };

const MIN_SECRET_LENGTH = 32;

// Filled in by Task 2 (BFF proxy allowlist).
const BFF_ALLOWLIST: readonly AllowRule[] = [];

const envSchema = z.object({
  ALBA_API_BASE_URL: z.string().url(),
  ALBA_BFF_SHARED_SECRET: z.string().min(MIN_SECRET_LENGTH),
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
    apiBaseUrl: parsed.ALBA_API_BASE_URL,
    bffSecret: parsed.ALBA_BFF_SHARED_SECRET,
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
