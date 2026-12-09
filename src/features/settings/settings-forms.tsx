"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { saveCommission, saveCurrencies, saveHoldHours, saveRefundPolicy } from "./queries";
import type { Settings } from "./schemas";
import { SettingForm } from "./setting-form";
import { parseCommission, parseCurrencies, parseHoldHours, parseTiers, sortTierDrafts, toTierDrafts } from "./validation";

type FormProps<K extends keyof Settings> = { value: Settings[K]; canWrite: boolean };

function Field({ id, label, value, onChange, hint }: { id: string; label: string; value: string; onChange: (v: string) => void; hint?: string }): React.JSX.Element {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} />
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

// Each form seeds its draft once, from the loaded value: saving another setting never overwrites an unsaved edit here.
export function CommissionForm({ value, canWrite }: FormProps<"commission_rate_default">): React.JSX.Element {
  const client = useQueryClient();
  const [text, setText] = useState(value);
  return (
    <SettingForm
      title="Komisi default"
      affects="Berlaku untuk bukti transfer yang dikirim setelah perubahan; komisi yang sudah tercatat tidak berubah. Komisi khusus per guide tetap mengalahkan nilai ini."
      canWrite={canWrite}
      saveLabel="Simpan komisi"
      prepare={() => {
        const parsed = parseCommission(text);
        return parsed.ok ? { ok: true, value: () => saveCommission(client, parsed.value) } : parsed;
      }}
    >
      <Field id="setting-commission" label="Komisi default (%)" value={text} onChange={setText} />
    </SettingForm>
  );
}

export function RefundPolicyForm({ value, canWrite }: FormProps<"refund_policy">): React.JSX.Element {
  const client = useQueryClient();
  const [rows, setRows] = useState(() => toTierDrafts(value.tiers));
  const edit = (i: number, patch: Partial<(typeof rows)[number]>): void => setRows((r) => r.map((row, j) => (j === i ? { ...row, ...patch } : row)));
  return (
    <SettingForm
      title="Kebijakan refund"
      affects="Berlaku untuk pembatalan berikutnya: persen refund diambil dari tier dengan jam minimal terbesar yang masih terpenuhi oleh sisa jam sebelum keberangkatan. Wajib ada tier 0 jam."
      canWrite={canWrite}
      saveLabel="Simpan kebijakan refund"
      prepare={() => {
        const parsed = parseTiers(rows);
        if (!parsed.ok) return parsed;
        return {
          ok: true,
          value: async () => {
            await saveRefundPolicy(client, parsed.value);
            setRows(toTierDrafts(parsed.value));
          },
        };
      }}
    >
      {rows.map((row, i) => (
        <div key={i} className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
          <Field
            id={`tier-hours-${i}`}
            label={`Jam minimal tier ${i + 1}`}
            value={row.minHours}
            onChange={(minHours) => edit(i, { minHours })}
          />
          <Field id={`tier-percent-${i}`} label={`Persen refund tier ${i + 1}`} value={row.percent} onChange={(percent) => edit(i, { percent })} />
          {canWrite ? (
            <Button type="button" variant="outline" aria-label={`Hapus tier ${i + 1}`} onClick={() => setRows((r) => r.filter((_, j) => j !== i))}>
              Hapus
            </Button>
          ) : null}
        </div>
      ))}
      {canWrite ? (
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={() => setRows((r) => [...r, { minHours: "", percent: "" }])}>
            Tambah tier
          </Button>
          <Button type="button" variant="outline" onClick={() => setRows((r) => sortTierDrafts(r))}>
            Urutkan
          </Button>
        </div>
      ) : null}
    </SettingForm>
  );
}

export function CurrenciesForm({ value, canWrite }: FormProps<"supported_currencies">): React.JSX.Element {
  const client = useQueryClient();
  const [text, setText] = useState(value.join(", "));
  return (
    <SettingForm
      title="Mata uang"
      affects="Berlaku untuk pilihan mata uang guide saat membuat jadwal tur. Sebelum menambah mata uang, pastikan sudah ada minimal satu rekening bank platform yang aktif untuk mata uang itu; tanpa rekening, traveller tidak bisa membayar."
      canWrite={canWrite}
      saveLabel="Simpan mata uang"
      prepare={() => {
        const parsed = parseCurrencies(text);
        return parsed.ok ? { ok: true, value: () => saveCurrencies(client, parsed.value) } : parsed;
      }}
    >
      <Field id="setting-currencies" label="Mata uang yang didukung" value={text} onChange={setText} hint="Kode ISO 4217 tiga huruf kapital, dipisah koma. Maksimal 30." />
    </SettingForm>
  );
}

export function HoldHoursForm({ value, canWrite }: FormProps<"booking_hold_hours">): React.JSX.Element {
  const client = useQueryClient();
  const [text, setText] = useState(String(value));
  return (
    <SettingForm
      title="Lama penahanan booking"
      affects="Berlaku untuk booking baru: lama kursi ditahan untuk traveller sampai pembayaran diselesaikan. Booking yang sudah dibuat tidak berubah."
      canWrite={canWrite}
      saveLabel="Simpan lama penahanan"
      prepare={() => {
        const parsed = parseHoldHours(text);
        return parsed.ok ? { ok: true, value: () => saveHoldHours(client, parsed.value) } : parsed;
      }}
    >
      <Field id="setting-hold" label="Lama penahanan booking (jam)" value={text} onChange={setText} hint="1 sampai 72 jam." />
    </SettingForm>
  );
}
