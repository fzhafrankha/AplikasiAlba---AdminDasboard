// Validation limits mirrored from the backend (internal/payment/service.go binding tags) so the form
// can fail before a request. The backend stays authoritative.
export const PAYMENT_LIMITS = {
  noteMax: 500, // ReviewRequest.Note
  rejectReason: { min: 3, max: 500 }, // RejectRequest.Reason
  refundReason: { min: 3, max: 255 }, // AdminRefundRequest.Reason
  refundPercent: { min: 1, max: 100 }, // UI rule: whole percent (backend accepts gt 0, max 100)
  refundAccount: { bankName: 100, accountNumber: 50, accountHolder: 150, swiftCode: 20 }, // booking.RefundAccount
} as const;

// payment.Status* constants, in the order the filter lists them.
export const PAYMENT_STATUSES = ["submitted", "paid", "rejected", "refunded", "partially_refunded"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const REFUNDABLE_STATUSES: readonly string[] = ["paid", "partially_refunded"];
export const QUEUE_STATUS: PaymentStatus = "submitted";
