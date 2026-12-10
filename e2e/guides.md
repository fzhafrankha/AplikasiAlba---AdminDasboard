# E2E: tour guides (`/guides`)

Target, accounts, TOTP, Obscura prerequisite and the MFA budget (5 attempts per 5 minutes per admin, a code is not reusable within 90 s): see `e2e/auth.md`.
Run against a production build (`next start -p 3000`) or `npm run preview`; Obscura does not hydrate `next dev`. Never paste secrets from `.seed/state.json` into reports.
Browser users: `ops` (`guides.read` + `guides.verify`), `finance` (`guides.read` + `guides.commission`), `support` (`guides.read` only), `content` (no guides access).

Backend facts the UI is built around:
- `GET /admin/tourguides` (list) has NO email, KYC documents, decrypted bank account, `verified_at` or `verified_by`. It has name, rating, `verification_status`, `verification_note`, `bank_account_masked`, `commission_rate` (null = platform default).
- `GET /admin/tourguides/{id}` returns email + presigned KYC URLs (10 min) + the DECRYPTED bank account + `verified_at`/`verified_by`, and the backend audits EVERY call as `admin.view_guide_kyc`. The UI calls it only when "Tampilkan dokumen KYC dan rekening" is clicked.
- `PATCH .../verify` and `PATCH .../commission` answer with that same full view, so the backend also writes an `admin.view_guide_kyc` audit entry for each of them (side effect, not avoidable from the UI). The UI discards everything but the status.

## Data setup (once per run): 4 throwaway guides

The seed has ONE guide (Alex Tanaka, `verified`) and no pending one. No step below modifies a pre-existing row: every write targets guides created by this script.
Save the script as a file outside the repo (e.g. the scratchpad), run `node <file>` from the repo root with the backend and seed up. It logs in as `super_admin` ONCE (1 of the 5 MFA attempts) and reuses that session for every admin call.
It prints `RUN` and a table of four guides (names carry the RUN tag so you can find them in the list):

| Tag | Name | State | Used for |
|-----|------|-------|----------|
| P1 | `QA Guide P1 <RUN>` | `pending` (KYC submitted, account `5550001111`) | reject scenario |
| P2 | `QA Guide P2 <RUN>` | `pending` (account `5550001112`) | verify scenario |
| U | `QA Guide U <RUN>` | `unsubmitted` | disabled buttons |
| V | `QA Guide V <RUN>` | `verified` (account `5550001113`), default commission | commission scenario (finance) |

Endpoints used (checked against the backend handlers): `POST /admin/users`, `POST /auth/login`, `GET /me`, `PATCH /me/tourguide-profile`, `POST /me/tourguide-profile/verification`, `POST /uploads/presign` (+ direct PUT), `PATCH /admin/tourguides/{id}/verify`.

```js
// Run from the AplikasiAlbaAdminDash repo root: node <this file>.  LOCAL dev backend only.
// Reads .seed/state.json (super_admin login only) and only CREATES new rows.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const { totp } = await import(pathToFileURL(resolve("scripts/totp.mjs")).href);
const API = process.env.TREVORA_API_BASE_URL ?? "http://localhost:8080/api/v1";
const state = JSON.parse(readFileSync(".seed/state.json", "utf8"));
const RUN = Date.now().toString(36); // unique per run: emails and names carry it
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

// status: "unsubmitted" | "pending" | "verified". Account number is unique per guide (last 4 digits show in the masked column).
async function newGuide(SUPER, tag, status, accountNumber) {
  const g = await newUser(SUPER, "tour_guide", `guide-${tag.toLowerCase()}`, `QA Guide ${tag} ${RUN}`);
  const me = await call("GET", "/me", { token: g.token });
  if (status !== "unsubmitted") {
    await call("PATCH", "/me/tourguide-profile", { token: g.token, body: { bio: "QA throwaway guide", experience_years: 3, languages: ["en", "id"], currency: "IDR" } });
    await call("POST", "/me/tourguide-profile/verification", {
      token: g.token,
      body: { documents: [{ type: "id_card", file_key: await upload(g.token, "guide_kyc") }], bank_account: { bank_name: "Mandiri", account_number: accountNumber, account_holder: g.name } },
    });
  }
  if (status === "verified") {
    await call("PATCH", `/admin/tourguides/${me.profile.id}/verify`, { token: SUPER, body: { verification_status: "verified" } });
  }
  return { ...g, profileId: me.profile.id };
}

const SUPER = await superToken();
const rows = [];
for (const [tag, st, account] of [["P1", "pending", "5550001111"], ["P2", "pending", "5550001112"], ["U", "unsubmitted", ""], ["V", "verified", "5550001113"]]) {
  const g = await newGuide(SUPER, tag, st, account);
  rows.push({ tag, name: g.name, state: st, account: account || "(none)", email: g.email });
}
console.log(`run ${RUN}`);
console.table(rows);
```

If a call fails midway, fix the cause and simply re-run: each run uses fresh unique rows.

## Steps (browser, `mcp__obscura__*`)

Wrap `window.fetch` with `browser_evaluate` (counter of calls per URL) before the steps that count requests. Other pending guides may be in the list: find your rows by the `<RUN>` tag in their name (use "Berikutnya" if needed).

