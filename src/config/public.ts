// Static, client-safe config. Never put secrets here.
export const publicConfig = {
  pageSize: 20,
  maxPageSize: 100,
  pollIntervalMs: 30000,
  refreshLeewaySeconds: 60,
  // Floor for the proactive refresh timer, so a skewed clock cannot make it spin.
  minRefreshDelaySeconds: 30,
  // Client-side limit for the refresh call. Longer than the BFF's backend timeout (30 s) on purpose,
  // so the BFF's 504 normally arrives first. A timeout is a transient failure, never fatal.
  refreshTimeoutMs: 35000,
  // Lifetime of the trevora_mfa cookie: matches the backend's 5-minute mfa_token.
  mfaCookieMaxAgeSeconds: 300,
  totpCodeLength: 6,
  // The reset code and password limits the backend enforces.
  otpCodeLength: 6,
  passwordMinLength: 8,
  passwordMaxLength: 72,
  // Data fetching defaults (react-query). Backend 4xx never retries; 5xx/network retries this many times.
  queryStaleTimeMs: 30000,
  queryGcTimeMs: 300000,
  queryMaxRetries: 1,
  // Money display. Mirrors the backend rule (internal/payment/model.go zeroDecimalCurrencies).
  moneyLocale: "id-ID",
  moneyDefaultFractionDigits: 2,
  moneyZeroDecimalCurrencies: ["IDR", "VND", "JPY", "KRW"],
  moneySymbols: { IDR: "Rp" } as Readonly<Record<string, string>>,
  // Decimal.js significant-digit ceiling for money arithmetic (default 20 would round big sums).
  moneyDecimalPrecision: 60,
  // Browser connects to the chat WebSocket directly (not through the BFF). Inlined at build time:
  // set NEXT_PUBLIC_TREVORA_WS_URL before `next build`; production needs wss://.
  wsBaseUrl: process.env.NEXT_PUBLIC_TREVORA_WS_URL ?? "ws://localhost:8080/api/v1/ws",
  cookieNames: {
    access: "trevora_at",
    refresh: "trevora_rt",
    mfa: "trevora_mfa",
    exp: "trevora_exp",
  },
} as const;
