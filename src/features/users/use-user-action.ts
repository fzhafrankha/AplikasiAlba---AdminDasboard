"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { errorMessage } from "@/lib/errors";
import { useSubmitOnce } from "@/lib/use-submit-once";

import { USERS_KEY } from "./queries";

export type UserAction<A extends unknown[]> = {
  // Resolves true on success, false on failure, undefined when ignored (already running).
  run: (...a: A) => Promise<boolean | undefined>;
  pending: boolean;
  error: string | null;
  notice: string | null;
};

// One mutation = one request: guarded by useSubmitOnce, never retried, backend reason shown via
// errorMessage, and the users queries (list, detail, activity) are refreshed after success.
export function useUserAction<A extends unknown[]>(
  fn: (...a: A) => Promise<unknown>,
  doneMessage: string | ((...a: A) => string),
): UserAction<A> {
  const client = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const { run, pending } = useSubmitOnce(async (...a: A): Promise<boolean> => {
    setError(null);
    setNotice(null);
    try {
      await fn(...a);
    } catch (err) {
      setError(errorMessage(err));
      return false;
    }
    setNotice(typeof doneMessage === "function" ? doneMessage(...a) : doneMessage);
    await client.invalidateQueries({ queryKey: USERS_KEY });
    return true;
  });
  return { run, pending, error, notice };
}
