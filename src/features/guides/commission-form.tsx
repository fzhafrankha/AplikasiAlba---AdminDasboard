"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { COMMISSION_MAX, COMMISSION_MIN } from "./constants";
import { Feedback } from "./feedback";
import { formatPercent } from "./labels";
import { GUIDES_KEY, setCommission } from "./queries";
import type { Guide } from "./schemas";
import { useAction } from "./use-action";
import { parseCommission } from "./validation";

// Mount with key={guide.id + current rate} so the field follows the saved value.
export function CommissionForm({ guide, onDone }: { guide: Guide; onDone: (message: string) => void }): React.JSX.Element {
  const [text, setText] = useState(guide.commission_rate ?? "");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const action = useAction(
    (rate: number | null) => setCommission(guide.id, rate),
    [GUIDES_KEY],
    (_result, rate) => (rate === null ? `Komisi ${guide.name} dikembalikan ke default platform.` : `Komisi ${guide.name} menjadi ${formatPercent(String(rate))}.`),
    onDone,
  );

  async function save(): Promise<void> {
    const parsed = parseCommission(text);
    if (!parsed.ok) {
      setFieldError(parsed.message);
      return;
    }
    setFieldError(null);
    await action.run(parsed.value);
  }

  return (
    <section aria-label="Komisi tour guide" className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">Komisi</h3>
      <p className="text-sm">
        Komisi saat ini: {guide.commission_rate === null ? "default platform" : formatPercent(guide.commission_rate)}
      </p>
      <Label htmlFor={`commission-${guide.id}`}>Komisi (%)</Label>
      <Input
        id={`commission-${guide.id}`}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        placeholder={`${COMMISSION_MIN}-${COMMISSION_MAX}`}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setFieldError(null);
        }}
        className="sm:max-w-xs"
      />
      <p className="text-xs text-muted-foreground">
        Kosongkan untuk kembali ke komisi default platform. 0 berarti komisi 0%.
      </p>
      <p className="text-xs text-muted-foreground">Berlaku untuk bukti transfer yang dikirim setelahnya.</p>
      {fieldError ? (
        <p role="alert" className="text-sm text-destructive">
          {fieldError}
        </p>
      ) : null}
      <div>
        <Button type="button" size="sm" disabled={action.pending} onClick={() => void save()}>
          Simpan komisi
        </Button>
      </div>
      <Feedback error={action.error} notice={null} />
    </section>
  );
}
