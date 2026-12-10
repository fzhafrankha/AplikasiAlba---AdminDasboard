# E2E: refunds (`/refunds`)

Target, accounts, TOTP, Obscura prerequisite and the MFA budget (5 attempts per 5 minutes per admin, a code is not reusable within 90 s):
see `e2e/auth.md`. Run against a production build (`next start -p 3000`) or `npm run preview`; Obscura does not hydrate `next dev`.
Browser user: `finance` (has `refunds.write`). The data script below logs in as `super_admin` through the API (1 MFA attempt), so the browser login keeps its own budget.
Never paste secrets from `.seed/state.json` into reports.

## Data isolation (safe to run in any order, any number of times)

This doc does NOT use `payments.submittedId`, `bookings.*`, the seeded schedule, or any other pre-existing booking/payment/earning, and it never UPDATEs or DELETEs an existing row.
The script below creates its own throwaway chain, unique per run (`RUN` = base36 timestamp in every email, title and reason): a NEW verified guide, a NEW published schedule
("QA Refund Tour <RUN>"), and NEW travellers with a paid booking each. From `.seed/state.json` it only READS the `super_admin` login, `bankAccountId` (platform bank account, read-only reference)
and `catalog.destinationId` (read-only reference). It does not depend on `e2e/payouts.md`, `e2e/payments.md` or on their order. Rows from earlier runs stay in the DB; identify yours by the `RUN` in the reason column.
Pending refunds from other runs or from `e2e/payments.md` step 20 may also be listed: ignore rows whose reason lacks your `RUN`, and do not assert absolute counts.

Backend facts the UI is built around:
- `GET /admin/refunds` returns the DECRYPTED destination account of every row and the backend audits EVERY listing as `admin.view_refund_accounts`
  (no single-refund endpoint exists, so a reveal reads the row already fetched; it makes no extra request).
- Uploading a proof is `POST /uploads/presign` (`purpose=refund_proof`), then the browser `PUT`s the file directly to the returned `upload_url`.
  The local SeaweedFS S3 (`:9000`) may have NO CORS rule for the dashboard origin, in which case the direct PUT fails in the browser; the UI then shows
  "Gagal mengunggah bukti ke penyimpanan ..." and completing without proof must still work (step 15). No CSP exists in the app today.

## Data setup (once per run): 4 pending refunds

Save the script as a file outside the repo (e.g. the scratchpad), run `node <file>` from the repo root with the backend and seed up. It takes about a minute (creates 1 guide, 1 schedule, 4 travellers, 4 paid bookings).
It prints `RUN` and a table: refund A (50%, Rp 750.000), C (30%, Rp 450.000), D (20%, Rp 300.000) each WITH an account (number `5550000<percent>`, holder `QA Holder <tag> <RUN>`),
and refund B (100%, Rp 1.500.000) WITHOUT account (admin cancel of a confirmed booking). The refund `reason` column is `qa-<tag>-<RUN>`.
Endpoints used (checked against the backend handlers): `POST /admin/users`, `POST /auth/login`, `GET /me`, `PATCH /me/tourguide-profile`, `POST /me/tourguide-profile/verification`,
`PATCH /admin/tourguides/{id}/verify`, `POST /uploads/presign` (+ direct PUT), `POST /tour-schedules`, `POST /tour-schedules/{id}/publish`, `POST /bookings`, `POST /bookings/{id}/payment-proofs`,
`POST /admin/payments/{id}/approve`, `POST /admin/payments/{id}/refund`, `POST /bookings/{id}/cancel` (as admin with `refund_percent`).

