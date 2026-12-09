# Obscura findings

## Task 4 (login e2e)

- **Localhost is blocked by default.** `browser_navigate` to `http://localhost:3000`, `http://127.0.0.1:3000` and
  `http://localtest.me:3000` all fail with "Local/private network access is blocked by the SSRF guard" (the DNS name is
  rejected too because it resolves to `::1`). The MCP server has to be started with `--allow-private-network` or
  `OBSCURA_ALLOW_PRIVATE_NETWORK=1`; this cannot be changed from inside a session.
- Workaround used: the e2e scenario in `e2e/auth.md` was executed at HTTP level (Node `fetch` with a cookie jar that honours
  `HttpOnly`), plus the jsdom flow tests. No screenshots were produced.
- Still untested because of this: real `document.cookie` via `browser_evaluate`, and whether `browser_get_cookies` shows
  httpOnly cookies.

## Task 8 (Phase 1 QA, run with `--allow-private-network`)

What works: `browser_navigate` to localhost, `browser_fill_form` + `submit_selector`, `browser_evaluate` (promises awaited),
`browser_get_cookies` (shows HttpOnly, no SameSite), `browser_storage_state` (shows HttpOnly and SameSite), `browser_set_cookie` with
`http_only: true` and a path (overwrites the HttpOnly `alba_at` / `alba_rt`: session-expiry scenarios can be run in the browser),
`browser_clear_cookies`, `browser_markdown` / `browser_links` (good for sidebar and link assertions), `browser_screenshot`.

Limitations and workarounds:
- **`next dev` (Turbopack) is not hydrated by Obscura.** React never attaches (no `__reactFiber$` keys on DOM nodes), so a submit click
  does a native `GET /login?identifier=&password=`. A production build (`next start`) and the OpenNext/workerd build hydrate fine.
  Workaround: run the UI scenarios against `npx next start -p 3000` (same code) and `npm run preview` (:8787). Dev-only behaviour was
  not browser-tested.
- **Viewport is not emulated.** `browser_screenshot` with `width`/`height` re-lays out the capture at that width (mobile layout and
  the hamburger appear), but `innerWidth` stays 1280, so `document.documentElement.scrollWidth <= innerWidth` cannot be evaluated at 390.
  An `<iframe>` 390 px wide reports `innerWidth` 390 but its content is not hydrated/rendered (empty body), so it is useless for checks.
  Programmatic `.click()` on the (CSS-hidden at 1280) "Menu" button works, then screenshot at 390 shows the open menu.
  Horizontal overflow at 390 was judged from the screenshots only (no clipped content visible).
- `browser_click` on a vague selector clicks the first match; target `button` by text through `browser_evaluate` instead.
  `browser_interactive_elements` omits CSS-hidden elements (the mobile Menu button at 1280).
- `browser_network_requests` is cumulative since the last navigation and does not reset on soft navigation; it shows no request
  bodies, and `performance.getEntriesByType('resource')` is empty. To count requests wrap `window.fetch` via `browser_evaluate`.
- `browser_console_messages` is cumulative for the whole browser session (it kept two stale dev-bundle messages the whole run);
  `console.error` probes are captured, so "no new errors" is checkable.
- One cookie jar per host name: ports 3000 and 8787 share cookies (`localhost`). Clear cookies when switching targets.
- Screenshots are written to the harness tool-results directory; copy them into `e2e/results/phase1/` from the path shown.
- Tokens appear in `browser_get_cookies` / `browser_storage_state` output: never paste that output into reports.
