import { existsSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { ALL_PERMISSIONS, type Permission } from "@/lib/permissions";

import { features, resolveArea, visibleFeatures } from "./registry";

const FINANCE: Permission[] = [
  "payments.read", "payments.write", "refunds.write", "payouts.write", "revenue.read", "bank_accounts.write",
];
const CONTENT: Permission[] = ["catalog.write", "visa.read", "visa.write", "schedules.read"];

function idsFor(perms: readonly Permission[]): string[] {
  const held = new Set<Permission>(perms);
  return visibleFeatures((p) => held.has(p)).map((f) => f.id);
}

describe("feature registry", () => {
  it("has the 18 areas with unique ids and hrefs matching their id", () => {
    expect(features).toHaveLength(18);
    expect(new Set(features.map((f) => f.id)).size).toBe(18);
    for (const f of features) expect(f.href).toBe(`/${f.id}`);
  });

  it("super_admin sees all 18", () => {
    expect(idsFor(ALL_PERMISSIONS)).toHaveLength(18);
  });

  it("finance sees the money areas and not catalog, visa or broadcasts", () => {
    const ids = idsFor(FINANCE);
    for (const id of ["payments", "refunds", "payouts", "revenue", "bank-accounts"]) expect(ids).toContain(id);
    for (const id of ["catalog", "visa", "broadcasts"]) expect(ids).not.toContain(id);
  });

  it("content sees catalog and visa but no money area; overview and settings are for everyone", () => {
    const ids = idsFor(CONTENT);
    expect(ids).toEqual(expect.arrayContaining(["catalog", "visa", "schedules", "overview", "settings"]));
    for (const id of ["payments", "refunds", "payouts", "revenue", "bank-accounts", "audit"]) {
      expect(ids).not.toContain(id);
    }
  });

  it("an admin without any permission still sees overview and settings only", () => {
    expect(idsFor([])).toEqual(["overview", "settings", "account"]);
  });

  it("every area has a stub feature component and a route page", () => {
    for (const f of features) {
      expect(existsSync(join(process.cwd(), "src/features", f.id, "manifest.ts")), `${f.id} manifest`).toBe(true);
      expect(existsSync(join(process.cwd(), "src/features", f.id, `${f.id}-page.tsx`)), `${f.id} feature page`).toBe(true);
      expect(existsSync(join(process.cwd(), "src/app/(dashboard)", f.id, "page.tsx")), `${f.id} route`).toBe(true);
    }
  });
});

// The permission map is a contract: parallel area agents must not drift it silently.
const EXPECTED_ANY_OF: Record<string, readonly Permission[] | "all"> = {
  overview: "all",
  payments: ["payments.read"],
  "bank-accounts": ["bank_accounts.write"],
  refunds: ["refunds.write"],
  payouts: ["payouts.write"],
  revenue: ["revenue.read"],
  users: ["users.read"],
  guides: ["guides.read"],
  schedules: ["schedules.read"],
  bookings: ["bookings.read"],
  documents: ["documents.read"],
  support: ["support.chat"],
  broadcasts: ["broadcasts.write"],
  catalog: ["catalog.write"],
  visa: ["visa.read"],
  settings: "all",
  account: "all",
  audit: ["audit.read"],
};

describe("permission map", () => {
  it.each(Object.entries(EXPECTED_ANY_OF))("%s requires exactly %j", (id, anyOf) => {
    expect(features.find((f) => f.id === id)?.anyOf).toEqual(anyOf);
  });

  it("covers exactly the 18 areas", () => {
    expect(Object.keys(EXPECTED_ANY_OF).sort()).toEqual(features.map((f) => f.id).sort());
  });
});

describe("resolveArea", () => {
  const areaOf = (path: string): string => {
    const m = resolveArea(path);
    return m.kind === "area" ? `area:${m.feature.id}` : m.kind;
  };

  it.each([
    ["/payments", "area:payments"],
    ["/payments/", "area:payments"],
    ["/payments/abc", "area:payments"],
    ["//payments", "area:payments"],
    ["///payments//abc", "area:payments"],
    ["/Payments", "area:payments"],
    ["/PAYMENTS/abc", "area:payments"],
    ["/%70ayments", "area:payments"],
    ["/bank-accounts/new", "area:bank-accounts"],
  ])("%s -> %s", (path, expected) => {
    expect(areaOf(path)).toBe(expected);
  });

  it.each([
    ["/", "root"],
    ["", "root"],
    ["//", "root"],
  ])("%j -> %s", (path, expected) => {
    expect(areaOf(path)).toBe(expected);
  });

  it.each(["/tidak-ada", "/payments%2Fx", "/paymentsx", "/%2e%2e", "/overview.json"])("%s is unknown (fail closed, not an area)", (path) => {
    expect(areaOf(path)).toBe("unknown");
  });

  it.each(["/%", "/%E0%A4%A", "/payments%zz"])("%s is malformed (decode failure is denied)", (path) => {
    expect(areaOf(path)).toBe("malformed");
  });
});
