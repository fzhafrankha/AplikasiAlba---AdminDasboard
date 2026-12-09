// Reads a web stream into one buffer, giving up (and cancelling the stream) as soon as more than
// `maxBytes` have arrived. Returns null when the limit was exceeded. Never buffers past the limit
// by more than one chunk, whatever content-length claims.
export async function readLimited(
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number,
): Promise<Uint8Array<ArrayBuffer> | null> {
  if (body === null) return new Uint8Array(0);
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

// True when a declared content-length (if any, and parseable) already exceeds the limit.
export function declaredLengthExceeds(headers: Headers, maxBytes: number): boolean {
  const raw = headers.get("content-length");
  if (raw === null) return false;
  const length = Number(raw);
  return Number.isFinite(length) && length > maxBytes;
}
