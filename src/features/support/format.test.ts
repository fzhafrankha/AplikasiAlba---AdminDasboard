import { afterEach, describe, expect, it } from "vitest";

import { DISPLAY_LOCALE } from "./constants";
import { formatDateTime } from "./format";

const ISO = "2026-12-09T08:21:00Z";
const local = (iso: string): string =>
  new Intl.DateTimeFormat(DISPLAY_LOCALE, { dateStyle: "medium", timeStyle: "short" }).format(Date.parse(iso));
const originalTz = process.env.TZ;

afterEach(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});

describe("formatDateTime", () => {
  it("uses the browser's local time zone (not a forced one)", () => {
    expect(formatDateTime(ISO)).toBe(local(ISO));
    process.env.TZ = "Asia/Jakarta";
    const jakarta = formatDateTime(ISO);
    process.env.TZ = "America/New_York";
    const newYork = formatDateTime(ISO);
    expect(newYork).not.toBe(jakarta); // same moment, different local clock
    expect(jakarta).toContain("15.21");
    expect(newYork).toContain("03.21");
  });

  it("shows a dash for null and unparsable values", () => {
    expect(formatDateTime(null)).toBe("-");
    expect(formatDateTime("nope")).toBe("-");
  });
});
