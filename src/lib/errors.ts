import { ApiError } from "./api";

// Indonesian messages for every backend/BFF error code the admin dashboard can meet.
// Source: apperr.* constructors in the backend plus the BFF's own codes (src/server/bff).
export const ERROR_MESSAGES: Readonly<Record<string, string>> = {
  // Generic / transport
  UNAUTHENTICATED: "Anda belum login. Silakan masuk kembali.",
  FORBIDDEN: "Anda tidak memiliki izin untuk tindakan ini.",
  NOT_ADMIN: "Akun ini tidak memiliki akses ke dasbor admin",
  NOT_FOUND: "Data tidak ditemukan.",
  ROUTE_NOT_FOUND: "Alamat yang diminta tidak ditemukan.",
  METHOD_NOT_ALLOWED: "Metode permintaan tidak didukung.",
  VALIDATION_ERROR: "Input tidak valid. Periksa kembali isian Anda.",
  INVALID_BODY: "Format permintaan tidak valid.",
  BODY_TOO_LARGE: "Data yang dikirim terlalu besar.",
  INTERNAL_ERROR: "Terjadi kesalahan pada server. Coba lagi nanti.",
  BAD_ORIGIN: "Permintaan ditolak. Muat ulang halaman.",
  BACKEND_TIMEOUT: "Server terlalu lama merespons. Coba lagi nanti.",
  RESPONSE_TOO_LARGE: "Data dari server terlalu besar untuk ditampilkan. Persempit filter, lalu coba lagi.",
  BACKEND_UNAVAILABLE: "Server tidak dapat dihubungi. Coba lagi nanti.",
  BAD_BACKEND_RESPONSE: "Server mengirim respons yang tidak valid. Coba lagi nanti.",
  BAD_RESPONSE_SHAPE: "Data dari server tidak sesuai format yang diharapkan.",
  HTTP_ERROR: "Permintaan gagal. Coba lagi.",
  RATE_LIMITED: "Terlalu banyak permintaan. Tunggu sebentar, lalu coba lagi.",
  TOO_MANY_ATTEMPTS: "Terlalu banyak percobaan. Coba lagi nanti.",

  // Auth / session
  INVALID_CREDENTIALS: "Email/nomor HP atau kata sandi salah",
  ACCOUNT_INACTIVE: "Akun tidak aktif. Hubungi administrator.",
  TOO_MANY_LOGIN_ATTEMPTS: "Terlalu banyak percobaan masuk. Coba lagi beberapa menit lagi.",
  INVALID_TOTP: "Kode salah atau sudah dipakai",
  INVALID_MFA_TOKEN: "Sesi verifikasi berakhir, silakan login ulang",
  MFA_NOT_SETUP: "Autentikator belum disiapkan. Silakan login ulang.",
  MFA_ALREADY_ENABLED: "Autentikator sudah aktif. Silakan login ulang.",
  TOO_MANY_MFA_ATTEMPTS: "Terlalu banyak percobaan kode. Tunggu beberapa menit, lalu login ulang.",
  INVALID_TOKEN: "Sesi tidak valid atau sudah kedaluwarsa. Silakan login ulang.",
  TOKEN_REVOKED: "Sesi sudah tidak berlaku. Silakan login ulang.",
  INVALID_REFRESH_TOKEN: "Sesi sudah berakhir. Silakan login ulang.",
  INVALID_PASSWORD: "Kata sandi salah.",
  MFA_EMAIL_UNAVAILABLE: "Email cadangan belum diatur untuk akun ini.",
  MFA_EMAIL_SAME: "Email cadangan harus berbeda dari email akun.",
  INVALID_OTP: "Kode verifikasi salah atau sudah kedaluwarsa.",
  OTP_COOLDOWN: "Tunggu sebentar sebelum meminta kode baru.",
  OTP_LIMIT: "Terlalu banyak permintaan kode. Coba lagi dalam 1 jam.",
  INVALID_WS_TICKET: "Tiket koneksi chat tidak valid atau sudah kedaluwarsa.",
  EMAIL_ALREADY_REGISTERED: "Email sudah terdaftar.",
  EMAIL_ALREADY_VERIFIED: "Email sudah terverifikasi.",
  EMAIL_NOT_VERIFIED: "Email belum terverifikasi.",
  PHONE_ALREADY_REGISTERED: "Nomor telepon sudah terdaftar.",

  // Users and admins
  USER_NOT_FOUND: "Pengguna tidak ditemukan.",
  NOT_AN_ADMIN: "Pengguna ini bukan admin.",
  ADMIN_ROLES_REQUIRED: "Admin wajib memiliki minimal satu sub-role.",
  CANNOT_DISABLE_SELF: "Anda tidak dapat menonaktifkan akun sendiri.",
  CANNOT_CHANGE_OWN_ROLE: "Anda tidak dapat mengubah role sendiri.",
  CANNOT_REMOVE_OWN_SUPER_ADMIN: "Anda tidak dapat mencabut super admin dari akun sendiri.",
  LAST_SUPER_ADMIN: "Harus tersisa minimal satu super admin aktif.",
  ADMIN_CANNOT_SELF_DELETE: "Akun admin harus dinonaktifkan oleh admin lain.",
  HAS_ACTIVE_BOOKINGS: "Pengguna masih memiliki booking aktif.",
  HAS_UPCOMING_TOURS: "Pengguna masih memiliki jadwal tour mendatang.",
  HAS_PENDING_REFUND: "Masih ada refund yang belum selesai ditransfer.",

  // Tour guide verification and schedules
  TOUR_GUIDE_NOT_FOUND: "Tour guide tidak ditemukan.",
  GUIDE_NOT_VERIFIED: "Tour guide belum diverifikasi admin.",
  VERIFICATION_NOT_SUBMITTED: "Tour guide belum mengajukan dokumen verifikasi.",
  VERIFICATION_ALREADY_SUBMITTED: "Verifikasi sudah diajukan atau disetujui.",
  TOUR_SCHEDULE_NOT_FOUND: "Jadwal tour tidak ditemukan.",
  SCHEDULE_CLOSED: "Jadwal sudah dibatalkan atau selesai, tidak dapat diubah.",
  SCHEDULE_HAS_ACTIVE_BOOKINGS: "Jadwal masih memiliki booking aktif.",
  SCHEDULE_IN_PAST: "Jadwal sudah lewat atau harus di masa depan.",
  SCHEDULE_NOT_BOOKABLE: "Jadwal tour tidak tersedia untuk dibooking.",
  SCHEDULE_NOT_DRAFT: "Hanya jadwal draft yang dapat dipublikasikan.",
  CAPACITY_BELOW_BOOKED: "Kapasitas tidak boleh di bawah jumlah peserta terdaftar.",
  TOUR_ALREADY_STARTED: "Tour sudah dimulai dan tidak dapat dibatalkan.",
  TOUR_OUTSIDE_TRIP_DATES: "Tanggal tour berada di luar tanggal trip.",
  DESTINATION_COUNTRY_MISMATCH: "Destinasi tidak berada di negara yang dipilih.",

  // Catalog and visa
  COUNTRY_NOT_FOUND: "Negara tidak ditemukan.",
  COUNTRY_EXISTS: "Kode ISO negara sudah ada.",
  INVALID_COUNTRY: "Negara tidak ditemukan.",
  DESTINATION_NOT_FOUND: "Destinasi tidak ditemukan.",
  DESTINATION_IN_USE: "Destinasi masih dipakai jadwal tour aktif.",
  TOURIST_PLACE_NOT_FOUND: "Tempat wisata tidak ditemukan.",
  ITINERARY_ITEM_NOT_FOUND: "Item itinerary tidak ditemukan.",
  VISA_REQUIREMENT_EXISTS: "Data visa untuk kombinasi negara ini sudah ada. Ubah data yang ada.",
  VISA_INFO_NOT_AVAILABLE: "Informasi visa untuk kombinasi negara ini belum tersedia.",
  OFFICIAL_SOURCE_REQUIRED: "Tautan sumber resmi (http/https) wajib diisi.",

  // Bookings and trips
  BOOKING_NOT_FOUND: "Booking tidak ditemukan.",
  BOOKING_NOT_ACTIVE: "Booking tidak aktif.",
  BOOKING_NOT_AWAITING_PAYMENT: "Booking tidak dalam status menunggu pembayaran.",
  BOOKING_NOT_COMPLETED: "Aksi ini hanya untuk booking yang sudah selesai.",
  BOOKING_NOT_CONFIRMED: "Aksi ini hanya untuk booking yang sudah dikonfirmasi.",
  BOOKING_NOT_PAYABLE: "Booking tidak lagi menunggu pembayaran.",
  BOOKING_HOLD_EXPIRED: "Batas waktu pembayaran booking sudah habis.",
  BOOKING_SLOT_FULL: "Kapasitas tour sudah penuh.",
  DUPLICATE_BOOKING: "Pengguna sudah memiliki booking aktif untuk jadwal ini.",
  INVALID_BOOKING_STATUS: "Status booking tidak memungkinkan aksi ini.",
  TOO_LATE_TO_BOOK: "Jadwal dimulai terlalu dekat untuk dibooking.",
  REVIEW_EXISTS: "Booking ini sudah direview.",
  TRIP_NOT_FOUND: "Trip tidak ditemukan.",
  TRIP_CLOSED: "Trip sudah selesai atau dibatalkan.",
  TRIP_HAS_ACTIVE_BOOKINGS: "Trip masih memiliki booking aktif.",
  TRIP_IN_PAST: "Tanggal mulai trip tidak boleh di masa lalu.",
  TRIP_NOT_DELETABLE: "Hanya trip berstatus planning atau cancelled yang dapat dihapus.",
  INVALID_TRIP_STATUS: "Status trip tidak memungkinkan aksi ini.",
  LOCATION_SHARING_INACTIVE: "Berbagi lokasi belum diaktifkan.",
  OUTSIDE_TOUR_WINDOW: "Berbagi lokasi hanya dapat diaktifkan di sekitar waktu tour.",

  // Payments, refunds, payouts
  PAYMENT_NOT_FOUND: "Pembayaran tidak ditemukan.",
  PAYMENT_NOT_UNDER_REVIEW: "Pembayaran ini sudah diproses.",
  PAYMENT_NOT_REFUNDABLE: "Hanya pembayaran berstatus paid yang dapat direfund.",
  PAYMENT_IN_PROGRESS: "Bukti pembayaran sedang diproses. Coba lagi sebentar.",
  ALREADY_REFUNDED: "Pembayaran ini sudah direfund penuh.",
  REFUND_NOT_FOUND: "Refund tidak ditemukan.",
  REFUND_NOT_PENDING: "Refund ini sudah diproses.",
  REFUND_ACCOUNT_MISSING: "Traveller belum mengisi rekening tujuan refund.",
  REFUND_ACCOUNT_REQUIRED: "Isi rekening tujuan refund.",
  NO_PENDING_REFUND: "Tidak ada refund yang menunggu untuk booking ini.",
  PAYOUT_NOT_PENDING: "Payout tidak dalam status pending.",
  NO_AVAILABLE_EARNINGS: "Tidak ada saldo yang tersedia untuk dibayarkan.",
  BANK_ACCOUNT_NOT_FOUND: "Rekening tidak ditemukan.",
  INVALID_BANK_ACCOUNT: "Rekening tujuan tidak tersedia untuk mata uang booking ini.",
  CURRENCY_NOT_SUPPORTED: "Mata uang tidak didukung.",

  // Documents, files, storage
  DOCUMENT_NOT_FOUND: "Dokumen tidak ditemukan.",
  DOCUMENT_REJECTED: "Dokumen ditolak admin.",
  ID_DOCUMENT_REQUIRED: "Dokumen identitas wajib diunggah.",
  INVALID_FILE_KEY: "File tidak valid untuk pengguna ini.",
  FILE_NOT_UPLOADED: "File belum selesai diunggah.",
  FILE_TOO_LARGE: "Ukuran file melebihi batas.",
  UNSUPPORTED_FILE_TYPE: "Tipe file tidak didukung.",
  STORAGE_UNAVAILABLE: "Penyimpanan file sedang bermasalah. Coba lagi nanti.",
  OCR_UNSUPPORTED_FILE: "Analisis otomatis hanya untuk gambar (JPG, PNG, WebP).",
  OCR_UNAVAILABLE: "Fitur pembacaan dokumen belum tersedia.",

  // Chat, notifications, broadcasts
  CHAT_ROOM_NOT_FOUND: "Ruang chat tidak ditemukan.",
  CONVERSATION_NOT_FOUND: "Percakapan tidak ditemukan.",
  INVALID_PARTICIPANT: "Support chat hanya untuk traveller atau tour guide.",
  UNKNOWN_EVENT: "Event tidak dikenal.",
  BROADCAST_NOT_FOUND: "Broadcast tidak ditemukan.",
  INVALID_AUDIENCE: "Target penerima tidak valid.",
  NO_RECIPIENTS: "Tidak ada penerima untuk target ini.",
  TOO_MANY_BROADCASTS: "Batas 10 broadcast per jam tercapai. Coba lagi nanti.",

  // External services
  MAPS_UNAVAILABLE: "Layanan peta belum tersedia.",
  AI_UNAVAILABLE: "Asisten AI sedang sibuk. Coba lagi sebentar.",
  AI_NOT_CONFIGURED: "Asisten AI belum dikonfigurasi.",
  AI_INCOMPLETE: "Respons AI terpotong. Persempit permintaan.",
  AI_REFUSED: "Permintaan ini tidak dapat diproses oleh asisten AI.",
};

