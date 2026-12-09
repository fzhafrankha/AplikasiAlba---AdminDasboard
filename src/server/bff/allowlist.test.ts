import { beforeAll, describe, expect, it, vi } from "vitest";

import { isAllowed } from "./allowlist";

beforeAll(() => {
  vi.stubEnv("ALBA_API_BASE_URL", "http://backend.test/api/v1");
  vi.stubEnv("ALBA_BFF_SHARED_SECRET", "s".repeat(32));
});

describe("isAllowed", () => {
  it.each([
    ["GET", "admin/payments"],
    ["POST", "admin/payments/abc/approve"],
    ["PATCH", "admin/users/1"],
    ["PUT", "admin/settings/x"],
    ["DELETE", "admin/users/1"],
    ["GET", "me"],
    ["POST", "uploads/presign"],
    ["GET", "bookings/abc"],
    ["POST", "bookings/abc/cancel"],
    ["GET", "tour-schedules"],
    ["POST", "tour-schedules"],
    ["PATCH", "tour-schedules/1"],
    ["DELETE", "tour-schedules/1"],
    ["GET", "tour-schedules/1/registered-travellers"],
    ["GET", "trips/1"],
    ["GET", "tour-guides"],
    ["GET", "visa-requirements"],
    ["GET", "chat-rooms"],
    ["POST", "chat-rooms"],
    ["GET", "chat-rooms/1/messages"],
    ["POST", "ws/ticket"],
    ["get", "admin/payments"],
  ])("allows %s %s", (method, path) => {
    expect(isAllowed(method, path)).toBe(true);
  });

  it.each([
    ["GET", "me/export"],
    ["POST", "ai/chat"],
    ["POST", "me"],
    ["GET", "uploads/presign"],
    ["DELETE", "bookings/abc"],
    ["GET", "bookings/abc/cancel"],
    ["PUT", "tour-schedules/1"],
    ["POST", "trips/1"],
    ["POST", "tour-guides"],
    ["GET", "ws/ticket"],
    ["GET", "auth/login"],
    ["POST", "auth/login"],
    ["GET", "Admin/payments"],
    ["GET", "admin"],
    ["GET", ""],
    ["GET", "adminx/payments"],
  ])("rejects %s %s", (method, path) => {
    expect(isAllowed(method, path)).toBe(false);
  });

  it.each([
    "admin/../me/export",
    "admin/./payments",
    "admin/%2e%2e/me/export",
    "admin/%2E%2E/me/export",
    "admin/%252e%252e/me/export",
    "admin/%252fpayments",
    "//admin",
    "/admin/payments",
    "admin//payments",
    "admin/payments/",
    "admin\\payments",
    "admin%5cpayments",
    "admin/payments%00",
    "admin/pay\u0000ments",
    "admin/pay\nments",
    "admin/%zz",
  ])("rejects traversal trick %j", (path) => {
    expect(isAllowed("GET", path)).toBe(false);
  });
});
