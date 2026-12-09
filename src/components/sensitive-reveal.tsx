"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";

import { ErrorState } from "@/components/error-state";
import { Button } from "@/components/ui/button";

type View =
  | { kind: "hidden" }
  | { kind: "loading" }
  | { kind: "shown"; content: ReactNode }
  | { kind: "error"; error: Error };

const HIDDEN: View = { kind: "hidden" };

// Fetches only on click and keeps the result in component state alone: never in a module
// cache or react-query, so unmounting (or "Sembunyikan") drops it.
// Inside a list or a master-detail panel, pass `resetKey` = the stable record id (and prefer
// key={recordId} on the row): when it changes, shown data is discarded and an in-flight load is
// ignored, so one record's data can never appear next to another.
export function SensitiveReveal({
  label,
  load,
  resetKey,
}: {
  label: string;
  load: () => Promise<ReactNode>;
  resetKey?: string | number;
}): React.JSX.Element {
  const [view, setView] = useState<View>(HIDDEN);
  const [seenKey, setSeenKey] = useState(resetKey);
  const current = useRef(0); // id of the load whose result may still be shown; 0 = none

  // Adjust state during render (React's pattern for resetting on a prop change): no frame ever
  // shows the previous record's data.
  if (seenKey !== resetKey) {
    setSeenKey(resetKey);
    setView(HIDDEN);
  }
  useEffect(() => {
    current.current = 0; // invalidates a load started for the previous resetKey
  }, [resetKey]);

  const nextId = useRef(0);
  async function reveal(): Promise<void> {
    if (current.current !== 0) return; // a load for this record is already running
    const mine = ++nextId.current;
    current.current = mine;
    setView({ kind: "loading" });
    try {
      const content = await load();
      if (current.current === mine) setView({ kind: "shown", content });
    } catch (err) {
      if (current.current === mine) {
        setView({ kind: "error", error: err instanceof Error ? err : new Error(String(err)) });
      }
    } finally {
      if (current.current === mine) current.current = 0;
    }
  }

  if (view.kind === "loading") return <p className="text-sm text-muted-foreground">Memuat…</p>;
  if (view.kind === "shown") {
    return (
      <div className="flex flex-col items-start gap-2">
        <div>{view.content}</div>
        <Button type="button" variant="ghost" size="sm" onClick={() => setView(HIDDEN)}>
          Sembunyikan
        </Button>
      </div>
    );
  }
  if (view.kind === "error") return <ErrorState error={view.error} onRetry={() => void reveal()} />;
  return (
    <Button type="button" variant="outline" size="sm" onClick={() => void reveal()}>
      {label}
    </Button>
  );
}
