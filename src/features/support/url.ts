import { PAGE_PARAM, ROOM_PARAM, UNANSWERED_PARAM, UUID_PATTERN } from "./constants";

type ParamsLike = { get(name: string): string | null; toString(): string };

export type SupportParams = { room: string; unanswered: boolean; page: number };

// URL -> state. A room id that is not a UUID is dropped (never forwarded into a request path).
export function parseParams(params: ParamsLike): SupportParams {
  const room = params.get(ROOM_PARAM) ?? "";
  const page = Number(params.get(PAGE_PARAM));
  return {
    room: UUID_PATTERN.test(room) ? room : "",
    unanswered: params.get(UNANSWERED_PARAM) === "true",
    page: Number.isInteger(page) && page >= 1 ? page : 1,
  };
}

// Applies changes to the current query string. "" / false / page 1 are defaults and are not written.
export function buildHref(pathname: string, params: ParamsLike, changes: Partial<SupportParams>): string {
  const next = new URLSearchParams(params.toString());
  const set = (key: string, value: string | undefined): void => {
    if (value === undefined) next.delete(key);
    else next.set(key, value);
  };
  if (changes.room !== undefined) set(ROOM_PARAM, changes.room === "" ? undefined : changes.room);
  if (changes.unanswered !== undefined) set(UNANSWERED_PARAM, changes.unanswered ? "true" : undefined);
  if (changes.page !== undefined) set(PAGE_PARAM, changes.page === 1 ? undefined : String(changes.page));
  const query = next.toString();
  return query === "" ? pathname : `${pathname}?${query}`;
}
