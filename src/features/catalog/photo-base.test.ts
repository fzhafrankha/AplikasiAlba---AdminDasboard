// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let mockBase = "https://cdn.example.com/alba";
vi.mock("./constants", async (importActual) => {
  const actual = await importActual<typeof import("./constants")>();
  return {
    ...actual,
    get STORAGE_PUBLIC_BASE_URL(): string {
      return mockBase;
    },
  };
});

import { photoBaseProblem, uploadCatalogPhoto } from "./photo-upload";
import { PHOTO_KEY, PRESIGN } from "./test-fixtures";

const ADMIN_PAGE = { hostname: "admin.alba.example", protocol: "https:" };
const LOCAL_PAGE = { hostname: "localhost", protocol: "http:" };
const fetchMock = vi.fn<typeof fetch>();
const png = (): File => new File([new Uint8Array(4)], "x.png", { type: "image/png" });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("photoBaseProblem (fail closed)", () => {
  it.each([
    ["", "empty"],
    ["/alba", "relative"],
    ["cdn.example.com/alba", "no scheme"],
    ["ftp://cdn.example.com", "wrong scheme"],
    ["http://localhost:9000/alba", "localhost on a deployed page"],
    ["http://127.0.0.1:9000/alba", "loopback on a deployed page"],
    ["http://cdn.example.com/alba", "http base on an https page"],
  ])("refuses %j (%s) on the deployed admin page", (base) => {
    expect(photoBaseProblem(base, ADMIN_PAGE)).toContain("NEXT_PUBLIC_ALBA_STORAGE_PUBLIC_URL");
  });
  it("accepts an https public base, and a localhost base only while the page itself is on localhost", () => {
    expect(photoBaseProblem("https://cdn.example.com/alba", ADMIN_PAGE)).toBeNull();
    expect(photoBaseProblem("http://localhost:9000/alba", LOCAL_PAGE)).toBeNull();
  });
});

describe("uploadCatalogPhoto with a bad base", () => {
  it.each(["", "/alba", "http://localhost:9000/alba"])("base %j on a deployed page: refused BEFORE presign, no request at all", async (base) => {
    mockBase = base;
    vi.stubGlobal("location", { hostname: ADMIN_PAGE.hostname, protocol: ADMIN_PAGE.protocol });
    await expect(uploadCatalogPhoto(png())).rejects.toThrow(/NEXT_PUBLIC_ALBA_STORAGE_PUBLIC_URL/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a valid https base on a deployed page uploads and returns base + key", async () => {
    mockBase = "https://cdn.example.com/alba";
    vi.stubGlobal("location", { hostname: ADMIN_PAGE.hostname, protocol: ADMIN_PAGE.protocol });
    fetchMock
      .mockResolvedValueOnce(Response.json({ success: true, data: PRESIGN }, { status: 201 }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    await expect(uploadCatalogPhoto(png())).resolves.toBe(`https://cdn.example.com/alba/${PHOTO_KEY}`);
  });
});
