"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { errorMessage } from "@/lib/errors";
import { useSubmitOnce } from "@/lib/use-submit-once";

import { AttachmentError, messageTypeFor, uploadAttachment, validateAttachment } from "./attachment";
import { ATTACHMENT_ACCEPT, MAX_TEXT_LENGTH } from "./constants";
import { sendMessage } from "./queries";
import type { Message } from "./schemas";

const FIELD_CLASS =
  "w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export function Composer({ roomId, onSent }: { roomId: string; onSent: (message: Message) => void }): React.JSX.Element {
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const clearFile = (): void => {
    setFile(null);
    if (fileInput.current) fileInput.current.value = "";
  };

  const { run, pending } = useSubmitOnce(async (): Promise<void> => {
    const body = text.trim();
    if (body === "" && !file) return setError("Tulis pesan atau pilih lampiran.");
    if ([...body].length > MAX_TEXT_LENGTH) return setError(`Pesan maksimal ${MAX_TEXT_LENGTH} karakter.`);
    setError(null);
    try {
      if (file) {
        const content = await uploadAttachment(file);
        const sent = await sendMessage(roomId, { type: messageTypeFor(file), content });
        clearFile();
        onSent(sent);
      }
      if (body !== "") {
        const sent = await sendMessage(roomId, { type: "text", content: body });
        setText("");
        onSent(sent);
      }
    } catch (err) {
      setError(err instanceof AttachmentError ? err.message : errorMessage(err));
    }
  });

  const choose = (picked: File | null): void => {
    const invalid = picked ? validateAttachment(picked) : null;
    setError(invalid);
    if (invalid) return clearFile();
    setFile(picked);
  };

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void run();
      }}
    >
      <Label htmlFor="support-message">Pesan</Label>
      <textarea id="support-message" rows={3} className={FIELD_CLASS} disabled={pending} value={text} onChange={(e) => setText(e.target.value)} />
      <Label htmlFor="support-attachment">Lampiran</Label>
      <div className="flex flex-wrap items-center gap-2">
        <input
          id="support-attachment"
          ref={fileInput}
          type="file"
          disabled={pending}
          accept={ATTACHMENT_ACCEPT}
          className="min-w-0 max-w-full text-sm"
          onChange={(e) => choose(e.target.files?.[0] ?? null)}
        />
        {file ? (
          <span className="flex min-w-0 items-center gap-2 text-sm">
            <span className="[overflow-wrap:anywhere]">{file.name}</span>
            <Button type="button" variant="ghost" size="sm" onClick={clearFile}>
              Hapus lampiran
            </Button>
          </span>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div>
        <Button type="submit" disabled={pending}>
          Kirim
        </Button>
      </div>
    </form>
  );
}
