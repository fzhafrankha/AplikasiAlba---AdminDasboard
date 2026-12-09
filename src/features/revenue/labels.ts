import type { CurrencyRevenue } from "./schemas";

// Backend applies Limit(50) to by_tour and by_tour_guide GLOBALLY across currencies (internal/payment/revenue.go),
// ordered by revenue DESC, so one currency can be cut off entirely while another fills the list.
export const REVENUE_ROW_LIMIT = 50;

export const CARD_FIELDS: readonly { key: Exclude<keyof CurrencyRevenue, "currency">; label: string }[] = [
  { key: "total_revenue", label: "Total pendapatan" },
  { key: "paid", label: "Dibayar" },
  { key: "pending", label: "Menunggu verifikasi" },
  { key: "refunded", label: "Dikembalikan" },
  { key: "total_commission", label: "Komisi" },
  { key: "guide_payouts", label: "Payout pemandu" },
];
