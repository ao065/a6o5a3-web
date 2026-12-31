const ALLOWED_CHUNKS = new Set(["VP8 ", "VP8L", "VP8X", "ALPH", "ICCP"]);

export type WebpInfo = { width: number; height: number; bytes: number };
export type WebpInspection = { ok: true; info: WebpInfo } | { ok: false; reason: string };

const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u24 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8) | (b[o + 2] << 16);
const u32 = (b: Uint8Array, o: number) =>
  (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const ascii = (b: Uint8Array, o: number) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);

/**
 * Validates a WebP container without decoding pixels.
 * Rejects EXIF/XMP/unknown chunks and anything that is not a single
 * still image, so stripped-metadata files produced by canvas are accepted
 * and everything else (including files that still carry EXIF) is not.
 * ICC profiles are allowed because Chromium's canvas encoder emits one.
 */
export function inspectWebp(buffer: Uint8Array): WebpInspection {
  const fail = (reason: string): WebpInspection => ({ ok: false, reason });
  const len = buffer.byteLength;
  if (len < 20) return fail("ファイルが小さすぎます");
  if (ascii(buffer, 0) !== "RIFF" || ascii(buffer, 8) !== "WEBP")
    return fail("WebP形式ではありません");
  if (u32(buffer, 4) + 8 !== len) return fail("WebPコンテナのサイズが不正です");

  let offset = 12;
  let canvas: { width: number; height: number } | null = null;
  let frame: { width: number; height: number } | null = null;
  let hasAlphaChunk = false;
  let hasImage = false;

  while (offset < len) {
    if (offset + 8 > len) return fail("チャンクヘッダが壊れています");
    const fourcc = ascii(buffer, offset);
    const size = u32(buffer, offset + 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + size;
    if (dataEnd > len) return fail("チャンクが壊れています");
    if (!ALLOWED_CHUNKS.has(fourcc)) return fail(`許可されていないチャンクです: ${fourcc.trim()}`);

    if (fourcc === "VP8X") {
      if (size !== 10) return fail("VP8Xチャンクが不正です");
      if (canvas) return fail("VP8Xチャンクが複数あります");
      const flags = buffer[dataStart];
      // Alpha (0x10) and ICC (0x20) are acceptable: Chromium's canvas encoder
      // emits an ICCP chunk with the sRGB profile. EXIF (0x08), XMP (0x04),
      // animation (0x02) and reserved bits are rejected.
      if ((flags & ~0x30) !== 0)
        return fail("EXIF/XMPなどのメタデータまたはアニメーションを含んでいます");
      canvas = {
        width: 1 + u24(buffer, dataStart + 4),
        height: 1 + u24(buffer, dataStart + 7),
      };
    } else if (fourcc === "VP8 ") {
      if (hasImage) return fail("複数の画像チャンクを含んでいます");
      if (size < 10) return fail("VP8チャンクが不正です");
      if (
        buffer[dataStart + 3] !== 0x9d ||
        buffer[dataStart + 4] !== 0x01 ||
        buffer[dataStart + 5] !== 0x2a
      ) {
        return fail("VP8フレームが不正です");
      }
      frame = {
        width: u16(buffer, dataStart + 6) & 0x3fff,
        height: u16(buffer, dataStart + 8) & 0x3fff,
      };
      hasImage = true;
    } else if (fourcc === "VP8L") {
      if (hasImage) return fail("複数の画像チャンクを含んでいます");
      if (size < 5 || buffer[dataStart] !== 0x2f) return fail("VP8Lチャンクが不正です");
      const bits = u32(buffer, dataStart + 1);
      frame = {
        width: (bits & 0x3fff) + 1,
        height: ((bits >>> 14) & 0x3fff) + 1,
      };
      hasImage = true;
    } else if (fourcc === "ALPH") {
      hasAlphaChunk = true;
    }

    if (size & 1) {
      if (dataEnd >= len || buffer[dataEnd] !== 0) return fail("パディングが不正です");
    }
    offset = dataEnd + (size & 1);
  }

  if (offset !== len) return fail("末尾に余分なデータがあります");
  if (!hasImage) return fail("画像データがありません");
  if (hasAlphaChunk && !canvas) return fail("ALPHチャンクの配置が不正です");
  if (canvas && frame && (canvas.width !== frame.width || canvas.height !== frame.height)) {
    return fail("キャンバスサイズが一致しません");
  }
  const dims = canvas ?? frame;
  if (!dims || dims.width < 1 || dims.height < 1) return fail("画像サイズを取得できません");
  return { ok: true, info: { width: dims.width, height: dims.height, bytes: len } };
}
