"use client";

import { type ReactNode, useRef, useState } from "react";

import { ErrorState } from "@/components/error-state";
import { Button } from "@/components/ui/button";
import { useSubmitOnce } from "@/lib/use-submit-once";

type View = { kind: "hidden" } | { kind: "shown"; content: ReactNode } | { kind: "error"; error: Error };

// Fetches only on click and keeps the result in component state alone: never in a module
// cache or react-query, so unmounting (or "Sembunyikan") drops it.
export function SensitiveReveal({
  label,
  load,
}: {
  label: string;
  load: () => Promise<ReactNode>;
}): React.JSX.Element {
  const [view, setView] = useState<View>({ kind: "hidden" });
  const generation = useRef(0);

  const { run, pending } = useSubmitOnce(async (): Promise<void> => {
    const mine = ++generation.current;
    try {
      const content = await load();
      if (mine === generation.current) setView({ kind: "shown", content });
    } catch (err) {
      if (mine === generation.current) {
        setView({ kind: "error", error: err instanceof Error ? err : new Error(String(err)) });
      }
    }
  });

  function hide(): void {
    generation.current++;
    setView({ kind: "hidden" });
  }

  if (pending) return <p className="text-sm text-muted-foreground">Memuat…</p>;
  if (view.kind === "shown") {
    return (
      <div className="flex flex-col items-start gap-2">
        <div>{view.content}</div>
        <Button type="button" variant="ghost" size="sm" onClick={hide}>
          Sembunyikan
        </Button>
      </div>
    );
  }
  if (view.kind === "error") return <ErrorState error={view.error} onRetry={() => void run()} />;
  return (
    <Button type="button" variant="outline" size="sm" onClick={() => void run()}>
      {label}
    </Button>
  );
}
