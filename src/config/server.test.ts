import { afterEach, describe, expect, it, vi } from "vitest";

import { parseServerConfig } from "./server";

const API_URL = "http://x/api/v1";

describe("parseServerConfig", () => {
  it("throws when env is empty", () => {
    expect(() => parseServerConfig({})).toThrow();
  });

  it("throws when the secret is shorter than 32 chars", () => {
    expect(() =>
      parseServerConfig({
        TREVORA_API_BASE_URL: API_URL,
        TREVORA_BFF_SHARED_SECRET: "a".repeat(31),
      }),
    ).toThrow();
  });

  it("returns the config for a 32-char secret", () => {
    const config = parseServerConfig({
      TREVORA_API_BASE_URL: API_URL,
      TREVORA_BFF_SHARED_SECRET: "a".repeat(32),
    });
    expect(config.apiBaseUrl).toBe(API_URL);
    expect(config.bffSecret).toBe("a".repeat(32));
    expect(config.bffAllowlist.length).toBeGreaterThan(0);
  });

  it.each([
    "https://CHANGE-ME.invalid/api/v1",
    "https://api.invalid/api/v1",
    "https://Backend.INVALID./x",
  ])("rejects the unset placeholder host %s with a clear message", (url) => {
    const run = (): unknown =>
      parseServerConfig({ TREVORA_API_BASE_URL: url, TREVORA_BFF_SHARED_SECRET: "a".repeat(32) });
    expect(run).toThrow(/TREVORA_API_BASE_URL belum diatur/);
  });

  it("accepts hosts that merely contain 'invalid'", () => {
    expect(
      parseServerConfig({
        TREVORA_API_BASE_URL: "https://invalid-host.example.com/api/v1",
        TREVORA_BFF_SHARED_SECRET: "a".repeat(32),
      }).apiBaseUrl,
    ).toBe("https://invalid-host.example.com/api/v1");
  });

  it("does not read env when the module is imported", async () => {
    await expect(import("./server")).resolves.toBeDefined();
  });
});

describe("getServerConfig", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("falls back to process.env and memoizes the result", async () => {
    vi.stubEnv("TREVORA_API_BASE_URL", API_URL);
    vi.stubEnv("TREVORA_BFF_SHARED_SECRET", "a".repeat(32));
    const { getServerConfig } = await import("./server");

    const first = getServerConfig();
    expect(first.apiBaseUrl).toBe(API_URL);

    vi.stubEnv("TREVORA_API_BASE_URL", "http://other/api/v1");
    expect(getServerConfig()).toBe(first);
  });

  it("does not cache a failed parse", async () => {
    vi.stubEnv("TREVORA_API_BASE_URL", "");
    vi.stubEnv("TREVORA_BFF_SHARED_SECRET", "");
    const { getServerConfig } = await import("./server");
    expect(() => getServerConfig()).toThrow();

    vi.stubEnv("TREVORA_API_BASE_URL", API_URL);
    vi.stubEnv("TREVORA_BFF_SHARED_SECRET", "a".repeat(32));
    expect(getServerConfig().apiBaseUrl).toBe(API_URL);
  });
});
