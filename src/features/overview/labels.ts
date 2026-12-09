// Indonesian display labels for backend enum keys. Unknown keys fall back to the raw key.
export const ROLE_LABELS: Readonly<Record<string, string>> = {
  traveller: "Traveller",
  tour_guide: "Pemandu wisata",
  admin: "Admin",
};

export const BOOKING_STATUS_LABELS: Readonly<Record<string, string>> = {
  pending: "Menunggu pembayaran",
  awaiting_verification: "Menunggu verifikasi",
  paid: "Dibayar",
  confirmed: "Dikonfirmasi",
  completed: "Selesai",
  cancelled: "Dibatalkan",
  refunded: "Dikembalikan",
  failed: "Gagal",
};

export function labelFor(labels: Readonly<Record<string, string>>, key: string): string {
  return Object.hasOwn(labels, key) ? (labels[key] as string) : key;
}
