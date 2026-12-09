"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { useSubmitOnce } from "@/lib/use-submit-once";

import { type Audience, type AudienceDraft, type AudienceKind, buildAudience, EMPTY_AUDIENCE, ID_FIELD_LABELS } from "./audience";
import { AMBIGUOUS_SEND_MESSAGE, AUDIENCE_ROLES, BODY_MAX_LENGTH, HTTP_SERVER_ERROR, TITLE_MAX_LENGTH } from "./constants";
import { BROADCASTS_KEY, createBroadcast, previewAudience } from "./queries";

const KIND_LABELS: Readonly<Record<AudienceKind, string>> = {
  roles: "Peran pengguna",
  trip_country: "Traveller dengan trip ke negara",
  schedule_participants: "Peserta jadwal tur",
  destination_guides: "Guide pada destinasi",
};
const ROLE_LABELS = { traveller: "Traveller", tour_guide: "Tour guide" } as const;
const KINDS = Object.keys(KIND_LABELS) as AudienceKind[];

// Counted in runes like the backend (Go validator), not UTF-16 units: an emoji is one character.
const countChars = (s: string): number => [...s].length;

type Preview = { snapshot: string; count: number };
// Exactly what the confirm dialog shows and what a confirmed send posts.
type Outgoing = { title: string; body: string; audience: Audience; count: number };

function Counter({ id, value, max, label }: { id: string; value: string; max: number; label: string }): React.JSX.Element {
  const length = countChars(value.trim());
  return (
    <div className="flex flex-col gap-1">
      <span id={id} className={`text-xs ${length > max ? "text-destructive" : "text-muted-foreground"}`}>
        {length}/{max}
      </span>
      {length > max ? <p role="alert" className="text-xs text-destructive">{label} maksimal {max} karakter.</p> : null}
    </div>
  );
}

// The backend has no idempotency key: after a network error or a 5xx the first POST may already be queued.
function isAmbiguous(error: unknown): boolean {
  return !(error instanceof ApiError) || error.status >= HTTP_SERVER_ERROR;
}

