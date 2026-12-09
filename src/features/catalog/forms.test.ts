import { describe, expect, it } from "vitest";

import {
  buildCountryBody,
  buildDestinationBody,
  buildPlaceBody,
  countryFormFrom,
  destinationFormFrom,
  placeFormFrom,
} from "./forms";
import type { CountryDetail, DestinationDetail, PlaceDetail } from "./schemas";

const COUNTRY: CountryDetail = {
  id: "c1", name: "Japan", iso_code: "JPN", iso2: "JP", flag_url: null, flag_emoji: "JP", official_name: null, calling_code: "+81",
  languages: ["Japanese"], currency: "JPY", timezone: "Asia/Tokyo", climate_info: null, culture_notes: null, transportation_info: null,
  local_regulations: null, safety_info: null, emergency_numbers: { police: "110" },
};
const DEST: DestinationDetail = {
  id: "d1", country_id: "c1", name: "Tokyo", photo_url: null, tags: ["city"], latitude: "35.6764", longitude: "139.6500", popularity_score: 90,
  description: null, transportation_info: null, timezone: "Asia/Tokyo",
};
const PLACE: PlaceDetail = {
  id: "p1", destination_id: "d1", name: "Senso-ji", category: "temple", photo: null, rating: "4.5", latitude: "35.7148", longitude: "139.7967",
  crowd_source: "unavailable", description: null, photos: ["https://cdn.test/a.jpg"], address: null, website: null, contact_phone: null,
  estimated_cost: "500", cost_currency: "JPY", google_place_id: null, crowd: { source: "unavailable", label: "Data Tidak Tersedia" },
};

describe("buildCountryBody", () => {
  const blank = countryFormFrom();
  it("create requires name, iso_code and iso2 and sends only filled fields", () => {
    expect(buildCountryBody(blank).ok).toBe(false);
    const r = buildCountryBody({ ...blank, name: " Peru ", iso_code: "per", iso2: "pe", currency: "pen", timezone: " America/Lima " });
    expect(r).toEqual({ ok: true, body: { name: "Peru", iso_code: "PER", iso2: "PE", currency: "PEN", timezone: "America/Lima" } });
  });
  it.each([
    ["iso_code", "PE"], ["iso_code", "P3R"], ["iso2", "PER"], ["currency", "ID"], ["flag_url", "not a url"], ["flag_url", "javascript:alert(1)"],
    ["emergency_numbers", "police 110"], ["emergency_numbers", ": 110"],
  ])("rejects %s = %j", (field, value) => {
    const r = buildCountryBody({ ...blank, name: "Peru", iso_code: "PER", iso2: "PE", currency: "PEN", timezone: "America/Lima", [field]: value });
    expect(r.ok).toBe(false);
  });
  it.each([["currency", ""], ["timezone", ""], ["timezone", "   "]])("currency and timezone are required: %s = %j is refused on create and on edit", (field, value) => {
    expect(buildCountryBody({ ...blank, name: "Peru", iso_code: "PER", iso2: "PE", currency: "PEN", timezone: "America/Lima", [field]: value }).ok).toBe(false);
    expect(buildCountryBody({ ...countryFormFrom(COUNTRY), [field]: value }, COUNTRY).ok).toBe(false);
  });
  it("never sends an empty name or iso code on edit (the backend would store them)", () => {
    const form = countryFormFrom(COUNTRY);
    expect(buildCountryBody({ ...form, name: "  " }, COUNTRY).ok).toBe(false);
    expect(buildCountryBody({ ...form, iso_code: "" }, COUNTRY).ok).toBe(false);
  });
  it("edit sends only changed fields and refuses a no-op", () => {
    const form = countryFormFrom(COUNTRY);
    expect(buildCountryBody(form, COUNTRY)).toEqual({ ok: false, message: "Tidak ada perubahan untuk disimpan." });
    const r = buildCountryBody({ ...form, climate_info: "Four seasons", languages: "Japanese, Ainu", emergency_numbers: "police: 110\nfire: 119" }, COUNTRY);
    expect(r).toEqual({
      ok: true,
      body: { climate_info: "Four seasons", languages: ["Japanese", "Ainu"], emergency_numbers: { police: "110", fire: "119" } },
    });
  });
  it("clearing a field on edit sends an empty value", () => {
    const form = countryFormFrom(COUNTRY);
    const r = buildCountryBody({ ...form, climate_info: "", languages: "" }, { ...COUNTRY, climate_info: "Old" });
    expect(r).toEqual({ ok: true, body: { climate_info: "", languages: [] } });
  });
});

