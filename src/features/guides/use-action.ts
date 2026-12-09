"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { errorMessage } from "@/lib/errors";
import { useSubmitOnce } from "@/lib/use-submit-once";

export type Action<A extends unknown[]> = {
  // true on success, false on failure, undefined when ignored (already running).
  run: (...a: A) => Promise<boolean | undefined>;
  pending: boolean;
  error: string | null;
};

// One mutation = one request: guarded by useSubmitOnce, never retried, backend reason via
// errorMessage, the given query keys invalidated after success, then onDone(message) for the page notice.
export function useAction<A extends unknown[], R>(
  fn: (...a: A) => Promise<R>,
  queryKeys: readonly (readonly unknown[])[],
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
      setError(errorMessage(err));
      return false;
    }
    await Promise.all(queryKeys.map((queryKey) => client.invalidateQueries({ queryKey })));
    onDone(done(result, ...a));
    return true;
  });
  return { run, pending, error };
}
