# Frozen foundation (Phase 1, tag `phase-1`)

Phase 1 (Tasks 1-7) passed QA in Task 8: gates clean, auth and overview scenarios passed in a real browser against a production build and
against the Workers preview. The shared paths below are frozen. Area agents (Phase 2 onwards) must not edit them.

## Frozen paths

- `src/config/**` (public/server config, BFF allowlist)
- `src/lib/**` (api client, errors, money, permissions, query client, refresh, `useSubmitOnce`, utils)
- `src/components/**` (ui primitives, `DataTable`, `Money`, `SensitiveReveal`, `RequirePermission`, error/forbidden/skeleton, shell)
- `src/components/shell/**` and `src/app/(dashboard)/layout*` (shell, area gate, forbidden page)
- `src/server/**` (BFF forward, session cookies)
- `src/app/api/**` (auth routes, BFF catch-all)
- `src/features/registry.ts` (area list, permission map, `resolveArea`)
- `src/features/auth/**` (login and TOTP flow)

A shared change is requested through the orchestrator (say what and why); it is made once, in one commit, after which every area agent rebases.

## Rules for area agents

1. Touch only `src/features/<area>/**`, `src/app/(dashboard)/<area>/**` and `e2e/<area>.md` (plus the area's own manifest and tests inside those folders).
2. Query keys: `["admin", "<area>", ...]`.
3. Data before error: render data that is already loaded even when a refetch failed; show the error state only when there is no data.
4. `DataTable` needs a `rowKey` (a stable record id, never the index).
5. `SensitiveReveal` needs a `resetKey` / record-bound key so a revealed value never carries over to another record.
6. Every mutation goes through `useSubmitOnce` (no double submit).
7. All money is rendered with `<Money>` (per-currency, never summed across currencies).
8. Sub-gating inside a page (buttons, tabs) uses `RequirePermission`; the area gate in the layout already guards the whole area.
9. Do not run `npm run build`, `npm run preview` or `next dev` while another agent may be running them (they share `.next`, `.open-next` and port 3000/8787). Use `npm run typecheck`, `npm run lint` and `npx vitest run` for your own checks.
10. Commit only your own paths.

## QA notes for area e2e (learned in Task 8)

- Obscura does not hydrate `next dev`: run browser e2e against `next start` (production build) or `npm run preview`. See `docs/obscura-findings.md`.
- `/payments/<id>`-style nested routes did not exist at freeze time; each area e2e must check that a role without access gets "Tidak punya akses" there.
- MFA budget per admin: 5 verify attempts per 5 minutes (failures count), no code reuse within 90 s.
