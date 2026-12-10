// Fixtures copied from the backend struct document.View (internal/document/document.go).
// The ADMIN LIST also carries ocr_extracted_data (may hold passport numbers) and no traveller field.
export type Json = Record<string, unknown>;

export const OCR_SECRET = "X1234567-PASSPORT";

export function backendDocument(over: Json = {}): Json {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    trip_id: null,
    type: "passport",
    content_type: "image/png",
    status: "uploaded",
    verified_by: null,
    verified_at: null,
    rejection_reason: null,
    ocr_extracted_data: { passport_number: OCR_SECRET, nationality: "ID" },
    ocr_confidence: "0.912",
    created_at: "2026-12-01T03:00:00Z",
    disclaimer: "Hasil pembacaan otomatis bersifat bantuan administratif, bukan keputusan final keabsahan dokumen.",
    ...over,
  };
}

export const DOC_A = backendDocument();
export const DOC_B = backendDocument({
  id: "22222222-2222-4222-8222-222222222222",
  type: "visa",
  content_type: "application/pdf",
  ocr_extracted_data: null,
  ocr_confidence: null,
  disclaimer: undefined,
});
export const DOC_VERIFIED = backendDocument({
  id: "33333333-3333-4333-8333-333333333333",
  type: "identity_card",
  status: "verified",
  verified_by: "admin",
  verified_at: "2026-12-02T03:00:00Z",
});
export const DOC_REJECTED = backendDocument({
  id: "44444444-4444-4444-8444-444444444444",
  status: "rejected",
  verified_by: "admin",
  verified_at: "2026-12-02T03:00:00Z",
  rejection_reason: "Foto buram",
});

// GET /admin/documents/{id} (and the PATCH review response) add the presigned file_url.
export const withFileUrl = (doc: Json, token: string): Json => ({
  ...doc,
  file_url: `http://localhost:9000/trevora/private/documents/x/${String(doc.id)}.bin?X-Amz-Signature=${token}`,
});
