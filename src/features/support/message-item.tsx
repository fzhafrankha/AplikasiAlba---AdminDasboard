import { formatDateTime } from "./format";
import { isHttpUrl } from "./messages";
import type { Message } from "./schemas";

const ATTACHMENT_LABELS: Readonly<Record<string, string>> = {
  image: "Buka lampiran gambar",
  document: "Buka lampiran dokumen",
};

// Everything here is a React text node: message content is never interpreted as HTML or auto-linked.
// Attachment urls are presigned and private: shown only as an href, never logged.
function Body({ message }: { message: Message }): React.JSX.Element {
  const label = ATTACHMENT_LABELS[message.type];
  if (label) {
    if (message.file_url && isHttpUrl(message.file_url)) {
      return (
        <a href={message.file_url} target="_blank" rel="noopener noreferrer" className="text-sm underline underline-offset-4">
          {label}
        </a>
      );
    }
    return <p className="text-sm text-muted-foreground">Lampiran tidak tersedia</p>;
  }
  if (message.type === "text") {
    return <p className="text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{message.content ?? ""}</p>;
  }
  if (message.type === "location") {
    const { lat, lng, label: place } = message.metadata ?? {};
    return (
      <p className="text-sm [overflow-wrap:anywhere]">
        Lokasi dibagikan: {String(lat ?? "?")}, {String(lng ?? "?")}
        {typeof place === "string" && place !== "" ? ` (${place})` : ""}
      </p>
    );
  }
  if (message.type === "booking_reference") {
    return <p className="text-sm [overflow-wrap:anywhere]">Referensi booking: {String(message.metadata?.booking_id ?? "?")}</p>;
  }
  return <p className="text-sm text-muted-foreground">Jenis pesan tidak didukung.</p>;
}

export function MessageItem({ message, sender, mine }: { message: Message; sender: string; mine: boolean }): React.JSX.Element {
  return (
    <li className={`flex min-w-0 max-w-[85%] flex-col gap-0.5 rounded-lg border px-3 py-2 ${mine ? "self-end bg-primary/10" : "self-start bg-muted/40"}`}>
      <p className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
        <span>{sender}</span>
        <span>{formatDateTime(message.created_at)}</span>
      </p>
      <Body message={message} />
    </li>
  );
}
