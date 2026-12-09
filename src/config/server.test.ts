import { describe, expect, it } from "vitest";

import { parseServerConfig } from "./server";

const API_URL = "http://x/api/v1";

describe("parseServerConfig", () => {
  it("throws when env is empty", () => {
    expect(() => parseServerConfig({})).toThrow();
  });

  it("throws when the secret is shorter than 32 chars", () => {
    expect(() =>
      parseServerConfig({
        ALBA_API_BASE_URL: API_URL,
        ALBA_BFF_SHARED_SECRET: "a".repeat(31),
      }),
    ).toThrow();
  });

  it("returns the config for a 32-char secret", () => {
    const config = parseServerConfig({
      ALBA_API_BASE_URL: API_URL,
      ALBA_BFF_SHARED_SECRET: "a".repeat(32),
    });
    expect(config.apiBaseUrl).toBe(API_URL);
    expect(config.bffSecret).toBe("a".repeat(32));
    expect(config.bffAllowlist).toEqual([]);
  });

  it("does not read env when the module is imported", async () => {
    await expect(import("./server")).resolves.toBeDefined();
  });
});