```js
// Run from the AplikasiAlbaAdminDash repo root: node <this file>.  LOCAL dev backend only.
// Reads .seed/state.json (super_admin login, bankAccountId, catalog.destinationId) and only CREATES new rows.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const { totp } = await import(pathToFileURL(resolve("scripts/totp.mjs")).href);
const API = process.env.TREVORA_API_BASE_URL ?? "http://localhost:8080/api/v1";
const state = JSON.parse(readFileSync(".seed/state.json", "utf8"));
const RUN = Date.now().toString(36); // unique per run: emails, titles and reasons carry it
const PRICE = 1500000;
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(method, path, { body, token, headers = {}, expect } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!(expect ? [].concat(expect).includes(res.status) : res.ok)) throw new Error(`${method} ${path} -> ${res.status} ${text}`);
  const json = text ? JSON.parse(text) : null;
  return json?.data !== undefined ? json.data : json;
}

// 1 of the 5 MFA attempts per 5 min for super_admin. A code replay (same 30 s window as a recent login) waits for the next window once.
async function superToken() {
  const { email, password, totpSecret } = state.admins.super_admin;
  const r = await call("POST", "/auth/login", { body: { identifier: email, password } });
  for (let attempt = 0; ; attempt++) {
    try {
      return (await call("POST", "/auth/mfa/verify", { body: { mfa_token: r.mfa_token, code: totp(totpSecret) } })).tokens.access_token;
    } catch (e) {
      if (attempt >= 1 || !String(e.message).includes("INVALID_TOTP")) throw e;
      await sleep(30_000 - (Date.now() % 30_000) + 1000);
    }
  }
}

async function newUser(SUPER, role, tag, name) {
  const email = `qa.${tag}.${RUN}@trevora.test`;
  const password = `Trevora-QA-${RUN}-Pw1!`;
  const u = await call("POST", "/admin/users", { token: SUPER, body: { role, name, email, password }, expect: 201 });
  const login = await call("POST", "/auth/login", { body: { identifier: email, password } });
  return { id: u.id, name, email, token: login.tokens.access_token };
}

async function upload(token, purpose) {
  const ps = await call("POST", "/uploads/presign", { token, body: { purpose, content_type: "image/png", size_bytes: PNG.length }, expect: [200, 201] });
  const put = await fetch(ps.upload_url, { method: "PUT", headers: { "Content-Type": "image/png" }, body: PNG });
  if (!put.ok) throw new Error(`storage PUT ${put.status}`);
  return ps.file_key;
}

async function newGuide(SUPER) {
  const g = await newUser(SUPER, "tour_guide", "guide", `QA Guide ${RUN}`);
  const me = await call("GET", "/me", { token: g.token });
  await call("PATCH", "/me/tourguide-profile", { token: g.token, body: { bio: "QA throwaway guide", experience_years: 3, languages: ["en", "id"], currency: "IDR" } });
  await call("POST", "/me/tourguide-profile/verification", {
    token: g.token,
    body: { documents: [{ type: "id_card", file_key: await upload(g.token, "guide_kyc") }], bank_account: { bank_name: "BCA", account_number: "1234567890", account_holder: g.name } },
  });
  await call("PATCH", `/admin/tourguides/${me.profile.id}/verify`, { token: SUPER, body: { verification_status: "verified" } });
  return g;
}

async function newSchedule(guide, title) {
  const date = new Date(Date.now() + 20 * 86400_000).toISOString().slice(0, 10);
  const sc = await call("POST", "/tour-schedules", {
    token: guide.token,
    expect: 201,
    body: { destination_id: state.catalog.destinationId, title, date, start_time: "09:00", end_time: "17:00", capacity: 10, price: PRICE, meeting_point: "Shibuya Station", meeting_point_lat: 35.658, meeting_point_lng: 139.7016 },
  });
  await call("POST", `/tour-schedules/${sc.id}/publish`, { token: guide.token });
  return sc;
}

// New traveller -> booking -> payment proof -> admin approval (payment paid, booking confirmed, guide earning pending).
async function paidBooking(SUPER, scheduleId, tag) {
  const t = await newUser(SUPER, "traveller", tag, `QA Traveller ${tag} ${RUN}`);
  const { booking } = await call("POST", "/bookings", { token: t.token, body: { tour_schedule_id: scheduleId, participant_count: 1 }, expect: 201 });
  const payment = await call("POST", `/bookings/${booking.id}/payment-proofs`, {
    token: t.token,
    headers: { "Idempotency-Key": `qa-${RUN}-${tag}` },
    expect: [200, 201],
    body: { bank_account_id: state.bankAccountId, file_key: await upload(t.token, "payment_proof"), sender_name: t.name, sender_bank: "Mandiri", transferred_amount: PRICE, transfer_date: new Date().toISOString().slice(0, 10) },
  });
  await call("POST", `/admin/payments/${payment.id}/approve`, { token: SUPER, body: { note: `qa ${RUN}` } });
  return { bookingId: booking.id, paymentId: payment.id };
}

const SUPER = await superToken();
const guide = await newGuide(SUPER);
const sc = await newSchedule(guide, `QA Refund Tour ${RUN}`);
const rows = [];
// Refunds WITH a destination account (admin refund of a percentage of a paid payment).
for (const [tag, percent] of [["A", 50], ["C", 30], ["D", 20]]) {
  const b = await paidBooking(SUPER, sc.id, tag);
  const reason = `qa-${tag}-${RUN}`;
  const account = { bank_name: "BCA", account_number: `5550000${percent}`, account_holder: `QA Holder ${tag} ${RUN}` };
  await call("POST", `/admin/payments/${b.paymentId}/refund`, { token: SUPER, body: { percent, reason, refund_account: account } });
  rows.push({ refund: tag, reason, amount: PRICE * percent / 100, account_number: account.account_number, holder: account.account_holder });
}
// Refund WITHOUT account: admin cancels a confirmed booking (a traveller cancel would require the account).
const b = await paidBooking(SUPER, sc.id, "B");
const reasonB = `qa-B-${RUN}`;
await call("POST", `/bookings/${b.bookingId}/cancel`, { token: SUPER, body: { reason: reasonB, refund_percent: 100 } });
rows.push({ refund: "B", reason: reasonB, amount: PRICE, account_number: "(none)", holder: "(none)" });
console.log(`run ${RUN}`);
console.table(rows);
```

