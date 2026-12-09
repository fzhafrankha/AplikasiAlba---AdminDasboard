# E2E: support chat (`/support`)

Target, accounts, TOTP, Obscura prerequisite, hydration note and the MFA budget (5 attempts per 5 minutes per admin, a code is not reusable within 90 s):
see `e2e/auth.md`. Run against a production build (`next start -p 3000`) or `npm run preview`; Obscura does not hydrate `next dev`.
Browser user: `support` (sub-role `support` holds `support.chat`). A `finance` or `content` admin has no `support.chat`.

## Environment

- `NEXT_PUBLIC_ALBA_WS_URL` (new): the browser opens the WebSocket DIRECTLY on the backend (`<url>?ticket=...`, never through the BFF). It is inlined at
  BUILD time: set it before `npm run build` / `npm run preview`. Default `ws://localhost:8080/api/v1/ws` matches `scripts/dev-backend.sh` (nothing to set locally).
  Production must use `wss://`. The backend checks the `Origin` of the upgrade against `CORS_ALLOWED_ORIGINS` (`http://localhost:3000` and `:8787` are already in it).
- Chat contents are private conversation data. Do not paste message text, ticket values or attachment URLs (presigned) into reports.

## Data setup (seed has NO chat room). Backend API, base `http://localhost:8080/api/v1`

The seeded traveller (`state.traveller`, `scripts/seed.mjs` `login()` shows the call) writes into a support room. A room appears in the inbox only after its first message.

| # | Call | Result |
|---|------|--------|
| D1 | `POST /auth/login` `{ "identifier": traveller.email, "password": traveller.password }` -> `data.tokens.access_token` (no MFA for travellers) | traveller token `TT` |
| D2 | `POST /chat-rooms` (Bearer `TT`) `{ "kind": "support", "subject": "QA payment problem" }` -> `data.id` | support room R1 (`traveller_admin`, unassigned, no messages, NOT in the inbox yet) |
| D3 | `POST /chat-rooms/{R1}/messages` (Bearer `TT`) `{ "type": "text", "content": "Halo admin, pembayaran saya belum terkonfirmasi" }` | Message 1; room has `last_message_at`, appears in the inbox as "Belum dibalas" |
| D4 (needs extra data) | Second room for the seeded guide: login `state.guide`, `POST /chat-rooms` `{ "kind": "support" }`, then a message | Room R2 of type `guide_admin` |

## Steps (browser, `mcp__obscura__*`)

Wrap `window.fetch` with `browser_evaluate` (counter per URL) before the steps that count requests; the network log is cumulative per page load.
Before step 5, probe WebSocket support: `browser_evaluate("typeof WebSocket")` and `browser_evaluate("new Promise(r => { const w = new WebSocket('ws://localhost:8080/api/v1/ws?ticket=x'); w.onclose = e => r('close ' + e.code); w.onerror = () => {}; setTimeout(() => r('timeout'), 4000); })")`.
`typeof WebSocket` = `function` and `close 1006` means the engine supports WebSocket (the bad ticket is refused with HTTP 401, which a browser reports as 1006).
Record the result in your QA report (do not edit `docs/obscura-findings.md` from the area agent).

