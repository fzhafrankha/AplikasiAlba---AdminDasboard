"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { BroadcastForm } from "./broadcast-form";
import { BroadcastList } from "./broadcast-list";
import { FIRST_PAGE } from "./constants";
import { parseStatus } from "./schemas";

export function BroadcastsPage(): React.JSX.Element {
  const searchParams = useSearchParams();
  const [status, setStatus] = useState(() => parseStatus(searchParams.get("status")));
  const [page, setPage] = useState(FIRST_PAGE);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-xl font-semibold">Broadcast</h1>
      <p className="text-sm text-muted-foreground">
        Pengumuman dikirim sebagai notifikasi dan push ke pengguna aktif. Batas 10 broadcast per jam per admin. Penerima dihitung ulang saat dikirim, jadi jumlah akhir bisa berbeda dari hasil hitung.
      </p>
      <BroadcastForm
        onSent={() => {
          setStatus("");
          setPage(FIRST_PAGE);
        }}
      />
      <BroadcastList
        status={status}
        page={page}
        onStatus={(s) => {
          setStatus(s);
          setPage(FIRST_PAGE);
        }}
        onPage={setPage}
      />
    </div>
  );
}
