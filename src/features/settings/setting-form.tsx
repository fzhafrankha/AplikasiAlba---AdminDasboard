"use client";

import { type ReactNode, useState } from "react";

import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/errors";
import { useSubmitOnce } from "@/lib/use-submit-once";

import type { Parsed } from "./validation";

type Message = { kind: "ok" | "error"; text: string };

// One independent setting: validation runs first (a failure sends nothing), then exactly one PUT.
// `prepare` returns the validated save action; the form owns only the status line and the busy state.
export function SettingForm({
  title,
  affects,
  canWrite,
  saveLabel,
  prepare,
  children,
}: {
  title: string;
  affects: string;
  canWrite: boolean;
  saveLabel: string;
  prepare: () => Parsed<() => Promise<void>>;
  children: ReactNode;
}): React.JSX.Element {
  const [message, setMessage] = useState<Message | null>(null);
  const { run, pending } = useSubmitOnce(async (save: () => Promise<void>): Promise<void> => {
    try {
      await save();
      setMessage({ kind: "ok", text: `${title} tersimpan.` });
    } catch (error) {
      setMessage({ kind: "error", text: errorMessage(error) });
    }
  });

  const submit = (event: React.FormEvent): void => {
    event.preventDefault();
    const prepared = prepare();
    if (!prepared.ok) {
      setMessage({ kind: "error", text: prepared.error });
      return;
    }
    setMessage(null);
    void run(prepared.value);
  };

  return (
    <form aria-label={title} onSubmit={submit} noValidate className="flex flex-col gap-3 rounded-lg border p-4">
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="text-sm text-muted-foreground">{affects}</p>
      <fieldset disabled={!canWrite} className="flex min-w-0 flex-col gap-3">
        {children}
      </fieldset>
      {message?.kind === "error" ? <p role="alert" className="text-sm text-destructive">{message.text}</p> : null}
      {message?.kind === "ok" ? <p role="status" className="text-sm text-primary">{message.text}</p> : null}
      {canWrite ? (
        <div>
          <Button type="submit" disabled={pending}>
            {saveLabel}
          </Button>
        </div>
      ) : null}
    </form>
  );
}
