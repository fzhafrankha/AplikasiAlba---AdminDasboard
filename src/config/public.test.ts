import { afterEach, describe, expect, it, vi } from "vitest";

const DEFAULT_WS_URL = "ws://localhost:8080/api/v1/ws";

describe("publicConfig.wsBaseUrl", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("defaults to the local dev backend", async () => {
    vi.stubEnv("NEXT_PUBLIC_TREVORA_WS_URL", undefined);
    const { publicConfig } = await import("./public");
    expect(publicConfig.wsBaseUrl).toBe(DEFAULT_WS_URL);
  });

  it("reads NEXT_PUBLIC_TREVORA_WS_URL", async () => {
    vi.stubEnv("NEXT_PUBLIC_TREVORA_WS_URL", "wss://api.example.test/api/v1/ws");
    const { publicConfig } = await import("./public");
    expect(publicConfig.wsBaseUrl).toBe("wss://api.example.test/api/v1/ws");
  });
});
