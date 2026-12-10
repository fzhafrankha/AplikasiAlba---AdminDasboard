# E2E: platform bank accounts

Target, accounts and MFA budget: same as `e2e/payments.md` (production build on :3000 or `npm run preview`; `.seed/state.json`; `e2e/auth.md`).
Roles: `finance` (has `bank_accounts.write`), `support` (does not). Seed data: one active IDR account BCA 1234567890 a.n. PT Trevora Test (`.seed/state.json` `bankAccountId`), already referenced by the seeded payment.

| # | Action | Expected |
|---|--------|----------|
| 1 | Log in as `finance`, open "Rekening Bank" (`/bank-accounts`) | Heading "Rekening Bank"; table caption "Daftar rekening bank platform", 1 row: BCA, 1234567890, PT Trevora Test, IDR, 0, "Aktif" |
| 2 | Click "Tambah rekening", leave fields empty (or `B` / `12` / currency `ID`), "Simpan" | Alerts: "Nama bank minimal 2 karakter.", "Nomor rekening minimal 4 karakter.", "Nama pemilik rekening minimal 2 karakter.", "Mata uang harus 3 huruf kapital (contoh: IDR)."; no `POST /api/bff/admin/bank-accounts` |
| 3 | Fill bank `Wise`, number `9876 5432 10`, holder `PT Trevora USD`, currency typed as `usd` | The currency field shows `USD` (auto uppercase); the currency input offers the supported currencies (from `GET /api/bff/admin/settings`, e.g. IDR, USD) |
| 4 | Install a fetch counter, **double click** "Simpan" | Exactly one `POST /api/bff/admin/bank-accounts`, body has `account_number":"9876543210"` (spaces removed), `currency":"USD"`; message "Rekening ditambahkan."; a second row Wise / 9876543210 / USD appears after IDR (ordered by currency, display order) |
| 5 | If USD is not a supported currency in this DB: expected alert "Mata uang tidak didukung." and no new row | (Supported currencies come from `PUT /admin/settings/supported-currencies`; the settings area manages them) |
| 6 | "Ubah" on Wise, change holder to `PT Trevora USD 2`; the "Mata uang" field is disabled | "Simpan": one `PATCH /api/bff/admin/bank-accounts/<id>` with body exactly `{"account_holder":"PT Trevora USD 2"}`; message "Rekening diperbarui." |
| 7 | "Ubah" on Wise, change nothing, "Simpan" | "Tidak ada perubahan."; no request |
| 8 | "Nonaktifkan" on Wise | One PATCH `{"is_active":false}`; message "Rekening dinonaktifkan."; row shows "Nonaktif"; button now says "Aktifkan" |
| 8a | (QA-C, added) "Nonaktifkan" on any ACTIVE account | Confirmation (alertdialog) naming bank, number and currency: "Nonaktifkan rekening <bank> <number> (<CUR>)? ..."; NO PATCH until "Ya, nonaktifkan rekening"; "Batal" sends nothing; double click on "Ya" = exactly ONE `PATCH {"is_active":false}`. "Aktifkan" has NO confirmation: one click = one `PATCH {"is_active":true}` |
| 9 | "Hapus" on Wise, then "Batal" | Confirmation box "Konfirmasi hapus rekening" closes; no DELETE |
| 10 | "Hapus" on Wise, "Ya, hapus rekening" | One `DELETE`; response `{deleted:true}`; Wise was never used by a payment, so after the refetch the row is gone and the message is "Rekening dihapus." |
| 11 | "Hapus" on BCA (used by the seeded payment), confirm | `DELETE` answers `{deleted:true}` but the backend only deactivates: after the refetch BCA is still listed as "Nonaktif" and the message says it was already used by payments so it is "dinonaktifkan" ("tidak dihapus") |
| 12 | "Aktifkan" on BCA | PATCH `{"is_active":true}`; "Rekening diaktifkan."; restores the seed fixture |
| 13 | Clear cookies, log in as `support`, navigate `/bank-accounts` | "Tidak punya akses"; no `/api/bff/admin/bank-accounts` request; "Rekening Bank" absent from the sidebar |
