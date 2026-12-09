import { DISPLAY_LOCALE } from "./constants";

// Indonesian display labels; unknown keys fall back to the raw key.
export const ROLE_LABELS: Readonly<Record<string, string>> = {
  traveller: "Traveller",
  tour_guide: "Pemandu wisata",
  admin: "Admin",
};

export const ADMIN_ROLE_LABELS: Readonly<Record<string, string>> = {
  super_admin: "Super admin",
  finance: "Finance",
  support: "Support",
  content: "Content",
  ops: "Ops",
};

export const STATUS_LABELS: Readonly<Record<string, string>> = {
  active: "Aktif",
  inactive: "Nonaktif",
  suspended: "Ditangguhkan",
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

export function formatDateTime(iso: string | null): string {
  if (iso === null) return "-";
  const date = new Date(iso);
  // Browser (runtime) time zone, same as the other areas; the formatter is built per call so it follows it.
  return Number.isNaN(date.getTime()) ? iso : new Intl.DateTimeFormat(DISPLAY_LOCALE, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

// Why a control is unavailable; shown as helper text and in `title`.
export const REASONS = {
  readOnly: "Anda hanya memiliki akses baca untuk pengguna.",
  adminAccount: "Mengubah akun admin memerlukan izin admins.manage (super admin).",
  roleAdminNeedsManage: "Memberi atau mencabut akses admin memerlukan izin admins.manage (super admin).",
  disableSelf: "Anda tidak dapat menonaktifkan akun sendiri.",
  changeOwnRole: "Anda tidak dapat mengubah role sendiri.",
  removeOwnSuperAdmin: "Anda tidak dapat mencabut super admin dari akun sendiri.",
  sessionsRevoked: "Sesi pengguna ini akan dicabut segera dan ia harus login ulang.",
} as const;