export function messageFor(code: string, fallback: string): string {
  return Object.hasOwn(ERROR_MESSAGES, code) ? (ERROR_MESSAGES[code] ?? fallback) : fallback;
}

const HTTP_TOO_MANY = 429;
const HTTP_SERVER_ERROR = 500;
// Code of a non-JSON error response (see readEnvelope in api.ts): carries no information of its own.
const GENERIC_HTTP_CODE = "HTTP_ERROR";
// Upper bound for the backend reason appended to a message.
const MAX_DETAILS_LENGTH = 200;

function detailsText(details: unknown): string {
  let text = "";
  if (typeof details === "string") {
    text = details;
  } else if (Array.isArray(details)) {
    text = details.filter((d): d is string => typeof d === "string").join("; ");
  } else if (typeof details === "object" && details !== null) {
    text = Object.entries(details)
      .filter(([, rule]) => typeof rule === "string" || typeof rule === "number")
      .map(([field, rule]) => `${field}: ${String(rule)}`)
      .join("; ");
  }
  text = text.trim();
  return text.length > MAX_DETAILS_LENGTH ? `${text.slice(0, MAX_DETAILS_LENGTH)}…` : text;
}

function baseMessage(error: ApiError): string {
  const known = Object.hasOwn(ERROR_MESSAGES, error.code);
  if (known && error.code !== GENERIC_HTTP_CODE) return ERROR_MESSAGES[error.code];
  if (error.status === HTTP_TOO_MANY) return ERROR_MESSAGES.RATE_LIMITED;
  if (error.status >= HTTP_SERVER_ERROR) return ERROR_MESSAGES.BACKEND_UNAVAILABLE;
  return known ? ERROR_MESSAGES[error.code] : error.message;
}

// Message for any thrown value: known code first, then a status-based default, then the backend's
// own text. The backend's `details` (the real reason behind e.g. VALIDATION_ERROR) is appended.
export function errorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) {
    // fetch() rejects with TypeError when the network is down.
    return error instanceof TypeError ? ERROR_MESSAGES.BACKEND_UNAVAILABLE : ERROR_MESSAGES.INTERNAL_ERROR;
  }
  const base = baseMessage(error);
  const details = detailsText(error.details);
  return details === "" || base.includes(details) ? base : `${base} ${details}`;
}
