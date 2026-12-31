/**
 * Feed cursor: `${createdAt}.${publicId}`.
 * The public feed orders by (created_at DESC, public_id DESC), so the cursor
 * never needs to expose the internal numeric id.
 */
export type Cursor = { createdAt: number; publicId: string };

const PUBLIC_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export function encodeCursor(cursor: Cursor): string {
  return `${cursor.createdAt}.${cursor.publicId}`;
}

export function decodeCursor(raw: string | null | undefined): Cursor | null {
  if (!raw) return null;
  const dot = raw.indexOf(".");
  if (dot <= 0 || dot === raw.length - 1) return null;
  const createdAtRaw = raw.slice(0, dot);
  const publicId = raw.slice(dot + 1);
  if (!/^\d+$/.test(createdAtRaw)) return null;
  const createdAt = Number(createdAtRaw);
  if (!Number.isSafeInteger(createdAt)) return null;
  if (!PUBLIC_ID_RE.test(publicId)) return null;
  return { createdAt, publicId };
}