describe("buildDestinationBody", () => {
  const blank = destinationFormFrom();
  it("create requires country and name", () => {
    expect(buildDestinationBody(blank, undefined, false).ok).toBe(false);
    expect(buildDestinationBody({ ...blank, country_id: "c1", name: "Kyoto" }, undefined, false)).toEqual({
      ok: true,
      body: { country_id: "c1", name: "Kyoto" },
    });
  });
  it.each([["latitude", "91"], ["longitude", "-181"], ["latitude", "abc"], ["popularity_score", "-1"], ["popularity_score", "1.5"], ["tags", Array.from({ length: 21 }, (_, i) => `t${i}`).join(",")]])(
    "rejects %s = %j",
    (field, value) => {
      expect(buildDestinationBody({ ...blank, country_id: "c1", name: "Kyoto", [field]: value }, undefined, false).ok).toBe(false);
    },
  );
  it("converts numbers, lowercases tags and sends only changes on edit", () => {
    const form = destinationFormFrom(DEST);
    expect(buildDestinationBody(form, DEST, false).ok).toBe(false);
    expect(buildDestinationBody({ ...form, latitude: "35.68", tags: "City, Food", popularity_score: "95" }, DEST, false)).toEqual({
      ok: true,
      body: { latitude: 35.68, tags: ["city", "food"], popularity_score: 95 },
    });
  });
  it("a new photo alone counts as a change", () => {
    expect(buildDestinationBody(destinationFormFrom(DEST), DEST, true)).toEqual({ ok: true, body: {} });
  });
});

describe("buildPlaceBody", () => {
  const blank = placeFormFrom("d1");
  it("create requires a name and the destination", () => {
    expect(buildPlaceBody(blank, undefined, { existing: [], hasNewPhoto: false }).ok).toBe(false);
    const r = buildPlaceBody({ ...blank, name: "Ueno Park" }, undefined, { existing: [], hasNewPhoto: false });
    expect(r).toEqual({ ok: true, body: { destination_id: "d1", name: "Ueno Park" }, photosChanged: false });
  });
  it.each([["rating", "5.1"], ["rating", "-1"], ["estimated_cost", "-5"], ["cost_currency", "jp"], ["website", "ftp://x"], ["latitude", "100"]])(
    "rejects %s = %j",
    (field, value) => {
      expect(buildPlaceBody({ ...blank, name: "Ueno", [field]: value }, undefined, { existing: [], hasNewPhoto: false }).ok).toBe(false);
    },
  );
  it("rejects more than 20 photos in total", () => {
    const existing = Array.from({ length: 20 }, (_, i) => `https://cdn.test/${i}.jpg`);
    expect(buildPlaceBody({ ...blank, name: "Ueno" }, undefined, { existing, hasNewPhoto: true }).ok).toBe(false);
    expect(buildPlaceBody({ ...blank, name: "Ueno" }, undefined, { existing, hasNewPhoto: false }).ok).toBe(true);
  });
  it("edit: changed fields only; removing or adding a photo flags the photo list", () => {
    const form = placeFormFrom("d1", PLACE);
    expect(buildPlaceBody(form, PLACE, { existing: PLACE.photos, hasNewPhoto: false }).ok).toBe(false);
    expect(buildPlaceBody({ ...form, rating: "4.8", estimated_cost: "600" }, PLACE, { existing: PLACE.photos, hasNewPhoto: false })).toEqual({
      ok: true,
      body: { rating: 4.8, estimated_cost: 600 },
      photosChanged: false,
    });
    expect(buildPlaceBody(form, PLACE, { existing: [], hasNewPhoto: false })).toEqual({ ok: true, body: {}, photosChanged: true });
    expect(buildPlaceBody(form, PLACE, { existing: PLACE.photos, hasNewPhoto: true })).toEqual({ ok: true, body: {}, photosChanged: true });
  });
});
