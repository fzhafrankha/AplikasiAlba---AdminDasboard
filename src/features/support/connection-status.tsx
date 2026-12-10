import { Button } from "@/components/ui/button";
import { publicConfig } from "@/config/public";

import type { ChatSocketStatus } from "./use-chat-socket";

const MS_PER_SECOND = 1000;

export function ConnectionStatus({
  status,
  onReconnect,
}: {
  status: ChatSocketStatus;
  onReconnect: () => void;
}): React.JSX.Element {
  if (status === "open") return <span className="text-xs text-muted-foreground">Terhubung</span>;
  if (status === "unconfigured") {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm">
        <strong className="font-medium text-destructive">Chat realtime tidak dikonfigurasi</strong>
        <span className="text-muted-foreground">
          Alamat WebSocket (NEXT_PUBLIC_TREVORA_WS_URL) kosong, tidak valid, memakai ws: di halaman https:, atau menunjuk ke localhost. Daftar diperbarui tiap {publicConfig.pollIntervalMs / MS_PER_SECOND} detik.
        </span>
      </div>
    );
  }
  if (status === "connecting") return <span className="text-xs text-muted-foreground">Menyambungkan…</span>;
  return (
    <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm">
      <strong className="font-medium text-destructive">Koneksi terputus</strong>
      <span className="text-muted-foreground">
        Daftar diperbarui tiap {publicConfig.pollIntervalMs / MS_PER_SECOND} detik.
      </span>
      <Button type="button" variant="outline" size="sm" onClick={onReconnect}>
        Sambungkan ulang
      </Button>
    </div>
  );
}
