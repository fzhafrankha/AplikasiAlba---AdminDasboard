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
