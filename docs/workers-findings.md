# Workers (OpenNext + workerd) findings

Phase 1 QA, `npm run preview` (`opennextjs-cloudflare build && preview`, wrangler dev on http://localhost:8787, env from `.dev.vars`)
compared with the production Next server (`next start`, :3000). Both were driven with Obscura.

## Result: same behaviour

- Preview builds and starts without warnings or errors (bindings: `ASSETS`, `TREVORA_API_BASE_URL`, `TREVORA_BFF_SHARED_SECRET`); the wrangler log
  stayed free of errors through the whole run. `.open-next/server-functions/default` is about 21 MB on disk.
- Login with TOTP, overview (identical numbers, sidebar and screenshot for `finance`), logout, gate checks (`content`: `/payments` ->
  "Tidak punya akses"; `finance`: `/catalog` -> "Tidak punya akses"), 404s, `/` -> `/overview`, poll cadence (exactly one pair per 30 s),
  "Muat ulang", session refresh after overwriting `trevora_at` with garbage (`session` 401 -> one `POST /api/auth/refresh` -> `session` 200).
- Cookie attributes identical (`trevora_at` Path=/ HttpOnly SameSite=Strict; `trevora_rt` Path=/api/auth HttpOnly Strict; `trevora_exp` Path=/ not
  HttpOnly Strict; `Secure` off on http://localhost). Redirects identical (`//payments` -> 308 `/payments`).
- **Origin check under workerd is fine** (the reviewer's concern): a same-origin mutating POST from the page,
  `POST /api/bff/admin/payments/00000000-0000-0000-0000-000000000000/approve`, returned the backend error `404 PAYMENT_NOT_FOUND`, not
  `403 BAD_ORIGIN`. Negative controls with curl: `Origin: http://evil.example` -> 403 BAD_ORIGIN; no Origin header -> 403 BAD_ORIGIN;
  `Origin: http://127.0.0.1:8787` while Host is `localhost:8787` -> 403 BAD_ORIGIN (strict host match, so use one host name consistently).
  Login/verify are same-origin POSTs and worked.

## Differences

- Title of the 404 page: workerd serves `404: This page could not be found.`, `next start` showed the root title `Trevora Admin` (cosmetic).
- Performance (curl, local, warm): `/login` first hit 230 ms then about 15-25 ms; BFF calls 28-32 ms in the wrangler log. No cold-start
  problem noticed. Fonts load from `/_next/static/media` on both.
- `next dev` could not be compared in a browser: Obscura does not hydrate the Turbopack dev bundle (see `docs/obscura-findings.md`).
- `notFound()` thrown from the client gate cannot be triggered in the browser today: every route inside `(dashboard)` has a manifest, and
  unknown paths never reach that layout (they get the framework 404). It remains unit-tested only. `/payments/<id>` routes do not exist yet,
  so the nested-route gate must be re-checked by the payments area e2e.

## Phase 4 QA-A addendum (next start :3000)

- Nested-route gate verified in a real browser: as `content`, `/payments/<uuid>`, `/payments/abc` and `/users/<uuid>` render "Tidak punya akses" with no `/api/bff/admin/...` request; `//payments` is redirected to `/payments` (gate), `/Payments`, `/paymentsx` and `/tidak-ada` render the Indonesian 404 page ("Halaman tidak ditemukan", link "Ke Ikhtisar" to `/overview`, which works).

## Phase 4 QA-C smoke test (`npm run preview`, workerd on :8787, Obscura)

- Build: `opennextjs-cloudflare build` + `preview` ran clean (about 60 s); `wrangler dev` reported "Ready on http://localhost:8787". It rewrites `.next`/`.open-next`, so a running `next start` on :3000 keeps serving a stale tree: stop it first, rebuild with `npm run build` before using :3000 again.
- Same as dev/`next start`: login with MFA (ops, finance), overview (queue cards, revenue block, sidebar per role), `/payments/abc` as `ops` (route exists, gate text "Tidak punya akses"), `/audit` as `finance` (gate), `/refunds` list (no account text in the DOM), logout (lands on `/login`, jar empty, `/overview` redirects back to `/login`). No console messages.
- BFF Origin check on workerd: same-origin `fetch` POST `/api/bff/admin/payments/00000000-0000-0000-0000-000000000000/approve` as `finance` -> backend `404 PAYMENT_NOT_FOUND` (not 403 BAD_ORIGIN); as `ops` -> backend `403 FORBIDDEN` (permission, not origin). `curl` with `Origin: http://evil.test` or no Origin header and no session -> `403 BAD_ORIGIN`; `Origin: http://localhost:8787` and no session -> `401 UNAUTHENTICATED`.
- Anonymous non-GET through the BFF (browser `fetch`, no cookies): `401 UNAUTHENTICATED` in about 5 ms, twice, no hang; `GET /api/auth/session` anonymous -> 401.
- Dev vs workerd differences observed: none functional. (The backend CORS list already contains http://localhost:8787, so the BFF's server-side calls and the login flow work.)
- `npx wrangler deploy --dry-run --outdir <scratch>` (no Cloudflare login needed): "Total Upload: 6120.43 KiB / gzip: 1258.73 KiB" (worker script bundle incl. dependencies; 64 asset files read from `.open-next/assets` separately). Compressed size 1.23 MiB is far below the Workers limit of 3 MiB (free plan, compressed) and 10 MiB (paid). Bindings printed: `env.ASSETS` and `env.TREVORA_API_BASE_URL ("https://CHANGE-ME.invalid/api/v1")` (placeholder: set the real API base before a real deploy).
