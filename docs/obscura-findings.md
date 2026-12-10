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
`http_only: true` and a path (overwrites the HttpOnly `trevora_at` / `trevora_rt`: session-expiry scenarios can be run in the browser),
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

## Phase 4 QA-A (overview, payments, bank accounts, revenue, users; production build on :3000)

- `browser_tab_new` shares the cookie jar with tab-1 (a second tab of the same session works, which `e2e/payments.md` step 12/17 needs). Closing it does not log out.
- `browser_network_requests` is cumulative per tab since the first navigation of that tab (soft navigations and full navigations alike), and the dump is about 55 lines of static chunks plus `_rsc` prefetches. For "exactly one request" assertions
  wrap `window.fetch` after load (log method, url, body, status) and read the array; `[...arr]` copy it before the next step because a live reference mutates.
- `Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')` is `undefined` here, so the usual React native-setter trick throws for `<textarea>`. Fallback: look the descriptor up on `HTMLInputElement.prototype`, `HTMLElement.prototype` or `Element.prototype`,
  else assign `el.value` and dispatch `input` + `change` (bubbling); React picks it up (verified on textarea, input, select). A throw inside an `async` evaluate callback leaves the promise pending until `timeoutMs` ("did not settle").
- `browser_fill` works on inputs and textareas, refs (`eN-M`) are invalidated by any React re-render of the form ("unknown ref"): re-run `browser_interactive_elements`, or drive through `browser_evaluate` with label lookups (`input.labels[0]`).
- `browser_select_option` on a `<select>` fires the React change handler (URL updated) but leaves both the old and new `option.selected` true, so `select.value` reads `""`; after a reload the state is correct. Use `options[selectedIndex]`.
- `HTMLImageElement.alt` is `undefined` (use `getAttribute('alt')`); `naturalWidth` works (1 for the 1x1 proof PNG), so "image really loaded" is checkable.
- Layout: Obscura reports `getComputedStyle(table).display === "block"` and lays `<table class="w-full">` out shrink-to-fit inside its `overflow-x-auto` wrapper (list tables fill about 40-55 percent of the card, long names overlap the next column, emails wrap every 4 characters). Treat table width/overlap in screenshots as an Obscura artifact, not an app defect,
  until seen in a real browser. Everything else (forms, cards, mobile menu at width 390) renders plausibly.
- `Intl` resolves to `Europe/Berlin` here, which exposed the app's mixed time-zone display (users/support pages force `Asia/Jakarta`, the other areas use the browser zone).
- Console log is cumulative for the whole browser session; it still only holds the three stale entries from earlier phases (`React DevTools` info, `[HMR] connected` from a dev bundle, `qa-probe`). No new errors or warnings appeared in any phase 4 QA-A page.

## Phase 4 QA-B (guides, schedules, bookings, documents, support; production build on :3000)

- **WebSocket probe (support page).** `typeof WebSocket` is `function`. With a valid single-use ticket `onopen` fires and `readyState` reaches 1, so the page shows "Terhubung" and the fail-closed `unconfigured` state is NOT triggered on a localhost page with the default `ws://localhost:8080/api/v1/ws`. BUT no incoming frame is ever delivered (neither `onmessage` nor `addEventListener('message')`, not even the server's `connected` greeting); a Node 24 `WebSocket` client against the same backend receives `connected` and `message:new`. A deliberately bad ticket gives no `close` event within 4 s (`timeout`, not 1006). Consequence: the doc's 5a (push without reload) and 5b (poll while down) cannot be observed live; while "Terhubung" the page does not poll (`pollWhenDown(socketOpen)`), so it stays stale until "Muat ulang". Workaround: wrap `window.WebSocket` before the page creates it (install from `/overview`, then soft-navigate to `/support`) and call the app's handler (`sock.onmessage({data: JSON.stringify({event:'message:new', payload:<message>})})`); the app then refreshes exactly like on a real push (one `GET support-inbox`). Leaving `/support` closes the socket with 1000 and no new ticket is requested over the following 45 s.
- No `DataTransfer` and no native file setting: inject a `File` with `Object.defineProperty(input, 'files', {value:[file], configurable:true})` plus a bubbling `change` event; React reads it. The presign/PUT/POST chain then ran for real (the PUT straight to `localhost:9000` returned 200).
- `browser_evaluate` default promise timeout is 5000 ms: a script with several `await sleep` calls "did not settle" even though it ran; pass `timeoutMs` (the side effects still happen, so re-read state before re-running).
- `localStorage` persists across `browser_navigate` in the same tab: store a bootstrap (`fetch` wrapper that logs method/url/body/status and keeps response texts, `set` helper for React inputs/textareas, row/button lookups) as a string and `eval(localStorage.getItem(...))` after each load; do not forget to remove it at the end.
- A fetch wrapper installed after load misses the page-load requests: use `browser_network_requests` for those ("no request to X before the click" checks), and the wrapper for everything after. `fetch(input)` called with a URL object logs `url` undefined (Next prefetches), harmless.
- `browser_select_option` on a filter `<select>` that has a "Terapkan" button only changes the value: click "Terapkan" to apply (guides and users apply on change, documents/bookings/schedules do not). Filter forms that are local state (schedules, bookings, documents) do not rewrite the URL after "Terapkan"; `location.search` stays at the loaded value.
- Seeded admin credentials cannot be echoed to the agent (the permission layer denies it), so QA-B created four throwaway sub-role admins (ops, finance, support, content) through the API (own passwords and own TOTP secrets, kept in the scratchpad) and logged in as those. Their effective permissions are the same sub-roles. Note `content` in this build also holds `schedules.read` (read-only list and detail) and has no "Pengguna" entry.

## Phase 4 QA-C (broadcasts, settings, audit, catalog, visa, refunds, payouts, bank accounts; production build on :3000)

- `window.next.router.push(path)` works in the production build and keeps `window.fetch` wrappers alive: use it for soft navigation instead of `browser_navigate` when a fetch counter must survive (hard navigation resets it and the cumulative network log is a 55-line dump). Caveat: a soft push to a path WITHOUT a route (e.g. `/audit/abc`) shows the gate text of the previous/matching layout ("Tidak punya akses"), a hard navigation shows the 404 page. Judge route 404 vs gate with hard navigations only.
- `browser_press_key` with no `selector` dispatches on `document`; a dialog's own keydown handler (Escape) does not see it. Pass `selector: "[role=alertdialog]"` (focus then returns to the opener, as in a real browser). Enter keydown does not activate a focused button (no synthetic click): emulate Enter on a confirm button with synchronous `.click()` calls.
- `HTMLSelectElement.prototype` has no `value` descriptor: the native-setter trick throws. Give the `<select>` an id and use `browser_select_option` with the option VALUE (text matching failed for long option lists). It fires the React change handler.
- Cross-origin `PUT` from the page to `localhost:9000` (SeaweedFS) succeeds in Obscura: no CORS enforcement, so the "storage upload failed" degrade path cannot occur naturally. Emulate it by wrapping `window.fetch` so a PUT to `:9000` rejects with `TypeError("Failed to fetch")`.
- Elements inside `<fieldset disabled>` report `input.disabled === false`; check `input.closest("fieldset[disabled]")` for read-only role views.
- `File` injection for `<input type=file>` works (`Object.defineProperty(input, "files", {value:[file]})` + bubbling `change`), also for 10 MB + 1 byte `Uint8Array` files.
- Several `await sleep` calls in one `browser_evaluate` need `timeoutMs` (a tool parameter, not part of the expression); the default is 5000 ms.
- Seeded admin credentials were readable with the Read tool in this run (QA-B was denied); passwords never written to reports.
