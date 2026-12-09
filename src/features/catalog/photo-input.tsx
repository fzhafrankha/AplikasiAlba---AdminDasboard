"use client";

import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

import { PHOTO_ALLOWED_TYPES } from "./constants";
import { validatePhotoFile } from "./photo-upload";

// Picks ONE photo to upload when the form is saved (the upload is part of the save, so a form that is
// cancelled leaves nothing behind). Type and size are checked on pick; a bad file is not kept.
// `existing` are photo URLs already on the record; `onRemoveExisting` is given only where removal is possible.
export function PhotoInput({
  label,
  file,
  onFile,
  existing,
  onRemoveExisting,
}: {
  label: string;
  file: File | null;
  onFile: (file: File | null) => void;
  existing: readonly string[];
  onRemoveExisting?: (url: string) => void;
}): React.JSX.Element {
  const inputId = useId();
  const [problem, setProblem] = useState<string | null>(null);
  // Bumped to remount the file input, so choosing the same file again fires a change.
  const [inputKey, setInputKey] = useState(0);
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={inputId}>{label}</Label>
      {existing.length > 0 ? (
        <ul className="flex flex-wrap gap-3">
          {existing.map((url) => (
            <li key={url} className="flex flex-col items-start gap-1 text-xs">
              {/* eslint-disable-next-line @next/next/no-img-element -- admin-curated public URL, not a build-time asset */}
              <img src={url} alt="Foto saat ini" referrerPolicy="no-referrer" className="h-20 w-28 rounded border object-cover" />
              {onRemoveExisting ? (
                <Button type="button" variant="outline" size="xs" onClick={() => onRemoveExisting(url)}>
                  Hapus foto ini
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      <input
        key={inputKey}
        id={inputId}
        type="file"
        accept={PHOTO_ALLOWED_TYPES.join(",")}
        onChange={(e) => {
          const picked = e.target.files?.[0] ?? null;
          const invalid = picked ? validatePhotoFile(picked) : null;
          setProblem(invalid);
          if (invalid) e.target.value = "";
          onFile(invalid ? null : picked);
        }}
        className="text-sm"
      />
      <p className="text-xs text-muted-foreground">JPG, PNG, atau WebP, maksimal 5 MB. Foto diunggah saat Anda menyimpan; tanpa foto data tetap bisa disimpan.</p>
      {problem ? (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      ) : null}
      {file ? (
        <p className="text-xs">
          Foto baru dipilih. Ia akan diunggah saat menyimpan.{" "}
          <button type="button" className="text-primary underline" onClick={() => {
              onFile(null);
              setInputKey((k) => k + 1);
            }}>
            Batalkan foto baru
          </button>
        </p>
      ) : null}
    </div>
  );
}
