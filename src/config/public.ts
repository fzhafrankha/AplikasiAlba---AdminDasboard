// Static, client-safe config. Never put secrets here.
export const publicConfig = {
  pageSize: 20,
  maxPageSize: 100,
  pollIntervalMs: 30000,
  refreshLeewaySeconds: 60,
  cookieNames: {
    access: "alba_at",
    refresh: "alba_rt",
    mfa: "alba_mfa",
    exp: "alba_exp",
  },
} as const;
