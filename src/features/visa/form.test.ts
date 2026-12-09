import { describe, expect, it } from "vitest";

import { buildVisaBody, type VisaForm, visaFormFrom } from "./form";
import type { Visa } from "./schemas";

const NOW = new Date("2026-12-09T10:00:00Z");
const DEST = "11111111-1111-4111-8111-111111111111";
const NAT = "22222222-2222-4222-8222-222222222222";
const CURRENT: Visa = {
  id: "v1", destination_country_id: DEST, nationality_country_id: NAT, travel_purpose: "tourism", visa_required: true, status: "visa_required",
  visa_type: "e-Visa", max_stay_days: 30, required_documents: ["passport", "photo"], application_process: null, fees: "USD 50",
  min_passport_validity_months: 6, official_source_url: "https://immigration.example.gov/visa", last_verified_at: "2026-06-01", disclaimer: "x",
};
const filled = (): VisaForm & Record<string, unknown> => ({
  ...visaFormFrom(undefined, NOW),
  destination_country_id: DEST,
  nationality_country_id: NAT,
  visa_required: "true" as const,
  official_source_url: "https://immigration.example.gov/visa",
});

describe("create", () => {
  it("defaults: tourism, last_verified_at = UTC today", () => {
    const f = visaFormFrom(undefined, NOW);
    expect(f.travel_purpose).toBe("tourism");
    expect(f.last_verified_at).toBe("2026-12-09");
  });

  it("builds the minimal body and always sends the verification date", () => {
    expect(buildVisaBody(filled(), undefined, NOW)).toEqual({
      ok: true,
      body: {
        destination_country_id: DEST, nationality_country_id: NAT, visa_required: true, travel_purpose: "tourism",
        official_source_url: "https://immigration.example.gov/visa", last_verified_at: "2026-12-09",
      },
    });
  });

  it("requires both countries and an explicit visa status", () => {
    expect(buildVisaBody({ ...filled(), destination_country_id: "" }, undefined, NOW).ok).toBe(false);
    expect(buildVisaBody({ ...filled(), nationality_country_id: "" }, undefined, NOW).ok).toBe(false);
    expect(buildVisaBody({ ...filled(), visa_required: "" }, undefined, NOW).ok).toBe(false);
  });

  it.each(["http://immigration.example.gov", "HTTPS://immigration.example.gov", "https:/x", "ftp://x.gov", "https://", "https://exa mple.com", "", "   ", `https://x.gov/${"a".repeat(520)}`])(
    "rejects official_source_url %j (no request)",
    (url) => {
      const r = buildVisaBody({ ...filled(), official_source_url: url }, undefined, NOW);
      expect(r.ok).toBe(false);
    },
  );

  it("rejects last_verified_at tomorrow (UTC), accepts today and the past, rejects garbage", () => {
    expect(buildVisaBody({ ...filled(), last_verified_at: "2026-12-10" }, undefined, NOW).ok).toBe(false);
    expect(buildVisaBody({ ...filled(), last_verified_at: "2026-12-09" }, undefined, NOW).ok).toBe(true);
    expect(buildVisaBody({ ...filled(), last_verified_at: "2020-01-01" }, undefined, NOW).ok).toBe(true);
    expect(buildVisaBody({ ...filled(), last_verified_at: "09/12/2026" }, undefined, NOW).ok).toBe(false);
    expect(buildVisaBody({ ...filled(), last_verified_at: "" }, undefined, NOW).ok).toBe(false);
  });

  it("uses the UTC date for 'tomorrow': 06:00 WIB on Dec 10 is still Dec 9 in UTC", () => {
    const wibMorning = new Date("2026-12-09T23:00:00Z");
    expect(buildVisaBody({ ...filled(), last_verified_at: "2026-12-10" }, undefined, wibMorning).ok).toBe(false);
  });

  it.each([["max_stay_days", "3651"], ["max_stay_days", "-1"], ["max_stay_days", "1.5"], ["min_passport_validity_months", "25"], ["visa_type", "x".repeat(51)], ["fees", "x".repeat(101)]])(
    "rejects %s = %j",
    (field, value) => {
      expect(buildVisaBody({ ...filled(), [field]: value }, undefined, NOW).ok).toBe(false);
    },
  );

  it("converts numbers and sends documents", () => {
    const r = buildVisaBody({ ...filled(), max_stay_days: "30", min_passport_validity_months: "0", required_documents: ["photo", "passport"], fees: "USD 50" }, undefined, NOW);
    expect(r.ok && r.body).toMatchObject({ max_stay_days: 30, min_passport_validity_months: 0, required_documents: ["passport", "photo"], fees: "USD 50" });
  });
});

describe("edit", () => {
  it("prefills the CURRENT verification date, not today (an edit must not silently re-verify)", () => {
    expect(visaFormFrom(CURRENT, NOW).last_verified_at).toBe("2026-06-01");
  });

  it("always sends last_verified_at (the backend resets it to today when it is missing) plus only changed fields", () => {
    const r = buildVisaBody({ ...visaFormFrom(CURRENT, NOW), fees: "USD 60" }, CURRENT, NOW);
    expect(r).toEqual({ ok: true, body: { fees: "USD 60", last_verified_at: "2026-06-01" } });
  });

  it("a no-op edit is refused", () => {
    expect(buildVisaBody(visaFormFrom(CURRENT, NOW), CURRENT, NOW)).toEqual({ ok: false, message: "Tidak ada perubahan untuk disimpan." });
  });

  it("re-verifying only (new date) is a valid change", () => {
    const r = buildVisaBody({ ...visaFormFrom(CURRENT, NOW), last_verified_at: "2026-12-09" }, CURRENT, NOW);
    expect(r).toEqual({ ok: true, body: { last_verified_at: "2026-12-09" } });
  });

  it("never sends the country pair on edit", () => {
    const r = buildVisaBody({ ...visaFormFrom(CURRENT, NOW), destination_country_id: "x", fees: "USD 1" }, CURRENT, NOW);
    expect(r.ok && Object.keys(r.body)).not.toContain("destination_country_id");
  });

  it("changed documents are sent as the whole list; reordering is not a change", () => {
    expect(buildVisaBody({ ...visaFormFrom(CURRENT, NOW), required_documents: ["photo", "passport"] }, CURRENT, NOW).ok).toBe(false);
    const r = buildVisaBody({ ...visaFormFrom(CURRENT, NOW), required_documents: ["passport"] }, CURRENT, NOW);
    expect(r).toEqual({ ok: true, body: { required_documents: ["passport"], last_verified_at: "2026-06-01" } });
  });

  it("changing the URL to http:// is refused", () => {
    expect(buildVisaBody({ ...visaFormFrom(CURRENT, NOW), official_source_url: "http://x.gov" }, CURRENT, NOW).ok).toBe(false);
  });
});
