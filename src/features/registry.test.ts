import { existsSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { ALL_PERMISSIONS, type Permission } from "@/lib/permissions";

import { features, visibleFeatures } from "./registry";

const FINANCE: Permission[] = [
  "payments.read", "payments.write", "refunds.write", "payouts.write", "revenue.read", "bank_accounts.write",
];
const CONTENT: Permission[] = ["catalog.write", "visa.read", "visa.write", "schedules.read"];

function idsFor(perms: readonly Permission[]): string[] {
  const held = new Set<Permission>(perms);
  return visibleFeatures((p) => held.has(p)).map((f) => f.id);
}

describe("feature registry", () => {
  it("has the 17 areas with unique ids and hrefs matching their id", () => {
    expect(features).toHaveLength(17);
    expect(new Set(features.map((f) => f.id)).size).toBe(17);
    for (const f of features) expect(f.href).toBe(`/${f.id}`);
  });

  it("super_admin sees all 17", () => {
    expect(idsFor(ALL_PERMISSIONS)).toHaveLength(17);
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
    expect(idsFor([])).toEqual(["overview", "settings"]);
  });

  it("every area has a stub feature component and a route page", () => {
    for (const f of features) {
      expect(existsSync(join(process.cwd(), "src/features", f.id, "manifest.ts")), `${f.id} manifest`).toBe(true);
      expect(existsSync(join(process.cwd(), "src/features", f.id, `${f.id}-page.tsx`)), `${f.id} feature page`).toBe(true);
      expect(existsSync(join(process.cwd(), "src/app/(dashboard)", f.id, "page.tsx")), `${f.id} route`).toBe(true);
    }
  });
});
