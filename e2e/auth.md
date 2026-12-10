# E2E: login, TOTP setup, TOTP verification

Target: `http://localhost:3000` (`npm run build && npx next start -p 3000`; see the hydration note below) or `http://localhost:8787` (`npm run preview`, add that origin to `CORS_ALLOWED_ORIGINS`) with the local backend (`scripts/dev-backend.sh start`, `npm run seed`).
Accounts and TOTP secrets: `.seed/state.json` (never paste them into reports). Code for an admin: `totp(secret)` from `scripts/totp.mjs`.

MFA budget: 5 attempts per 5 minutes per admin, and a code cannot be reused within 90 s. Use `finance` for the happy path,
`ops` for wrong-password and wrong-code checks (a wrong code costs 1 of its 5 attempts). Wait for the next 30 s window when
a fresh code is needed for the same admin.

Obscura prerequisite: the MCP server must be started with `--allow-private-network` (or `OBSCURA_ALLOW_PRIVATE_NETWORK=1`),
otherwise `browser_navigate` to localhost is refused (see `docs/obscura-findings.md`).

Hydration note: Obscura does not hydrate the Turbopack `next dev` bundle (React never attaches; a submit click then performs a native
`GET /login?identifier=&password=`). Run the UI steps against a production build (`next start`) or `npm run preview`; both hydrate.
Wait for `networkidle0` after `browser_navigate`. Submit with `browser_fill_form` + `submit_selector: "button[type=submit]"`.
Obscura keeps ONE cookie jar per host name (`localhost`), shared by ports 3000 and 8787; clear cookies when switching.

## Steps (browser, `mcp__obscura__*`)

| # | Action | Expected |
|---|--------|----------|
| 1 | Navigate `/login` | Form "Masuk" with fields "Email atau nomor HP" and "Kata sandi" |
| 2 | Submit empty form | "Wajib diisi" under both fields, no network request |
| 3 | `ops` email + wrong password | Message "Email/nomor HP atau kata sandi salah"; no cookies set |
| 4 | `finance` email + password | Step "Verifikasi dua langkah" with field "Kode verifikasi 6 digit" |
| 5 | Type `12ab56`, submit | "Kode harus 6 digit angka", no request to `/api/auth/mfa/verify` |
| 6 | `ops`: log in, enter `000000` | "Kode salah atau sudah dipakai", field emptied |
| 7 | `finance`: enter current `totp()` | Lands on `/overview` (login goes to `/`, which redirects) |
| 8 | `browser_evaluate("document.cookie")` and `browser_storage_state` | `document.cookie` has only `trevora_exp`. Storage state: `trevora_at` (Path=/, HttpOnly, SameSite=Strict), `trevora_rt` (Path=/api/auth, HttpOnly, SameSite=Strict), `trevora_exp` (Path=/, not HttpOnly, SameSite=Strict); `Secure` is false on http://localhost by design. (`browser_get_cookies` does not show SameSite; `browser_storage_state` does.) |
| 9 | Navigate `/login` again while logged in | Redirected to `/overview` (decided by `GET /api/auth/session`, not by `trevora_exp`) |
| 10 | Right after step 7 (within about 60 s: the code is still inside the accepted window and inside the 90 s no-reuse window), clear cookies, log in as `finance` again, enter the same code | "Kode salah atau sudah dipakai", field emptied, `trevora_mfa` still set (HttpOnly, Path=/api/auth), no `trevora_at`. A wrong attempt costs 1 of the 5 MFA attempts |
| 11 | Clear cookies; log in as the seeded traveller | "Akun ini tidak memiliki akses ke dasbor admin"; `browser_get_cookies` shows no `trevora_at` |
| 12 | First-time setup: create a fresh admin (log in as super_admin through the backend API, `POST /api/v1/admin/users` with `{role: "admin", admin_roles: ["support"], name, email, password}`), log in | Setup screen with one QR `<svg>` and the secret (read it with `browser_snapshot`); enter `totp(secret)` -> `/overview`; logout, log in again: straight to the code step (no QR) |
| 13 | Click "Keluar"; then navigate `/overview` | Redirect to `/login`; `browser_get_cookies` empty |

## Run log

- Phase 1 QA (Obscura, production build on :3000 and `npm run preview` on :8787): steps 1-13 PASS on :3000; on :8787 the happy path (steps 4, 7, 8, 13) was re-run and matches. Details in
  `.superpowers/sdd/2026-12-09-admin-dashboard/task-8-report.md`; screenshots in `e2e/results/phase1/` (git-ignored).
- Earlier, before Obscura could reach localhost, the same checks were run at HTTP level with a cookie-jar script (18 checks, all passed).
- Open defect (Important): login and MFA `<form>` have no `method`/`action`, so a submit before React hydrates is a native
  `GET /login?identifier=...&password=...` (password in URL, history, Referer, Workers logs). `.next/server/app/login.html` ships
  `<form noValidate class=...>` with no method. Seen with the dev bundle because Obscura never hydrates it; the markup is the same in
  every build. Re-test after the fix: submit before hydration must not change the URL.
