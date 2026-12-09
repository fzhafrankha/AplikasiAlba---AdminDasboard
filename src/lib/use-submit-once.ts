import { useCallback, useEffect, useRef, useState } from "react";

// Wraps an async action so a second call while one is running is ignored (resolves undefined).
// A ref guards the window before React re-renders; `pending` is for disabling buttons.
// A rejection propagates to the caller of run() and still resets pending.
export function useSubmitOnce<A extends unknown[], R>(
  fn: (...a: A) => Promise<R>,
): { run: (...a: A) => Promise<R | undefined>; pending: boolean } {
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const latest = useRef(fn);
  useEffect(() => {
    latest.current = fn;
  });

  const run = useCallback(async (...a: A): Promise<R | undefined> => {
    if (busy.current) return undefined;
    busy.current = true;
    setPending(true);
    try {
      return await latest.current(...a);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }, []);

  return { run, pending };
}
