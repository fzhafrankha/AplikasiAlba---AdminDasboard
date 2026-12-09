export const BOOKING_STATUS_LABELS: Readonly<Record<string, string>> = {
  pending: "Menunggu pembayaran",
  awaiting_verification: "Menunggu verifikasi",
  paid: "Dibayar",
  confirmed: "Dikonfirmasi",
  completed: "Selesai",
  cancelled: "Dibatalkan",
  refunded: "Direfund",
  failed: "Gagal",
};

// booking.paymentStatus values.
export const PAYMENT_STATUS_LABELS: Readonly<Record<string, string>> = {
  pending: "Belum dibayar",
  under_review: "Bukti transfer diperiksa",
  paid: "Dibayar",
  refunded: "Direfund",
  failed: "Gagal",
  "n/a": "-",
};

export const CANCELLED_BY_LABELS: Readonly<Record<string, string>> = {
  traveller: "Traveller",
  tour_guide: "Tour guide",
  admin: "Admin",
  system: "Sistem",
};

export function labelFor(map: Readonly<Record<string, string>>, key: string): string {
  return Object.hasOwn(map, key) ? (map[key] as string) : key;
}

export function formatWhen(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
}
