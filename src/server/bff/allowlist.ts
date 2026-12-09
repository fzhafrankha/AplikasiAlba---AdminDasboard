import { getServerConfig } from "@/config/server";

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

// Returns the canonical relative path, or null when the input is suspicious.
// Decodes exactly once; anything still encoded afterwards (double encoding) is rejected.
export function normalizePath(path: string): string | null {
  if (CONTROL_CHARS.test(path)) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return null;
  }
  if (CONTROL_CHARS.test(decoded) || /[%\\]/.test(decoded)) return null;
  const segments = decoded.split("/");
  if (segments.some((segment) => segment === "" || segment === "." || segment === "..")) {
    return null;
  }
  return decoded;
}

export function isAllowed(method: string, path: string): boolean {
  const normalized = normalizePath(path);
  if (normalized === null) return false;
  const upper = method.toUpperCase();
  return getServerConfig().bffAllowlist.some(
    (rule) => rule.method === upper && rule.pattern.test(normalized),
  );
}
