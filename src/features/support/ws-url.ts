// Same pattern as the catalog photo base (catalog/photo-upload.ts photoBaseProblem), kept local so
// the support area does not import from another area.
const LOCAL_HOSTS: readonly string[] = ["localhost", "127.0.0.1", "[::1]", "::1"];

// Fail closed: a missing/invalid WebSocket base, `ws:` on an `https:` page (mixed content), or a
// localhost base on a deployed page must never reach a ticket request (each attempt spends a
// single-use ticket). `page` is the admin page's own location. Returns a reason or null.
export function wsBaseProblem(base: string, page: { hostname: string; protocol: string }): string | null {
  let url: URL;
  try {
    url = new URL(base);
  } catch {
    return "invalid";
  }
  if (url.protocol !== "wss:" && url.protocol !== "ws:") return "scheme";
  if (url.protocol === "ws:" && page.protocol === "https:") return "mixed-content";
  if (LOCAL_HOSTS.includes(url.hostname) && !LOCAL_HOSTS.includes(page.hostname)) return "localhost";
  return null;
}
