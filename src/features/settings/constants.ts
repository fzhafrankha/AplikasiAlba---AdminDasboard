// Limits mirror the backend; change them only together with it.
// internal/admin/admin.go setCommission: rate `required,min=0,max=100` (float64)
export const COMMISSION_MIN = 0;
export const COMMISSION_MAX = 100;
// internal/platform/settings RefundTier: percent `min=0,max=100` (float64), min_hours_before `min=0` (int)
export const PERCENT_MIN = 0;
export const PERCENT_MAX = 100;
export const MIN_HOURS_FLOOR = 0;
// RefundPolicy.Tiers `required,min=1`; setRefundPolicy additionally requires a tier with min_hours_before == 0
export const TIERS_MIN_COUNT = 1;
// admin.go setCurrencies: `required,min=1,max=30,dive,currency` (the backend only checks length 3 + uppercase;
// the dashboard is stricter: three letters A-Z)
export const CURRENCIES_MIN_COUNT = 1;
export const CURRENCIES_MAX_COUNT = 30;
export const CURRENCY_CODE_PATTERN = /^[A-Z]{3}$/;
// admin.go setHold: hours `required,min=1,max=72`
export const HOLD_HOURS_MIN = 1;
export const HOLD_HOURS_MAX = 72;

// PUT /admin/settings/<path>
export const SETTING_PATHS = {
  commission: "admin/settings/commission-rate",
  refundPolicy: "admin/settings/refund-policy",
  currencies: "admin/settings/supported-currencies",
  holdHours: "admin/settings/booking-hold-hours",
} as const;
