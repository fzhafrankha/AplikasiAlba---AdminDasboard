import { describe, expect, it } from "vitest";

import { activitySchema, buildCreateSchema, meViewSchema, userViewSchema } from "./schemas";
import { ACTIVITY_TRAVELLER, MEVIEW_ADMIN, MEVIEW_TRAVELLER, TRAVELLER } from "./test-fixtures";

describe("response schemas", () => {
  it("accepts a traveller (admin_roles / permissions omitted by omitempty)", () => {
    const parsed = userViewSchema.parse(TRAVELLER);
    expect(parsed.admin_roles).toEqual([]);
    expect(parsed.permissions).toEqual([]);
  });

  it("accepts the /me shape for traveller and admin", () => {
    expect(meViewSchema.parse(MEVIEW_TRAVELLER).id).toBe(TRAVELLER.id);
    expect(meViewSchema.parse(MEVIEW_ADMIN).admin_roles).toEqual(["support"]);
  });

  it("keeps booking money as strings", () => {
    const parsed = activitySchema.parse(ACTIVITY_TRAVELLER);
    expect(parsed.recent_bookings[0]?.total_price).toBe("1500000.00");
    expect(typeof parsed.recent_bookings[0]?.total_price).toBe("string");
  });

  it("defaults null lists and last_login_at", () => {
    const parsed = activitySchema.parse({ ...ACTIVITY_TRAVELLER, last_login_at: null, recent_bookings: null, recent_activity: null });
    expect(parsed.recent_bookings).toEqual([]);
    expect(parsed.recent_activity).toEqual([]);
    expect(parsed.last_login_at).toBeNull();
  });

  it("rejects a user without id", () => {
    expect(userViewSchema.safeParse({ ...TRAVELLER, id: undefined }).success).toBe(false);
  });
});

describe("create form validation", () => {
  const base = { name: "Budi", email: "budi@trevora.test", password: "abcdefghij", role: "traveller", admin_roles: [] };

  it("accepts a valid traveller", () => {
    expect(buildCreateSchema("user").safeParse(base).success).toBe(true);
  });

  it("rejects a password shorter than 10", () => {
    const r = buildCreateSchema("user").safeParse({ ...base, password: "abcdefghi" });
    expect(r.success).toBe(false);
  });

  it("rejects a password longer than the backend max (72)", () => {
    expect(buildCreateSchema("user").safeParse({ ...base, password: "a".repeat(73) }).success).toBe(false);
  });

  it("rejects an admin without admin roles", () => {
    expect(buildCreateSchema("admin").safeParse({ ...base, role: "admin", admin_roles: [] }).success).toBe(false);
    expect(buildCreateSchema("admin").safeParse({ ...base, role: "admin", admin_roles: ["support"] }).success).toBe(true);
  });

  it("rejects a bad email and an empty name", () => {
    expect(buildCreateSchema("user").safeParse({ ...base, email: "nope" }).success).toBe(false);
    expect(buildCreateSchema("user").safeParse({ ...base, name: "  " }).success).toBe(false);
  });

  it("user form cannot create an admin role", () => {
    expect(buildCreateSchema("user").safeParse({ ...base, role: "admin" }).success).toBe(false);
  });
});
