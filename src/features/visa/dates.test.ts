import { describe, expect, it } from "vitest";

import { daysSince, isValidDate, todayUtc } from "./dates";

describe("UTC dates", () => {
  it("todayUtc is the UTC date even when the local date is already tomorrow (WIB 06:00)", () => {
    // 2026-12-09 23:00 UTC is 2026-12-10 06:00 in WIB
    expect(todayUtc(new Date("2026-12-09T23:00:00Z"))).toBe("2026-12-09");
    expect(todayUtc(new Date("2026-12-10T00:00:00Z"))).toBe("2026-12-10");
  });
  it.each([["2026-02-30", false], ["2026-13-01", false], ["2026-1-1", false], ["", false], ["2026-12-09", true], ["2028-02-29", true]])(
    "isValidDate %j",
    (text, expected) => expect(isValidDate(text)).toBe(expected),
  );
  it("daysSince counts whole UTC days and is never negative", () => {
    const now = new Date("2026-12-09T23:59:59Z");
    expect(daysSince("2026-12-09", now)).toBe(0);
    expect(daysSince("2026-12-08", now)).toBe(1);
    expect(daysSince("2026-06-12", now)).toBe(180);
    expect(daysSince("2026-12-31", now)).toBe(0);
    expect(daysSince("garbage", now)).toBe(0);
  });
});
