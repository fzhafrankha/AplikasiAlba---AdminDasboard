import { beforeAll, describe, expect, it, vi } from "vitest";

import { isAllowed } from "./allowlist";

beforeAll(() => {
  vi.stubEnv("TREVORA_API_BASE_URL", "http://backend.test/api/v1");
  vi.stubEnv("TREVORA_BFF_SHARED_SECRET", "s".repeat(32));
});

describe("isAllowed", () => {
  it.each([
    ["GET", "admin/payments"],
    ["POST", "admin/payments/abc/approve"],
    ["PATCH", "admin/users/1"],
    ["PUT", "admin/settings/x"],
    ["DELETE", "admin/users/1"],
    ["GET", "me"],
    ["PATCH", "me"],
    ["GET", "me/mfa-email"],
    ["POST", "me/mfa-email"],
    ["POST", "me/mfa-email/verify"],
    ["POST", "uploads/presign"],
    ["GET", "bookings/abc"],
    ["POST", "bookings/abc/cancel"],
    ["GET", "tour-schedules"],
    ["PATCH", "tour-schedules/1"],
    ["DELETE", "tour-schedules/1"],
    ["GET", "tour-schedules/1/registered-travellers"],
    ["POST", "chat-rooms"],
    ["POST", "chat-rooms/1/messages"],
    ["POST", "tour-schedules/1/publish"],
    ["POST", "ws/ticket"],
    ["get", "admin/payments"],
  ])("allows %s %s", (method, path) => {
    expect(isAllowed(method, path)).toBe(true);
  });

  // Catalog READ endpoints the admin catalog/visa pages need (Task 19). Reads only.
  it.each([
    ["GET", "countries"],
    ["GET", "countries/abc"],
    // normalizePath decodes once, so this IS the path "countries/x" (the backend receives the same path)
    ["GET", "countries%2Fx"],
    ["GET", "destinations"],
    ["GET", "destinations/abc"],
    ["GET", "destinations/abc/tourist-places"],
    ["GET", "tourist-places/abc"],
  ])("allows catalog read %s %s", (method, path) => {
    expect(isAllowed(method, path)).toBe(true);
  });

  it.each([
    ["GET", "countries/x/y"],
    ["GET", "countries/x/destinations"],
    // decoded once, then matched: "countries%2Fx%2Fy" is "countries/x/y"; double encoding is refused outright
    ["GET", "countries%2Fx%2Fy"],
    ["GET", "countries%252Fx"],
    ["GET", "countries/"],
    ["GET", "destinations/x/y"],
    ["GET", "destinations/x/tourist-places/y"],
    ["GET", "tourist-places"],
    ["GET", "tourist-places/x/crowd-patterns"],
    ["GET", "countriesx"],
    ["GET", "Countries"],
    ["GET", "countries/%2e%2e/me"],
    ["POST", "countries"],
    ["PATCH", "countries/abc"],
    ["DELETE", "countries/abc"],
    ["POST", "destinations"],
    ["PATCH", "destinations/abc"],
    ["DELETE", "destinations/abc"],
    ["POST", "destinations/abc/tourist-places"],
    ["POST", "tourist-places"],
    ["PATCH", "tourist-places/abc"],
    ["DELETE", "tourist-places/abc"],
    ["PUT", "tourist-places/abc/crowd-patterns"],
    ["PUT", "countries/abc"],
  ])("rejects catalog non-read or near-miss %s %s", (method, path) => {
    expect(isAllowed(method, path)).toBe(false);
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
    // unused by any client code (Ruling 24): removed from the allowlist
    ["POST", "tour-schedules"],
    ["GET", "trips/1"],
    ["GET", "tour-guides"],
    ["GET", "visa-requirements"],
    ["GET", "chat-rooms"],
    ["GET", "chat-rooms/1/messages"],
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
