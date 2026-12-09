"use client";

import { useState } from "react";

import { TEXT_PREVIEW_LENGTH } from "./constants";

// Plain text only (React escapes it). Long text is cut by characters (not UTF-16 halves) with an expand control.
export function TruncatedText({ text }: { text: string }): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const chars = Array.from(text);
  const long = chars.length > TEXT_PREVIEW_LENGTH;
  return (
    <span className="break-all whitespace-pre-wrap">
      {long && !open ? `${chars.slice(0, TEXT_PREVIEW_LENGTH).join("")}…` : text}
      {long ? (
        <>
          {" "}
          <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="text-xs text-primary underline">
            {open ? "Ringkas" : "Tampilkan semua"}
          </button>
        </>
      ) : null}
    </span>
  );
}
