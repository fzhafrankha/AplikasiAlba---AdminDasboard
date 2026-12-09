# E2E: settings (`/settings`)

Target, accounts, TOTP, Obscura prerequisite and the MFA budget (5 attempts per 5 minutes per admin, a code is not reusable within 90 s):
see `e2e/auth.md`. Run against a production build (`next start -p 3000`) or `npm run preview`. Browser users: `super_admin` (has `settings.write`) and
`finance` (read-only: no `settings.write`). Never paste secrets from `.seed/state.json` into reports.

Backend facts the UI is built around:
- `GET /admin/settings` is open to every admin; the four `PUT /admin/settings/<key>` need `settings.write` (`super_admin` only). Every PUT answers with ALL
  settings and the UI replaces its cache from that answer. Each save is audited as `admin.update_setting`.
- Seed values: commission `10`, hold `24` hours, currencies `IDR USD SGD MYR PHP THB VND`, refund tiers `168h/100%`, `48h/50%`, `0h/0%`.
- **This scenario changes data. Restore `booking-hold-hours` to its ORIGINAL value (`24` in the seed) at the end (step 9). Do not leave it at 12.**

## Steps (browser, `mcp__obscura__*`)

| # | Action | Expected |
|---|--------|----------|
| 1 | Log in as `super_admin`, open `/settings` | Heading "Pengaturan"; four forms: "Komisi default" (10), "Lama penahanan booking" (24), "Kebijakan refund" (tiers 168/100, 48/50, 0/0 in that descending order), "Mata uang" (`IDR, USD, SGD, MYR, PHP, THB, VND`). Each form has a sentence starting "Berlaku untuk ..."; the currencies form warns that an active platform bank account must exist before adding a currency. Each form has its own save button |
| 2 | Hold hours: enter `73`, click "Simpan lama penahanan" | Alert "Lama penahanan harus bilangan bulat 1 sampai 72 jam."; NO `PUT` in the network log. Same for `0`, `1.5`, empty |
| 3 | Commission: enter `100.5`, click "Simpan komisi" | Alert "Komisi harus berupa angka 0 sampai 100."; no request |
| 4 | Refund policy: click "Hapus tier 3" (the 0 h tier), click "Simpan kebijakan refund" | Alert "Wajib ada tier dengan jam minimal 0 jam ..."; no request. Also: two tiers with the same hours -> "duplikat"; percent `101` -> "0 sampai 100"; hours `47.5` -> "bilangan bulat"; no tiers -> "minimal satu tier" |
| 5 | Currencies: `IDR, idr` / `IDR, USDT` / `IDR, IDR` / empty | Alerts mentioning "3 huruf kapital" / "3 huruf kapital" / "duplikat" / "minimal 1"; no request |
| 6 | Reload `/settings` | Nothing was changed by the failed attempts (values as in step 1) |
| 7 | Hold hours: enter `12`, double-click "Simpan lama penahanan" | Exactly one `PUT /api/bff/admin/settings/booking-hold-hours` with body `{"hours":12}` -> 200; status line "Lama penahanan booking tersimpan." |
| 8 | Reload `/settings` (`browser_reload`) | Hold hours shows `12` (persisted). API check: `GET /admin/settings` has `booking_hold_hours: 12` and an audit entry `admin.update_setting` exists (`GET /admin/audit-logs?action=admin.update_setting`) |
| 9 | RESTORE: enter `24`, save | "Lama penahanan booking tersimpan."; reload shows `24` |
| 10 | Independence: edit hold hours to `30` WITHOUT saving, change commission to `11` and save commission, then check hold field | Commission saved (`PUT .../commission-rate` body `{"rate":11}`); hold field still shows the unsaved `30`. Then set commission back to `10`, save, and reload (hold unsaved edit is discarded by the reload; value is `24`) |
| 11 | Optional (data changing, restore afterwards): add tier hours `24`, percent `25`, save refund policy | Body has all tiers sorted descending (`168, 48, 24, 0`); status line "Kebijakan refund tersimpan.". Restore by removing the extra tier and saving |
| 12 | Log out, log in as `finance`, open `/settings` | Same four values visible; text says the page is view-only; NO "Simpan ..." buttons, no "Tambah tier"/"Hapus" buttons; the inputs are disabled (they sit in a `<fieldset disabled>`; Obscura reports `input.disabled === false`, so check `input.closest("fieldset[disabled]")`) |
| 13 | As `finance`, hard-navigate `/settings/abc` | 404 page (no nested route exists), not a crash (a client-side `router.push` of an unknown path shows the gate text instead; QA-C note) |
| 14 | Backend failure: `scripts/dev-backend.sh stop`, reload `/settings` | Alert "Server tidak dapat dihubungi. Coba lagi nanti." with "Coba lagi"; at most 2 GETs to `/api/bff/admin/settings`; restart the backend, click "Coba lagi": exactly one new request, forms back |
