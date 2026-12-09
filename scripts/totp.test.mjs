import { test } from "node:test";
import assert from "node:assert/strict";
import { totp } from "./totp.mjs";

// RFC 6238 appendix B vector at T=59s: 8-digit 94287082, so the 6-digit code is 287082.
test("totp matches the RFC 6238 vector", () => {
  assert.equal(totp("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", 59000), "287082");
});

test("totp tolerates lowercase, spaces and missing padding", () => {
  assert.equal(totp("gezd gnbv gy3t qojq gezd gnbv gy3t qojq", 59000), "287082");
});
