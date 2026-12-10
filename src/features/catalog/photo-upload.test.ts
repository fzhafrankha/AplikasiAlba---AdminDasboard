// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PHOTO_MAX_BYTES, STORAGE_PUBLIC_BASE_URL } from "./constants";
import { catalogPhotoUrl, PhotoUploadError, uploadCatalogPhoto, validatePhotoFile } from "./photo-upload";

const KEY = "public/catalog/admin-1/6f1d1c52-0000-4000-8000-000000000001.png";
const UPLOAD_URL = `http://localhost:9000/trevora/${KEY}?X-Amz-Signature=sig`;
const fetchMock = vi.fn<typeof fetch>();

function presignOk(overrides: Record<string, unknown> = {}): Response {
  return Response.json(
    {
      success: true,
      data: {
        file_key: KEY,
        upload_url: UPLOAD_URL,
        method: "PUT",
        headers: { "Content-Type": "image/png", "Content-Length": "4" },
        expires_at: "2026-12-09T13:00:00Z",
        ...overrides,
      },
    },
    { status: 201 },
  );
}
const png = (size = 4, type = "image/png"): File => new File([new Uint8Array(size)], "x.png", { type });
const urls = (): string[] => fetchMock.mock.calls.map(([url]) => String(url));

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("validatePhotoFile", () => {
  it.each(["image/jpeg", "image/png", "image/webp"])("accepts %s", (type) => {
    expect(validatePhotoFile({ type, size: 10 })).toBeNull();
  });
  it.each(["application/pdf", "image/gif", "image/svg+xml", "text/html", ""])("rejects type %j", (type) => {
    expect(validatePhotoFile({ type, size: 10 })).toContain("Tipe file");
  });
  it("rejects empty and over-5-MB files, accepts exactly 5 MB", () => {
    expect(validatePhotoFile({ type: "image/png", size: 0 })).toContain("kosong");
    expect(validatePhotoFile({ type: "image/png", size: PHOTO_MAX_BYTES + 1 })).toContain("5 MB");
    expect(validatePhotoFile({ type: "image/png", size: PHOTO_MAX_BYTES })).toBeNull();
  });
});

describe("catalogPhotoUrl", () => {
  it("is the configured public base plus the key", () => {
    expect(catalogPhotoUrl(KEY)).toBe(`${STORAGE_PUBLIC_BASE_URL.replace(/\/+$/, "")}/${KEY}`);
  });
  it.each(["private/documents/a/b.png", "public/profile-photos/a/b.png", "public/catalog/../private/x.png", "/public/catalog/a.png", ""])(
    "refuses key %j",
    (key) => {
      expect(catalogPhotoUrl(key)).toBeNull();
    },
  );
});

describe("uploadCatalogPhoto", () => {
  it("validates type and size BEFORE any request", async () => {
    await expect(uploadCatalogPhoto(png(4, "application/pdf"))).rejects.toBeInstanceOf(PhotoUploadError);
    await expect(uploadCatalogPhoto(png(PHOTO_MAX_BYTES + 1))).rejects.toBeInstanceOf(PhotoUploadError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("presigns with the catalog_photo purpose, PUTs directly with credentials omitted and returns the public URL", async () => {
    fetchMock.mockResolvedValueOnce(presignOk()).mockResolvedValueOnce(new Response(null, { status: 200 }));
    const url = await uploadCatalogPhoto(png(4));
    expect(url).toBe(catalogPhotoUrl(KEY));
    const [presignUrl, presignInit] = fetchMock.mock.calls[0] ?? [];
    expect(String(presignUrl)).toBe("/api/bff/uploads/presign");
    expect(JSON.parse(String(presignInit?.body))).toEqual({ purpose: "catalog_photo", content_type: "image/png", size_bytes: 4 });
    const [putUrl, putInit] = fetchMock.mock.calls[1] ?? [];
    expect(String(putUrl)).toBe(UPLOAD_URL);
    expect(putInit?.method).toBe("PUT");
    expect(putInit?.credentials).toBe("omit");
    const headers = new Headers(putInit?.headers);
    expect(headers.get("content-type")).toBe("image/png");
    expect(headers.has("content-length")).toBe(false);
    expect(headers.has("authorization")).toBe(false);
  });

  it("a rejected PUT (403) throws and returns no URL", async () => {
    fetchMock.mockResolvedValueOnce(presignOk()).mockResolvedValueOnce(new Response("denied", { status: 403 }));
    await expect(uploadCatalogPhoto(png())).rejects.toThrow(/Gagal mengunggah/);
  });

  it("a network error on the PUT (CORS) throws and returns no URL", async () => {
    fetchMock.mockResolvedValueOnce(presignOk()).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(uploadCatalogPhoto(png())).rejects.toBeInstanceOf(PhotoUploadError);
  });

  it("502 STORAGE_UNAVAILABLE on presign propagates the backend error and never PUTs", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ success: false, error: { code: "STORAGE_UNAVAILABLE", message: "x", details: null } }, { status: 502 }),
    );
    await expect(uploadCatalogPhoto(png())).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
    expect(urls()).toEqual(["/api/bff/uploads/presign"]);
  });

  it("refuses a presign response whose key is outside public/catalog/ (no PUT)", async () => {
    fetchMock.mockResolvedValueOnce(presignOk({ file_key: "private/documents/a/b.png" }));
    await expect(uploadCatalogPhoto(png())).rejects.toBeInstanceOf(PhotoUploadError);
    expect(urls()).toEqual(["/api/bff/uploads/presign"]);
  });
});
