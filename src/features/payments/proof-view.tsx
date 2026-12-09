"use client";

import { useState } from "react";

// The presigned URL lives only in this element's props. Transfer proofs can be a PDF (the upload
// purpose allows application/pdf), which an <img> cannot show, hence the link fallback.
export function ProofView({ url }: { url: string }): React.JSX.Element {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <a href={url} target="_blank" rel="noopener noreferrer" className="text-primary underline-offset-4 hover:underline">
        Buka berkas bukti transfer
      </a>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- presigned storage URL, not an optimizable static asset
    <img
      src={url}
      alt="Bukti transfer"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="max-h-[32rem] w-auto max-w-full rounded-lg border"
    />
  );
}