These are API calls to the LOCAL dev backend only. If a call fails midway, fix the cause and simply re-run: each run uses fresh unique rows.

## Steps (browser, `mcp__obscura__*`)

Wrap `window.fetch` with `browser_evaluate` (counter of calls per URL) before the steps that count requests; the network log is cumulative per page load.
Below, "A", "B", "C", "D" are the refunds of YOUR run (reason `qa-<tag>-<RUN>`); other rows may also be present.

| # | Action | Expected |
|---|--------|----------|
| 1 | Log in as `finance`, `/overview`, click the card "Refund perlu ditransfer" | Count is at least `4` (7 after the earlier QA runs); lands on `/refunds?status=pending`; heading "Pengembalian Dana"; filter "Status" shows "Menunggu transfer" |
| 2 | Navigate `/refunds` (no `status`) and `/refunds?status=bogus` | Filter shows "Menunggu transfer" (default and unknown values fall back to pending); `?status=completed` shows "Selesai"; `?status=` (empty) shows "Semua" |
| 3 | On `/refunds?status=pending` find your four rows in the table "Daftar refund" (use `per_page` paging if needed: "Berikutnya") | Row A: Alasan `qa-A-<RUN>`, "Rp 750.000", status "Menunggu transfer", Rekening `Ada`; C `Rp 450.000`, D `Rp 300.000` also `Ada`; B `Rp 1.500.000` with Rekening `Belum diisi`. The text `5550000` and `QA Holder` and `BCA` appear NOWHERE on the page (`browser_evaluate("document.body.innerText.includes('QA Holder')")` is `false`) |
| 4 | Count requests so far | Exactly one `GET /api/bff/admin/refunds?status=pending&page=1&per_page=20`; no polling afterwards (wait 35 s: still one) |
| 5 | Click "Detail" on refund A | Panel "Refund <id>" opens; section "Rekening tujuan" has only the button "Tampilkan rekening tujuan"; no new request; account text still absent |
| 6 | Click "Tampilkan rekening tujuan" | Bank BCA, Nomor rekening `555000050`, Atas nama `QA Holder A <RUN>` are shown; request count unchanged (reveal reads the fetched row); button "Sembunyikan" hides it again |
| 7 | Reveal A's account, then click "Detail" on C | A's account text disappears at once; C shows only the reveal button; revealing C shows `555000030` / `QA Holder C <RUN>` and nothing of A |
| 8 | Click "Detail" on B | "Traveller belum mengisi rekening tujuan refund." and NO "Nomor referensi transfer" field |
| 9 | `browser_reload` | Page reloads; account hidden again (nothing persisted); one more list request |
| 10 | Audit check via API: `GET /admin/audit-logs?action=admin.view_refund_accounts` (super_admin token) | One entry per list request made so far (steps 1-9), each with `metadata.count` = number of rows. This is expected backend behaviour (every listing is audited) |
| 11 | Panel of refund A: click "Tandai sudah ditransfer" with the field empty, then with spaces only | Alert "Nomor referensi wajib diisi."; no `POST .../complete` in the network log |
| 12 | Type 101 characters in "Nomor referensi transfer", submit | Alert "Nomor referensi maksimal 100 karakter."; no request |
| 13 | (If Obscura can set a file input) choose a `.txt` file in "Bukti transfer (opsional)"; then a file larger than 10 MB | Alerts "Tipe file tidak didukung. Gunakan JPG, PNG, WebP, atau PDF." / "Ukuran file maksimal 10 MB."; no `POST /api/bff/uploads/presign`. Otherwise covered by `refunds.test.tsx` |
| 14 | Refund A: type `QA-TRF-<RUN>` and double-click "Tandai sudah ditransfer" (no file) | Exactly one `POST /api/bff/admin/refunds/<id>/complete` with body `{"reference":"QA-TRF-<RUN>"}` -> 200; notice "Refund berhasil diselesaikan."; panel closed; list reloaded (A no longer in the pending list). With filter "Selesai": A shows status "Selesai", Detail shows "Referensi transfer" `QA-TRF-<RUN>`, no form. API check: refund `completed`, its payment `partially_refunded` with `refunded_amount` Rp 750.000 |
| 15 | Refund C: choose a PNG < 10 MB as proof, reference `QA-TRF-C-<RUN>`, submit | If S3 CORS allows the dashboard origin: presign POST (body `purpose=refund_proof`), a direct `PUT` to the `upload_url` host (`localhost:9000`, no cookies), then `complete` with `proof_file_key`; the completed refund's Detail shows "Tampilkan bukti transfer" -> link "Buka bukti transfer" (presigned URL, `rel=noopener`). If CORS is missing (expected locally): alert "Gagal mengunggah bukti ke penyimpanan ...", NO `complete` request; click "Hapus file bukti", submit again -> completes without proof. Record which case happened |
| 16 | Stale tab: open Detail of refund D in the browser, complete D through the API (`POST /admin/refunds/{id}/complete {"reference":"x"}`, super_admin token; the id is in the list response or the panel title), then submit the form in the browser | Alert "Refund ini sudah diproses." (`REFUND_NOT_PENDING`); no crash. Complete D through the API AFTER opening its panel and do not refetch the list in between (completing A or C refetches it) |
| 17 | Backend failure: `scripts/dev-backend.sh stop`, change the "Status" filter | Alert with "Server tidak dapat dihubungi. Coba lagi nanti." and "Coba lagi"; at most 2 requests (one retry) then none; restart the backend, click "Coba lagi": exactly one new request, table back |
| 18 | Log out, log in as `content` (no `refunds.write`), navigate `/refunds`, `/refunds/abc` | `/refunds` shows "Tidak punya akses"; no `/api/bff/admin/refunds` request. `/refunds/abc` has no route: a hard navigation is the 404 page for `content` AND `finance` (QA-C; a soft `router.push` shows the gate text) |
