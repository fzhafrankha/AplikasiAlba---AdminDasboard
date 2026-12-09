import type { DocumentFile } from "./schemas";

const SAFE_URL = /^https?:\/\//i;

// Only rendered after an explicit reveal. Images use <img> (no-referrer so the presigned url is
// not leaked); everything else (PDF, unknown) is a link opening in a new tab. Never an iframe/embed.
export function DocumentFileView({ file, fallbackType }: { file: DocumentFile; fallbackType: string | null | undefined }): React.JSX.Element {
  if (!SAFE_URL.test(file.file_url)) {
    return <p className="text-sm">Tautan dokumen tidak dapat ditampilkan.</p>;
  }
  const isImage = (file.content_type ?? fallbackType ?? "").toLowerCase().startsWith("image/");
  return (
    <div className="flex flex-col items-start gap-2">
      {isImage ? (
        // eslint-disable-next-line @next/next/no-img-element -- presigned storage url, not optimizable
        <img src={file.file_url} alt="Pratinjau dokumen" referrerPolicy="no-referrer" className="max-h-96 max-w-full rounded border" />
      ) : null}
      <a href={file.file_url} target="_blank" rel="noopener noreferrer" className="text-sm text-primary underline">
        Buka dokumen (tautan sementara)
      </a>
    </div>
  );
}
