import { describe, expect, it } from "vitest";

import { ALL_PERMISSIONS, type Permission } from "@/lib/permissions";
import { canOpen, features, resolveArea } from "@/features/registry";

// Role -> permissions, copied from internal/platform/authn/permissions.go (RolePermissions).
const ROLE_PERMISSIONS: Record<string, readonly Permission[]> = {
  super_admin: ALL_PERMISSIONS,
  finance: ["payments.read", "payments.write", "refunds.write", "payouts.write", "revenue.read", "bank_accounts.write", "guides.read", "guides.commission", "bookings.read", "users.read", "schedules.read"],
  ops: ["users.read", "users.write", "guides.read", "guides.verify", "schedules.read", "schedules.write", "bookings.read", "bookings.cancel", "documents.read", "documents.review", "broadcasts.write", "trips.read"],
};

function opens(role: string, path: string): boolean {
  const held = new Set<Permission>(ROLE_PERMISSIONS[role]);
  const match = resolveArea(path);
  if (match.kind !== "area") return false;
  return canOpen(match.feature, (p) => held.has(p));
}

describe("area gate for audit, broadcasts and settings", () => {
  it("audit is super_admin only; finance and ops are gated out of /audit and its sub-paths", () => {
    expect(opens("super_admin", "/audit")).toBe(true);
    for (const role of ["finance", "ops"]) {
      expect(opens(role, "/audit")).toBe(false);
      expect(opens(role, "/audit/abc")).toBe(false);
    }
  });

  it("ops can open /broadcasts, finance cannot", () => {
    expect(opens("ops", "/broadcasts")).toBe(true);
    expect(opens("finance", "/broadcasts")).toBe(false);
  });

  it("every admin can open /settings (read); the manifests carry the expected permissions", () => {
    for (const role of Object.keys(ROLE_PERMISSIONS)) expect(opens(role, "/settings")).toBe(true);
    expect(features.find((f) => f.id === "audit")?.anyOf).toEqual(["audit.read"]);
    expect(features.find((f) => f.id === "broadcasts")?.anyOf).toEqual(["broadcasts.write"]);
  });
});
