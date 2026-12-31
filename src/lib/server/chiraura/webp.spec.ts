import { describe, expect, it } from "vite-plus/test";
import { inspectWebp } from "./webp";

const textEncoder = new TextEncoder();

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function u32(value: number): Uint8Array {
  return new Uint8Array([
    value & 0xff,
    (value >>> 8) & 0xff,
    (value >>> 16) & 0xff,
    (value >>> 24) & 0xff,
  ]);
}

function u24(value: number): Uint8Array {
  return new Uint8Array([value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff]);
}

function chunk(fourcc: string, payload: Uint8Array, size = payload.length): Uint8Array {
  const pad = payload.length & 1 ? new Uint8Array([0]) : new Uint8Array(0);
  return concat([textEncoder.encode(fourcc), u32(size), payload, pad]);
}

function webp(...chunks: Uint8Array[]): Uint8Array {
  const body = concat(chunks);
  return concat([
    textEncoder.encode("RIFF"),
    u32(body.length + 4),
    textEncoder.encode("WEBP"),
    body,
  ]);
}

function vp8(width: number, height: number): Uint8Array {
  const payload = new Uint8Array(10);
  payload[3] = 0x9d;
  payload[4] = 0x01;
  payload[5] = 0x2a;
  payload[6] = width & 0xff;
  payload[7] = (width >>> 8) & 0x3f;
  payload[8] = height & 0xff;
  payload[9] = (height >>> 8) & 0x3f;
  return chunk("VP8 ", payload);
}

function vp8l(width: number, height: number): Uint8Array {
  const bits = ((width - 1) & 0x3fff) | (((height - 1) & 0x3fff) << 14);
  const payload = concat([new Uint8Array([0x2f]), u32(bits)]);
  return chunk("VP8L", payload);
}

function vp8x(width: number, height: number, flags = 0): Uint8Array {
  const payload = concat([
    new Uint8Array([flags]),
    new Uint8Array(3),
    u24(width - 1),
    u24(height - 1),
  ]);
  return chunk("VP8X", payload);
}

describe("inspectWebp", () => {
  it("reads dimensions from a simple lossy file", () => {
    const result = inspectWebp(webp(vp8(800, 600)));
    expect(result).toEqual({ ok: true, info: { width: 800, height: 600, bytes: 30 } });
  });

  it("reads dimensions from a lossless file", () => {
    const result = inspectWebp(webp(vp8l(100, 50)));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.info.width).toBe(100);
      expect(result.info.height).toBe(50);
    }
  });

  it("accepts extended files with alpha", () => {
    const alpha = chunk("ALPH", new Uint8Array([0]));
    const result = inspectWebp(webp(vp8x(1000, 800, 0x10), alpha, vp8(1000, 800)));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.info.width).toBe(1000);
      expect(result.info.height).toBe(800);
    }
  });

  it("accepts files with an ICC profile (Chromium canvas output)", () => {
    const iccp = chunk("ICCP", new Uint8Array([1, 2, 3, 4]));
    const result = inspectWebp(webp(vp8x(1600, 800, 0x20), iccp, vp8(1600, 800)));
    expect(result.ok).toBe(true);
  });

  it("accepts alpha + ICC profile", () => {
    const iccp = chunk("ICCP", new Uint8Array([1, 2, 3, 4]));
    const alpha = chunk("ALPH", new Uint8Array([0]));
    const result = inspectWebp(webp(vp8x(100, 100, 0x30), iccp, alpha, vp8(100, 100)));
    expect(result.ok).toBe(true);
  });

  it("rejects EXIF chunks", () => {
    const exif = chunk("EXIF", new Uint8Array([1, 2, 3, 4]));
    const result = inspectWebp(webp(vp8x(100, 100), vp8(100, 100), exif));
    expect(result.ok).toBe(false);
  });

  it("rejects XMP chunks", () => {
    const xmp = chunk("XMP ", new Uint8Array([1, 2, 3, 4]));
    const result = inspectWebp(webp(vp8x(100, 100), vp8(100, 100), xmp));
    expect(result.ok).toBe(false);
  });

  it("rejects VP8X files flagged with EXIF/XMP/animation", () => {
    for (const flags of [0x08, 0x04, 0x02, 0x01, 0x40, 0x80]) {
      const result = inspectWebp(webp(vp8x(100, 100, flags), vp8(100, 100)));
      expect(result.ok).toBe(false);
    }
  });

  it("rejects trailing data", () => {
    const valid = webp(vp8(100, 100));
    const withTrailing = concat([valid, new Uint8Array([0])]);
    expect(inspectWebp(withTrailing).ok).toBe(false);
  });

  it("rejects mismatched canvas and frame sizes", () => {
    const result = inspectWebp(webp(vp8x(100, 100), vp8(200, 100)));
    expect(result.ok).toBe(false);
  });

  it("rejects multiple image chunks", () => {
    expect(inspectWebp(webp(vp8(100, 100), vp8(100, 100))).ok).toBe(false);
  });

  it("rejects non-WebP data and truncated buffers", () => {
    expect(inspectWebp(new Uint8Array(0)).ok).toBe(false);
    expect(inspectWebp(textEncoder.encode("GIF89a")).ok).toBe(false);
    const valid = webp(vp8(100, 100));
    expect(inspectWebp(valid.slice(0, valid.length - 1)).ok).toBe(false);
  });
});
