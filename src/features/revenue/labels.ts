import type { CurrencyRevenue } from "./schemas";

// Server returns at most this many rows for by_tour and by_tour_guide (internal/payment/revenue.go Limit(50)).
export const REVENUE_TABLE_LIMIT = 50;

export const CARD_FIELDS: readonly { key: Exclude<keyof CurrencyRevenue, "currency">; label: string }[] = [
  { key: "total_revenue", label: "Total pendapatan" },
  { key: "paid", label: "Dibayar" },
  { key: "pending", label: "Menunggu verifikasi" },
  { key: "refunded", label: "Dikembalikan" },
  { key: "total_commission", label: "Komisi" },
  { key: "guide_payouts", label: "Payout pemandu" },
];
