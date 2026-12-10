// Shapes copied from the Go structs: tourguide.OwnProfileView (list rows, GET /admin/tourguides) and
// tourguide.AdminProfileView (GET /admin/tourguides/{id}). Decimals are strings, nullable fields null.
export const GUIDE_A_ID = "11111111-1111-4111-8111-111111111111";
export const GUIDE_B_ID = "22222222-2222-4222-8222-222222222222";
export const GUIDE_C_ID = "33333333-3333-4333-8333-333333333333";

export function guideRow(over: Record<string, unknown>): Record<string, unknown> {
  return {
    id: GUIDE_A_ID,
    user_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    name: "Alex Tanaka",
    photo_url: "",
    bio: "Tokyo local guide",
    experience_years: 5,
    languages: ["en", "ja"],
    certifications: [],
    base_price_per_day: "1500000",
    currency: "IDR",
    rating_avg: "4.50",
    rating_count: 12,
    verification_status: "pending",
    verification_note: null,
    bank_account_masked: "BCA ******7890 a.n. Alex Tanaka",
    commission_rate: null,
    ...over,
  };
}

export const GUIDE_A = guideRow({});
export const GUIDE_B = guideRow({
  id: GUIDE_B_ID,
  name: "Bima Prakoso",
  commission_rate: "12.5",
  verification_status: "verified",
  bank_account_masked: null,
});
export const GUIDE_C = guideRow({
  id: GUIDE_C_ID,
  name: "Citra Dewi",
  verification_status: "unsubmitted",
  bank_account_masked: null,
});

export function guideDetail(id: string, over: Record<string, unknown> = {}): Record<string, unknown> {
  const base = id === GUIDE_B_ID ? GUIDE_B : GUIDE_A;
  return {
    ...base,
    email: id === GUIDE_B_ID ? "bima-secret@trevora.test" : "alex-secret@trevora.test",
    bank_account:
      id === GUIDE_B_ID
        ? { bank_name: "Mandiri", account_number: "5550001112", account_holder: "Bima Prakoso" }
        : { bank_name: "BCA", account_number: "1234567890", account_holder: "Alex Tanaka", swift_code: "CENAIDJA", country: "ID" },
    verification_documents: [
      {
        id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
        type: "id_card",
        content_type: "image/png",
        url: `http://localhost:9000/trevora/private/kyc/${id}/id.png?X-Amz-Signature=secretsig`,
        created_at: "2026-12-01T03:00:00Z",
      },
    ],
    verified_at: id === GUIDE_B_ID ? "2026-12-02T03:00:00Z" : null,
    verified_by: id === GUIDE_B_ID ? "cccccccc-cccc-4ccc-8ccc-cccccccccccc" : null,
    ...over,
  };
}

export const SECRET_TEXTS = ["1234567890", "5550001112", "alex-secret@trevora.test", "bima-secret@trevora.test", "secretsig", "CENAIDJA"];