export function BroadcastForm({ onSent }: { onSent: () => void }): React.JSX.Element {
  const client = useQueryClient();
  const batalRef = useRef<HTMLButtonElement>(null);
  const kirimRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const [draft, setDraft] = useState<AudienceDraft>(EMPTY_AUDIENCE);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [outgoing, setOutgoing] = useState<Outgoing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const built = buildAudience(draft);
  // The preview is only valid for the exact audience + text it was computed for.
  const snapshot = JSON.stringify({ audience: built.ok ? built.value : null, title: title.trim(), body: body.trim() });
  const previewCount = preview?.snapshot === snapshot ? preview.count : null;
  const titleLength = countChars(title.trim());
  const bodyLength = countChars(body.trim());
  const textValid = titleLength >= 1 && titleLength <= TITLE_MAX_LENGTH && bodyLength >= 1 && bodyLength <= BODY_MAX_LENGTH;
  const canSend = built.ok && textValid && previewCount !== null && previewCount > 0;

  const previewRun = useSubmitOnce(async (): Promise<void> => {
    setNotice(null);
    if (!built.ok) {
      setError(built.error);
      return;
    }
    setError(null);
    const forSnapshot = snapshot; // captured now: a slow answer must not validate a later edit
    try {
      setPreview({ snapshot: forSnapshot, count: await previewAudience(built.value) });
    } catch (e) {
      setError(errorMessage(e));
    }
  });

  const dialogOpen = outgoing !== null;
  // Focus moves into the dialog when it opens (the disabled "Kirim" would drop it on <body>) and back on close.
  useEffect(() => {
    if (dialogOpen) batalRef.current?.focus();
    else if (wasOpen.current) kirimRef.current?.focus();
    wasOpen.current = dialogOpen;
  }, [dialogOpen]);

  const sendRun = useSubmitOnce(async (message: Outgoing): Promise<void> => {
    try {
      await createBroadcast({ title: message.title, body: message.body, audience: message.audience });
      setNotice("Broadcast masuk antrean dan akan dikirim dalam sekitar 1 menit.");
      setTitle("");
      setBody("");
      setPreview(null); // the next send needs a fresh preview
      onSent(); // back to the unfiltered first page so the new row is visible and polling starts
      void client.invalidateQueries({ queryKey: BROADCASTS_KEY });
    } catch (e) {
      if (isAmbiguous(e)) {
        // It may be queued already: no resend from this preview, and the history shows the truth.
        setPreview(null);
        void client.invalidateQueries({ queryKey: BROADCASTS_KEY });
        setError(`${AMBIGUOUS_SEND_MESSAGE} ${errorMessage(e)}`);
      } else {
        setError(errorMessage(e));
      }
    } finally {
      setOutgoing(null);
    }
  });

  const openConfirm = (): void => {
    if (!canSend || !built.ok || previewCount === null) return;
    setError(null);
    setNotice(null);
    setOutgoing({ title: title.trim(), body: body.trim(), audience: built.value, count: previewCount });
  };

  const setKind = (kind: AudienceKind): void => setDraft((d) => ({ ...d, kind, id: "" }));

  return (
    <form onSubmit={(e) => e.preventDefault()} aria-label="Buat broadcast" noValidate className="flex flex-col gap-4 rounded-lg border p-4">
      <h2 className="text-base font-semibold">Buat broadcast</h2>
      <fieldset disabled={outgoing !== null} className="flex min-w-0 flex-col gap-4">
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium">Penerima (pilih satu jenis)</legend>
          {KINDS.map((kind) => (
            <label key={kind} className="flex items-center gap-2 text-sm">
              <input type="radio" name="audience-kind" checked={draft.kind === kind} onChange={() => setKind(kind)} />
              {KIND_LABELS[kind]}
            </label>
          ))}
          {draft.kind === "roles" ? (
            <div className="flex gap-4 pl-6">
              {AUDIENCE_ROLES.map((role) => (
                <label key={role} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={draft.roles[role]}
                    onChange={(e) => setDraft((d) => ({ ...d, roles: { ...d.roles, [role]: e.target.checked } }))}
                  />
                  {ROLE_LABELS[role]}
                </label>
              ))}
            </div>
          ) : (
            <div className="flex flex-col gap-1.5 pl-6 sm:max-w-md">
              <Label htmlFor="audience-id">{ID_FIELD_LABELS[draft.kind]}</Label>
              <Input id="audience-id" value={draft.id} onChange={(e) => setDraft((d) => ({ ...d, id: e.target.value }))} />
            </div>
          )}
        </fieldset>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" disabled={previewRun.pending} onClick={() => void previewRun.run()}>
            Hitung penerima
          </Button>
          {previewCount !== null ? <span role="status" className="text-sm font-medium">Penerima: {previewCount}</span> : null}
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="broadcast-title">Judul</Label>
          <Input id="broadcast-title" value={title} aria-describedby="title-count" onChange={(e) => setTitle(e.target.value)} />
          <Counter id="title-count" value={title} max={TITLE_MAX_LENGTH} label="Judul" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="broadcast-body">Isi pesan</Label>
          <textarea
            id="broadcast-body"
            rows={4}
            value={body}
            aria-describedby="body-count"
            onChange={(e) => setBody(e.target.value)}
            className="min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
          />
          <Counter id="body-count" value={body} max={BODY_MAX_LENGTH} label="Isi pesan" />
          <p className="text-xs text-muted-foreground">Teks biasa. Tidak ada format atau HTML.</p>
        </div>
      </fieldset>

      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      {notice ? <p role="status" className="text-sm text-primary">{notice}</p> : null}

      <div>
        <Button ref={kirimRef} type="button" disabled={!canSend || outgoing !== null} onClick={openConfirm}>
          Kirim
        </Button>
        {previewCount === null ? <p className="mt-1 text-xs text-muted-foreground">Hitung penerima dulu untuk target dan teks ini sebelum mengirim.</p> : null}
      </div>

      {outgoing ? (
        <div
          role="alertdialog"
          aria-labelledby="confirm-title"
          aria-describedby="confirm-desc"
          onKeyDown={(e) => {
            if (e.key === "Escape" && !sendRun.pending) setOutgoing(null);
          }}
          className="flex flex-col gap-3 rounded-lg border border-primary/40 bg-primary/5 p-4"
        >
          <p id="confirm-title" className="font-medium">Kirim ke {outgoing.count} penerima?</p>
          <div id="confirm-desc" className="flex flex-col gap-1 text-sm">
            <p className="text-muted-foreground">Pesan tidak dapat ditarik setelah dikirim.</p>
            <p className="break-words font-medium">{outgoing.title}</p>
            <p className="break-words whitespace-pre-wrap">{outgoing.body}</p>
          </div>
          <div className="flex gap-2">
            <Button type="button" disabled={sendRun.pending} onClick={() => void sendRun.run(outgoing)}>
              Ya, kirim
            </Button>
            <Button ref={batalRef} type="button" variant="outline" disabled={sendRun.pending} onClick={() => setOutgoing(null)}>
              Batal
            </Button>
          </div>
        </div>
      ) : null}
    </form>
  );
}
