"use client";

import { ErrorState } from "@/components/error-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

import { useActivity } from "./queries";
import type { Activity } from "./schemas";

const ROWS: readonly { key: Exclude<keyof Activity, "window_hours">; label: string }[] = [
  { key: "new_users", label: "Pengguna baru" },
  { key: "new_bookings", label: "Booking baru" },
  { key: "payments_submitted", label: "Bukti bayar masuk" },
  { key: "payments_approved", label: "Pembayaran disetujui" },
  { key: "failed_logins", label: "Login gagal" },
  { key: "refund_token_reuse", label: "Pemakaian ulang refresh token" },
  { key: "ai_messages", label: "Pesan AI" },
  { key: "chat_messages", label: "Pesan chat" },
];

export function ActivityCard(): React.JSX.Element {
  const { data, error, refetch } = useActivity();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{data ? `Aktivitas ${data.window_hours} jam terakhir` : "Aktivitas sistem"}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {/* Data first: a failed poll keeps the last good numbers and shows a banner above them. */}
        {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
        {data ? (
          <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
            {ROWS.map(({ key, label }) => (
              <div key={key} className="flex items-baseline justify-between gap-3">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="font-medium tabular-nums">{data[key]}</dd>
              </div>
            ))}
          </dl>
        ) : error ? null : (
          <p role="status" className="text-sm text-muted-foreground">Memuat aktivitas…</p>
        )}
      </CardContent>
    </Card>
  );
}