| # | Action | Expected |
|---|--------|----------|
| 1 | Log in as `support`; with D1-D3 done, open `/overview` and click the "Chat dukungan belum dibalas" card (count >= 1) | Lands on `/support?unanswered=true`; heading "Dukungan Chat"; filter button "Belum dibalas" is pressed (`aria-pressed=true`) |
| 2 | Read the list "Daftar percakapan" | One row per unanswered room: name "Siti Aminah", "Traveller", subject "QA payment problem", the preview text, "Belum dibalas" badge, "Belum diambil", a date. Navigate `/support` (no param): button "Semua" pressed; a room already answered by an admin has no badge |
| 3 | Open the browser console (`browser_console_messages`) and the network log | `POST /api/bff/ws/ticket` once (200), then the WebSocket to `ws://localhost:8080/api/v1/ws?ticket=...`; status text near the title reads "Terhubung" (if WebSocket works) or "Menyambungkan…" then a retry (if it does not). No request puts a token in a URL |
| 4 | Click the row | URL becomes `/support?room=<uuid>`; the conversation shows heading "Siti Aminah", the message (sender label "Siti Aminah"), button "Ambil alih", the composer (fields "Pesan", "Lampiran", button "Kirim"). Reload the page: the same room is still open (shareable URL) |
| 5a | WebSocket supported (status "Terhubung"): from the API, send a second traveller message (`POST /chat-rooms/{R1}/messages` as `TT`) | Within a few seconds, WITHOUT reload and without waiting 30 s, the new message appears in the conversation and the inbox preview changes. Network: one extra `GET /api/bff/admin/support-inbox`, no history poll |
| 5b | WebSocket NOT supported (status stays "Menyambungkan…" then "Koneksi terputus"): send the second traveller message the same way | The message appears only after the poll interval (30 s, `publicConfig.pollIntervalMs`) via `GET /api/bff/admin/support-inbox` and the history request; wait up to 35 s. Never faster than every 30 s. After 6 failed attempts (backoff 1+2+4+8+10 s with jitter: between 13 s and 25 s, plus request time; wait up to 35 s) the banner "Koneksi terputus" with button "Sambungkan ulang" appears; the click requests a NEW ticket (`POST /api/bff/ws/ticket`) |
| 6 | Type `<img src=x onerror=alert(1)>` in "Pesan", click "Kirim" (double click quickly) | Exactly one `POST /api/bff/chat-rooms/<id>/messages` (body `{type:"text",content:...}`), the box empties, the message is shown as literal text (no image element: `document.querySelector('[role=log] img')` is `null`), label "Anda". If the socket is open the WS echo does not duplicate it (count messages with that text: 1) |
| 7 | Send "   " (spaces only) | Alert "Tulis pesan atau pilih lampiran."; no POST |
| 8 | Inbox after the reply | The room lost its "Belum dibalas" badge and shows "Ditangani Anda" (the first admin reply auto-assigns); with filter "Belum dibalas" it disappears from the list. API check: `GET /admin/support-inbox` shows `assigned_admin_id` = this admin |
| 9 | Open another room that is assigned to someone else (log in as `super_admin` in a second session and reply there, or create it with D4 and reply as another admin) and click "Ambil alih" | Confirmation "Percakapan ini sedang ditangani admin lain. Ambil alih?"; "Batal" closes it; "Ya, ambil alih" -> one `POST /api/bff/admin/chat-rooms/<id>/assign`, notice "Percakapan diambil alih.", the row shows "Ditangani Anda". On an UNASSIGNED room "Ambil alih" assigns directly (no confirmation); a double click sends one request |
| 10 | Long history: send 31+ messages into R1 via the API, reload, scroll to the top of the log | Button "Muat pesan sebelumnya"; one click requests `...messages?limit=30&before=<oldest id>` and older messages appear ABOVE the current ones; the button disappears when a page has fewer than 30 messages |
| 11 | Attachment (needs a file input Obscura can set; else covered by `support.test.tsx`): choose a `.txt` file; then a PNG larger than 10 MB | Alerts "Tipe file tidak didukung. Gunakan JPG, PNG, WebP, atau PDF." / "Ukuran file maksimal 10 MB."; NO `POST /api/bff/uploads/presign` |
| 12 | Choose a small PNG, click "Kirim" | `POST /api/bff/uploads/presign` (`purpose:"chat_attachment"`), a `PUT` straight to the returned `upload_url` host (no cookies), then `POST .../messages` `{type:"image",content:<file_key>}`. If the local S3 (`:9000`) has no CORS rule for the dashboard origin the PUT fails: alert "Gagal mengunggah lampiran ke penyimpanan ..." and NO message is sent (record which case happened). On success the message shows the link "Buka lampiran gambar" (`target=_blank`, `rel` has `noopener`) |
| 13 | Backend failure: `scripts/dev-backend.sh stop` | Banner "Koneksi terputus" appears after the backoff attempts (WebSocket) and the inbox shows an alert "Server tidak dapat dihubungi. Coba lagi nanti." with "Coba lagi" (data already loaded stays visible above the banner). After `scripts/dev-backend.sh start`, "Sambungkan ulang" reconnects ("Terhubung") |
| 14 | Leave `/support` (click "Ringkasan" in the sidebar) | The WebSocket closes (backend side: connection gone; client: no new `POST /api/bff/ws/ticket` afterwards, wait 40 s) |
| 15 | Phone width (screenshot at 390 px; Obscura does not emulate `innerWidth`, judge from the screenshot): with `?room=` set | Only the conversation is shown with the link "Kembali ke daftar"; without `room` only the list. No horizontal scrolling or clipped text |
| 16 | Log out, log in as `finance` (no `support.chat`), navigate `/support`, `/support?room=<uuid>` and `/support/abc` | `/support*` show "Tidak punya akses" and issue no `/api/bff/admin/support-inbox` request; `/support/abc` is "Tidak punya akses" for finance and the 404 page for `support` (no nested route exists) |
| 17 | `support`: navigate `/support?room=not-a-uuid` | Placeholder "Pilih percakapan di daftar."; no `.../chat-rooms/not-a-uuid/messages` request |
