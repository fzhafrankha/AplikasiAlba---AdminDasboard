"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { errorMessage } from "@/lib/errors";
import { useSubmitOnce } from "@/lib/use-submit-once";

import { UserFacingError } from "./user-facing-error";

export type Action<A extends unknown[]> = {
  // true on success, false on failure, undefined when ignored (already running).
  run: (...a: A) => Promise<boolean | undefined>;
  pending: boolean;
  error: string | null;
};

// One save/delete = one pass through useSubmitOnce (a double click is ignored), never retried.
// A failure shows the backend reason (or the client-side message) and the area's queries are
// refreshed only after success, then onDone(message) reports to the page.
export function useAction<A extends unknown[], R>(
  fn: (...a: A) => Promise<R>,
  queryKey: readonly unknown[],
  done: (result: R, ...a: A) => string,
  onDone: (message: string) => void,
): Action<A> {
  const client = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const { run, pending } = useSubmitOnce(async (...a: A): Promise<boolean> => {
    setError(null);
    let result: R;
    try {
      result = await fn(...a);
    } catch (err) {
      setError(err instanceof UserFacingError ? err.message : errorMessage(err));
      return false;
    }
    await client.invalidateQueries({ queryKey });
    onDone(done(result, ...a));
    return true;
  });
  return { run, pending, error };
}
