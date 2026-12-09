import { describe, expect, it } from "vitest";

import { ApiError } from "./api";
import { ERROR_MESSAGES, errorMessage, messageFor } from "./errors";

const REQUIRED_CODES = [
  "PAYMENT_NOT_UNDER_REVIEW", "PAYMENT_NOT_REFUNDABLE", "REFUND_NOT_PENDING", "REFUND_ACCOUNT_MISSING",
  "NO_AVAILABLE_EARNINGS", "PAYOUT_NOT_PENDING", "CANNOT_DISABLE_SELF", "CANNOT_CHANGE_OWN_ROLE",
  "CANNOT_REMOVE_OWN_SUPER_ADMIN", "LAST_SUPER_ADMIN", "NOT_AN_ADMIN", "ADMIN_ROLES_REQUIRED",
  "VERIFICATION_NOT_SUBMITTED", "INVALID_AUDIENCE", "NO_RECIPIENTS", "TOO_MANY_BROADCASTS",
  "DESTINATION_IN_USE", "COUNTRY_EXISTS", "OFFICIAL_SOURCE_REQUIRED", "VISA_REQUIREMENT_EXISTS",
  "INVALID_FILE_KEY", "FILE_TOO_LARGE", "UNSUPPORTED_FILE_TYPE", "STORAGE_UNAVAILABLE",
  // generic + BFF
  "FORBIDDEN", "VALIDATION_ERROR", "INVALID_BODY", "ROUTE_NOT_FOUND", "METHOD_NOT_ALLOWED", "BODY_TOO_LARGE",
  "INTERNAL_ERROR", "BAD_ORIGIN", "BACKEND_UNAVAILABLE", "TOKEN_REVOKED", "INVALID_TOKEN", "RATE_LIMITED",
  "TOO_MANY_ATTEMPTS", "UNAUTHENTICATED", "NOT_ADMIN", "BAD_RESPONSE_SHAPE",
  // auth (folded in from features/auth/messages)
  "INVALID_CREDENTIALS", "ACCOUNT_INACTIVE", "TOO_MANY_LOGIN_ATTEMPTS", "INVALID_TOTP", "INVALID_MFA_TOKEN",
  "MFA_NOT_SETUP", "MFA_ALREADY_ENABLED", "TOO_MANY_MFA_ATTEMPTS",
];

describe("messageFor", () => {
  it("has a non-empty Indonesian message for every key", () => {
    for (const [code, message] of Object.entries(ERROR_MESSAGES)) {
      expect(message.trim(), code).not.toBe("");
    }
  });
  it("covers every code the dashboard can meet", () => {
    for (const code of REQUIRED_CODES) expect(ERROR_MESSAGES[code], code).toBeTruthy();
  });
  it("returns the mapped message, or the fallback for unknown codes", () => {
    expect(messageFor("LAST_SUPER_ADMIN", "x")).toBe(ERROR_MESSAGES.LAST_SUPER_ADMIN);
    expect(messageFor("SOMETHING_NEW", "cadangan")).toBe("cadangan");
  });
  it("does not resolve Object.prototype keys", () => {
    expect(messageFor("constructor", "cadangan")).toBe("cadangan");
    expect(messageFor("__proto__", "cadangan")).toBe("cadangan");
  });
});

describe("errorMessage", () => {
  it("maps known codes, and falls back by status", () => {
    expect(errorMessage(new ApiError(422, "REFUND_NOT_PENDING", "x"))).toBe(ERROR_MESSAGES.REFUND_NOT_PENDING);
    expect(errorMessage(new ApiError(429, "WHATEVER", "x"))).toBe(ERROR_MESSAGES.RATE_LIMITED);
    expect(errorMessage(new ApiError(503, "WHATEVER", "x"))).toBe(ERROR_MESSAGES.BACKEND_UNAVAILABLE);
    expect(errorMessage(new ApiError(400, "WHATEVER", "Pesan backend"))).toBe("Pesan backend");
  });
  it("handles non-ApiError values", () => {
    expect(errorMessage(new TypeError("Failed to fetch"))).toBe(ERROR_MESSAGES.BACKEND_UNAVAILABLE);
    expect(errorMessage("oops")).toBe(ERROR_MESSAGES.INTERNAL_ERROR);
  });
});
