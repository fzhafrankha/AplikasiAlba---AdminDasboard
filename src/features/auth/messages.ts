// Indonesian messages for auth error codes. Task 5's shared messageFor supersedes this later.
export const AUTH_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  INVALID_CREDENTIALS: "Email/nomor HP atau kata sandi salah",
  ACCOUNT_INACTIVE: "Akun tidak aktif. Hubungi administrator.",
  TOO_MANY_LOGIN_ATTEMPTS: "Terlalu banyak percobaan masuk. Coba lagi beberapa menit lagi.",
  NOT_ADMIN: "Akun ini tidak memiliki akses ke dasbor admin",
  INVALID_TOTP: "Kode salah atau sudah dipakai",
  INVALID_MFA_TOKEN: "Sesi verifikasi berakhir, silakan login ulang",
  MFA_NOT_SETUP: "Autentikator belum disiapkan. Silakan login ulang.",
  MFA_ALREADY_ENABLED: "Autentikator sudah aktif. Silakan login ulang.",
  TOO_MANY_MFA_ATTEMPTS: "Terlalu banyak percobaan kode. Tunggu beberapa menit, lalu login ulang.",
  BAD_ORIGIN: "Permintaan ditolak. Muat ulang halaman.",
  BACKEND_UNAVAILABLE: "Server tidak dapat dihubungi. Coba lagi nanti.",
};

export const FALLBACK_AUTH_ERROR = "Terjadi kesalahan. Coba lagi.";

export function authErrorMessage(code: string): string {
  return AUTH_ERROR_MESSAGES[code] ?? FALLBACK_AUTH_ERROR;
}
