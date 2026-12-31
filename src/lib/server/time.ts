/**
 * Server-only date helpers. Temporal runs in Workers (compat date >= 2026-12-01)
 * and Node 26, but not in older browsers, so formatted strings are produced
 * here and passed to components via load().
 */
const TIME_ZONE = "Asia/Tokyo";

const pad2 = (value: number) => String(value).padStart(2, "0");

export function nowMs(): number {
  return Temporal.Now.instant().epochMilliseconds;
}

/** Zoned date-time used for display and validation on the server. */
export function zonedDateTime(epochMs: number, timeZone = TIME_ZONE): Temporal.ZonedDateTime {
  return Temporal.Instant.fromEpochMilliseconds(epochMs).toZonedDateTimeISO(timeZone);
}

export function formatDateTime(epochMs: number): string {
  const zdt = zonedDateTime(epochMs);
  return `${zdt.year}年${zdt.month}月${zdt.day}日 ${pad2(zdt.hour)}:${pad2(zdt.minute)}`;
}

export function formatDate(epochMs: number): string {
  const zdt = zonedDateTime(epochMs);
  return `${zdt.year}年${zdt.month}月${zdt.day}日`;
}

/** Machine-readable value for <time datetime>. */
export function formatIso(epochMs: number): string {
  return Temporal.Instant.fromEpochMilliseconds(epochMs).toString();
}
