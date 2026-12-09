import { z } from "zod";

import { publicConfig } from "@/config/public";

import { ApiError, request } from "./api";

// Typed access to the BFF. Paths are relative to /api/bff/ (e.g. "admin/payments").
const BFF_PREFIX = "/api/bff/";
const BAD_SHAPE = "BAD_RESPONSE_SHAPE";
const BAD_SHAPE_STATUS = 502;
const BAD_SHAPE_MESSAGE = "Data dari server tidak sesuai format yang diharapkan.";

export type ListMeta = { page: number; per_page: number; total: number };
export type ListResult<T> = { items: T[]; meta: ListMeta };
export type QueryParams = Record<string, string | number | undefined>;

const metaSchema = z.object({ page: z.number(), per_page: z.number(), total: z.number() });

function badShape(details: unknown): ApiError {
  return new ApiError(BAD_SHAPE_STATUS, BAD_SHAPE, BAD_SHAPE_MESSAGE, details);
}

function bffUrl(path: string, query?: QueryParams): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  const qs = params.toString();
  return `${BFF_PREFIX}${path.replace(/^\/+/, "")}${qs ? `?${qs}` : ""}`;
}

async function readBody(res: Response): Promise<{ data: unknown; meta: unknown }> {
  const text = await res.text();
  if (text === "") return { data: undefined, meta: undefined }; // e.g. 204
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw badShape("not JSON");
  }
  if (typeof body !== "object" || body === null) throw badShape("not an object");
  const { data, meta } = body as { data?: unknown; meta?: unknown };
  return { data, meta };
}

function validate<T>(schema: z.ZodType<T>, data: unknown): T {
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw badShape(parsed.error.issues);
  return parsed.data;
}

// Integer in 1..maxPageSize; missing, empty or non-numeric falls back to the default page size.
function clampPerPage(raw: string | number | undefined): number {
  const n = raw === undefined || raw === "" ? Number.NaN : Number(raw);
  const wanted = Number.isFinite(n) ? Math.trunc(n) : publicConfig.pageSize;
  return Math.min(Math.max(wanted, 1), publicConfig.maxPageSize);
}

export async function apiGet<T>(path: string, schema: z.ZodType<T>): Promise<T> {
  const { data } = await readBody(await request(bffUrl(path)));
  return validate(schema, data);
}

// A Go nil slice marshals as `data: null`: null/undefined data is an empty list. Anything else
// that is not an array of `schema`, or a missing/invalid meta, is still BAD_RESPONSE_SHAPE.
export async function apiList<T>(
  path: string,
  schema: z.ZodType<T>,
  query?: QueryParams,
): Promise<ListResult<T>> {
  const perPage = clampPerPage(query?.per_page);
  const { data, meta } = await readBody(await request(bffUrl(path, { ...query, per_page: perPage })));
  return { items: validate(z.array(schema), data ?? []), meta: validate(metaSchema, meta) };
}

export async function apiSend<T>(
  method: "POST" | "PATCH" | "PUT" | "DELETE",
  path: string,
  body: unknown,
  schema: z.ZodType<T>,
): Promise<T> {
  const init: RequestInit =
    body === undefined
      ? { method }
      : { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
  const { data } = await readBody(await request(bffUrl(path), init));
  return validate(schema, data);
}
