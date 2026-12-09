import { useSyncExternalStore } from "react";

const subscribe = (): (() => void) => () => undefined;

// False in server HTML and during hydration, true afterwards. Submit buttons stay disabled until
// then so a pre-hydration click can never trigger a native submit of a form holding secrets.
export function useHydrated(): boolean {
  return useSyncExternalStore(subscribe, () => true, () => false);
}