| # | Action | Expected |
|---|--------|----------|
| 1 | Log in as `ops`, `/overview`, click the guides queue card | Count is at least 2; lands on `/guides?verification_status=pending`; heading "Tour Guide"; filter "Status verifikasi" = "Menunggu review"; table "Daftar tour guide" lists `QA Guide P1 <RUN>` and `QA Guide P2 <RUN>` |
| 2 | Navigate `/guides` (no param), `/guides?verification_status=bogus`, `/guides?verification_status=` | First two: "Menunggu review"; the empty value: "Semua" (all guides incl. Alex Tanaka `Terverifikasi`, U `Belum mengajukan`, V `Terverifikasi`) |
| 3 | On `/guides?verification_status=pending` read page text and network log | Exactly one `GET /api/bff/admin/tourguides?verification_status=pending&page=1&per_page=20`; NO request to `/api/bff/admin/tourguides/<id>`; text `5550001111`, `5550001112`, `qa.guide-p1.<RUN>@trevora.test` appear nowhere (`document.body.innerText.includes(...)` false); column Rekening shows only the masked `Mandiri ******1111 a.n. QA Guide P1 <RUN>` |
| 4 | Click "Detail" on P1 | Panel titled "QA Guide P1 <RUN>" (the guide name) with status "Menunggu review", rating, "Komisi" = "Default platform", masked account, button "Tampilkan dokumen KYC dan rekening", helper "Buka dokumen KYC di atas dan periksa sebelum memutuskan."; still no request to `/admin/tourguides/<id>` |
| 5 | Click "Tampilkan dokumen KYC dan rekening" | One `GET /api/bff/admin/tourguides/<id>`; shows email, a link "Buka dokumen Kartu identitas (tautan sementara)" (`target=_blank`, `rel` has `noopener`), Bank Mandiri / 5550001111 / `QA Guide P1 <RUN>`; "Sembunyikan" hides it again. API check: `GET /admin/audit-logs?action=admin.view_guide_kyc` has one new entry |
| 6 | Reveal P1, then click "Detail" on P2 | P1's email/bank text disappears at once; P2's panel shows only the reveal button (revealing it shows `5550001112` and nothing of P1) |
| 7 | `browser_reload` | Page reloads; nothing revealed; no cached KYC |
| 8 | P1 panel (as `ops`): click "Tolak" with the note empty, then with spaces only | Alert "Catatan wajib diisi saat menolak verifikasi."; no dialog; no `PATCH` in the network log |
| 9 | Type `KTP buram` in "Catatan", click "Tolak" | Dialog "Tolak verifikasi tour guide ini?"; "Batal" closes it with no request |
| 10 | Click "Tolak" again, double-click "Ya, tolak" | Exactly one `PATCH /api/bff/admin/tourguides/<id>/verify` body `{"verification_status":"rejected","note":"KTP buram"}`; notice "Verifikasi QA Guide P1 <RUN> ditolak."; row gone from the pending list; the overview queue count drops by 1 when you go back to `/overview` (the overview query is invalidated). API check: guide `rejected`, `verification_note` "KTP buram" |
| 11 | P2: click "Verifikasi", double-click "Ya, verifikasi" | Exactly one `PATCH .../verify` body `{"verification_status":"verified","note":""}`; notice "... berhasil diverifikasi (<date>)."; in "Semua" P2 is "Terverifikasi"; its revealed KYC shows "Diverifikasi" date and "Diverifikasi oleh (ID)" (the ops admin id). No bank/KYC text left on the page after the notice |
| 12 | Filter "Belum mengajukan", open U | Buttons "Verifikasi" and "Tolak" are disabled; text "Tour guide belum mengajukan dokumen verifikasi ..." |
| 13 | (API only; QA-B ran it with the super_admin token) `PATCH /admin/tourguides/<U profile id>/verify {"verification_status":"verified"}` with the super_admin token | `422 VERIFICATION_NOT_SUBMITTED`; the UI maps this code to "Tour guide belum mengajukan dokumen verifikasi." and also disables the buttons for `unsubmitted` rows |
| 14 | Log out; log in as `finance`, `/guides?verification_status=`, Detail on V | No "Verifikasi"/"Tolak" buttons and no "Catatan" field; section "Komisi" (below the KYC block) shows "Komisi saat ini: default platform", field "Komisi (%)" empty, helpers "Kosongkan untuk kembali ke komisi default platform. 0 berarti komisi 0%." and "Berlaku untuk bukti transfer yang dikirim setelahnya." |
| 15 | Enter `101`, then `-1`, `abc`, `1,234`, save each | Alert each time (range / 2 decimals); no `PATCH .../commission` in the network log |
| 16 | Enter `0`, double-click "Simpan komisi" | Exactly one `PATCH .../commission` body `{"commission_rate":0}`; notice "Komisi QA Guide V <RUN> menjadi 0%."; list column Komisi shows `0%` (NOT "Default"); "Komisi saat ini: 0%" |
| 17 | Enter `12,5`, save | Body `{"commission_rate":12.5}`; shows `12,5%` |
| 18 | Clear the field (empty), save | Body `{"commission_rate":null}`; notice "... dikembalikan ke default platform."; "Komisi saat ini: default platform" (V is throwaway, nothing to restore) |
| 19 | Log out; log in as `support`, Detail on any guide | Summary and the KYC reveal button only; no verify and no commission controls |
| 20 | Log out; log in as `content`; navigate `/guides` and `/guides/abc` | `/guides`: "Tidak punya akses", no `/api/bff/admin/tourguides` request. There is no nested guide route, so `/guides/abc` is the 404 page for EVERY role (also `content` and `ops`; the gate only exists on `/guides`) |
| 21 | (Not run by the wave QA agents: stopping the backend is forbidden for them; run by hand.) Backend failure: `scripts/dev-backend.sh stop`, change the filter | Alert "Server tidak dapat dihubungi. Coba lagi nanti." with "Coba lagi"; at most 2 requests (one retry) then none; restart, click "Coba lagi": exactly one new request, table back |
