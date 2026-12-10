// Fixtures copied from the Go structs payment.View / payment.BankAccount (internal/payment) as the
// admin endpoints emit them: decimals are strings, `proof_url` is a presigned URL, `reviewed_by`
// is omitted while nil, commission fields are present for admins.
export const PROOF_URL = "https://storage.test/private/payment-proofs/proof-1.png?X-Amz-Signature=sig123&X-Amz-Expires=600";

export const BANK_ACCOUNT = {
  id: "5214e23e-c34e-4896-93bb-4ee59c0a8b35",
  bank_name: "BCA",
  account_number: "1234567890",
  account_holder: "PT Trevora Test",
  currency: "IDR",
  swift_code: null,
  notes: null,
  is_active: true,
  display_order: 0,
  created_at: "2026-12-01T03:00:00Z",
  updated_at: "2026-12-01T03:00:00Z",
};

export const SUBMITTED = {
  id: "14e4e412-2543-41e7-8357-33e981a429d5",
  booking_id: "dec681b7-ab2c-477c-8701-3bfacf2acc52",
  status: "submitted",
  amount: "1500000",
  currency: "IDR",
  transferred_amount: "1500000",
  refunded_amount: "0",
  bank_account: BANK_ACCOUNT,
  sender_name: "Siti Aminah",
  sender_bank: "Mandiri",
  transfer_date: "2026-12-09",
  proof_url: PROOF_URL,
  submitted_at: "2026-12-09T02:00:00Z",
  reviewed_at: null,
  review_note: null,
  paid_at: null,
  commission_rate: "10",
  commission_amount: "0",
  payout_amount: "0",
};

export const PAID = {
  ...SUBMITTED,
  id: "9a1c0f34-7d0e-4f0e-9e57-0c1a2b3c4d5e",
  status: "paid",
  reviewed_at: "2026-12-09T03:00:00Z",
  reviewed_by: "b1f0c2d4-aaaa-4bbb-8ccc-0123456789ab",
  paid_at: "2026-12-09T03:00:00Z",
  commission_amount: "150000",
  payout_amount: "1350000",
};

export function envelope(data: unknown, meta?: { page: number; per_page: number; total: number }): Response {
  return Response.json({ success: true, data, ...(meta ? { meta } : {}) });
}

export function failure(status: number, code: string, message = "x", details: unknown = null): Response {
  return Response.json({ success: false, error: { code, message, details } }, { status });
}
