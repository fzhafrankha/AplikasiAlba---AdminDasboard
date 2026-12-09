# Workers (OpenNext + workerd) findings

Phase 1 QA, `npm run preview` (`opennextjs-cloudflare build && preview`, wrangler dev on http://localhost:8787, env from `.dev.vars`)
compared with the production Next server (`next start`, :3000). Both were driven with Obscura.

## Result: same behaviour

- Preview builds and starts without warnings or errors (bindings: `ASSETS`, `ALBA_API_BASE_URL`, `ALBA_BFF_SHARED_SECRET`); the wrangler log
  stayed free of errors through the whole run. `.open-next/server-functions/default` is about 21 MB on disk.
- Login with TOTP, overview (identical numbers, sidebar and screenshot for `finance`), logout, gate checks (`content`: `/payments` ->
  "Tidak punya akses"; `finance`: `/catalog` -> "Tidak punya akses"), 404s, `/` -> `/overview`, poll cadence (exactly one pair per 30 s),
  "Muat ulang", session refresh after overwriting `alba_at` with garbage (`session` 401 -> one `POST /api/auth/refresh` -> `session` 200).
- Cookie attributes identical (`alba_at` Path=/ HttpOnly SameSite=Strict; `alba_rt` Path=/api/auth HttpOnly Strict; `alba_exp` Path=/ not
  HttpOnly Strict; `Secure` off on http://localhost). Redirects identical (`//payments` -> 308 `/payments`).
- **Origin check under workerd is fine** (the reviewer's concern): a same-origin mutating POST from the page,
  `POST /api/bff/admin/payments/00000000-0000-0000-0000-000000000000/approve`, returned the backend error `404 PAYMENT_NOT_FOUND`, not
  `403 BAD_ORIGIN`. Negative controls with curl: `Origin: http://evil.example` -> 403 BAD_ORIGIN; no Origin header -> 403 BAD_ORIGIN;
  `Origin: http://127.0.0.1:8787` while Host is `localhost:8787` -> 403 BAD_ORIGIN (strict host match, so use one host name consistently).
  Login/verify are same-origin POSTs and worked.

## Differences

- Title of the 404 page: workerd serves `404: This page could not be found.`, `next start` showed the root title `Alba Admin` (cosmetic).
- Performance (curl, local, warm): `/login` first hit 230 ms then about 15-25 ms; BFF calls 28-32 ms in the wrangler log. No cold-start
  problem noticed. Fonts load from `/_next/static/media` on both.
- `next dev` could not be compared in a browser: Obscura does not hydrate the Turbopack dev bundle (see `docs/obscura-findings.md`).
- `notFound()` thrown from the client gate cannot be triggered in the browser today: every route inside `(dashboard)` has a manifest, and
  unknown paths never reach that layout (they get the framework 404). It remains unit-tested only. `/payments/<id>` routes do not exist yet,
  so the nested-route gate must be re-checked by the payments area e2e.

## Phase 4 QA-A addendum (next start :3000)

- Nested-route gate verified in a real browser: as `content`, `/payments/<uuid>`, `/payments/abc` and `/users/<uuid>` render "Tidak punya akses" with no `/api/bff/admin/...` request; `//payments` is redirected to `/payments` (gate), `/Payments`, `/paymentsx` and `/tidak-ada` render the Indonesian 404 page ("Halaman tidak ditemukan", link "Ke Ikhtisar" to `/overview`, which works).
