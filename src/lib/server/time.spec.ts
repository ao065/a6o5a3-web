import { describe, expect, it } from "vite-plus/test";
import { formatDateTime, formatIso, nowMs, zonedDateTime } from "./time";

describe("server time helpers (Temporal)", () => {
  it("formats epoch 0 in Asia/Tokyo", () => {
    expect(zonedDateTime(0).hour).toBe(9);
    expect(formatDateTime(0)).toContain("1970");
    expect(formatDateTime(0)).toContain("09:00");
    expect(formatIso(0)).toBe("1970-01-01T00:00:00Z");
  });

  it("handles a date across the UTC day boundary", () => {
    const epochMs = 1767225600000; // 2026-01-01T00:00:00Z -> 09:00 JST
    const zdt = zonedDateTime(epochMs);
    expect(zdt.year).toBe(2026);
    expect(zdt.month).toBe(1);
    expect(zdt.day).toBe(1);
    expect(zdt.hour).toBe(9);
  });

  it("nowMs agrees with Date.now", () => {
    const before = Date.now();
    const now = nowMs();
    const after = Date.now();
    expect(now).toBeGreaterThanOrEqual(before);
    expect(now).toBeLessThanOrEqual(after);
  });
});
