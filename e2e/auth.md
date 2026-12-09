# E2E: login, TOTP setup, TOTP verification

Target: `http://localhost:3000` (`npm run dev`) with the local backend (`scripts/dev-backend.sh start`, `npm run seed`).
Accounts and TOTP secrets: `.seed/state.json` (never paste them into reports). Code for an admin: `totp(secret)` from `scripts/totp.mjs`.

MFA budget: 5 attempts per 5 minutes per admin, and a code cannot be reused within 90 s. Use `finance` for the happy path,
`ops` for wrong-password and wrong-code checks (a wrong code costs 1 of its 5 attempts). Wait for the next 30 s window when
a fresh code is needed for the same admin.

Obscura prerequisite: the MCP server must be started with `--allow-private-network` (or `OBSCURA_ALLOW_PRIVATE_NETWORK=1`),
otherwise `browser_navigate` to localhost is refused (see `docs/obscura-findings.md`).

## Steps (browser, `mcp__obscura__*`)

| # | Action | Expected |
|---|--------|----------|
| 1 | Navigate `/login` | Form "Masuk" with fields "Email atau nomor HP" and "Kata sandi" |
| 2 | Submit empty form | "Wajib diisi" under both fields, no network request |
| 3 | `ops` email + wrong password | Message "Email/nomor HP atau kata sandi salah"; no cookies set |
| 4 | `finance` email + password | Step "Verifikasi dua langkah" with field "Kode verifikasi 6 digit" |
| 5 | Type `12ab56`, submit | "Kode harus 6 digit angka", no request to `/api/auth/mfa/verify` |
| 6 | `ops`: log in, enter `000000` | "Kode salah atau sudah dipakai", field emptied |
| 7 | `finance`: enter current `totp()` | Redirect to `/` |
| 8 | `browser_evaluate("document.cookie")` | Contains no `alba_at`, `alba_rt`, `alba_mfa`; only `alba_exp` may appear |
| 9 | Navigate `/login` again while logged in | Redirected to `/` (decided by `GET /api/auth/session`, not by `alba_exp`) |
| 10 | Clear cookies; log in as `finance` again, enter the same code used in step 7 | "Kode salah atau sudah dipakai" (replay rejected) |
| 11 | Clear cookies; log in as the seeded traveller | "Akun ini tidak memiliki akses ke dasbor admin"; `browser_get_cookies` shows no `alba_at` |
| 12 | First-time setup: create a fresh admin (super_admin session, `POST /admin/users` with `role: "admin"`), log in | Setup screen with QR (svg) and secret; enter `totp(secret)` -> redirect to `/`; a second login goes straight to the code step |

## Run log

Obscura could not reach localhost in the authoring session, so the same checks were run at HTTP level with a throwaway
Node script (cookie jar that honours `HttpOnly`, same requests the browser makes) against the live dev server and backend.
Result: all 18 checks passed: page renders; login returns only flags and sets `alba_mfa` (HttpOnly, SameSite=Strict,
Path=/api/auth, Max-Age=300); verify sets HttpOnly `alba_at`/`alba_rt`, clears `alba_mfa`, no tokens in the body;
JS-visible cookies are only `alba_exp`; `/api/auth/session` returns 200; replayed code gives 401 INVALID_TOTP; wrong
password gives 401 INVALID_CREDENTIALS; wrong code gives 401 INVALID_TOTP; non-digit code gives 422; traveller gets 403
NOT_ADMIN with no Set-Cookie; foreign Origin gives 403 BAD_ORIGIN; fresh admin: `mfa_setup_required=true`, setup returns
secret + `otpauth_url`, first verify enrols and logs in, second login has `mfa_setup_required=false`.
UI behaviour (messages, field clearing, lockout, QR, redirects) is covered by `src/features/auth/login-flow.test.tsx` (jsdom).
Steps 2, 5, 6, 8 (real `document.cookie`), 9 and 12 (UI) still need a browser run once Obscura can reach localhost.
