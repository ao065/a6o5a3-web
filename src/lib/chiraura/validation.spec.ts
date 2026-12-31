import { describe, expect, it } from "vite-plus/test";
import { decodeCursor, encodeCursor } from "./cursor";
import { linkify } from "./linkify";
import { BODY_MAX_LENGTH, normalizeBody, validatePostInput } from "./validation";

describe("normalizeBody", () => {
  it("converts CRLF and CR to LF without trimming", () => {
    expect(normalizeBody("a\r\nb\rc\n")).toBe("a\nb\nc\n");
  });
});

describe("validatePostInput", () => {
  it("defaults visibility to public", () => {
    const result = validatePostInput({ body: "hello", visibility: undefined });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.visibility).toBe("public");
  });

  it("accepts private visibility", () => {
    const result = validatePostInput({ body: "hello", visibility: "private" });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.visibility).toBe("private");
  });

  it("rejects unknown visibility", () => {
    const result = validatePostInput({ body: "hello", visibility: "secret" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.visibility).toBeDefined();
  });

  it("rejects empty and whitespace-only bodies", () => {
    for (const body of ["", "   \n\t"]) {
      const result = validatePostInput({ body, visibility: "public" });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors.body).toBeDefined();
    }
  });

  it("counts characters after CRLF normalization", () => {
    // 1000 characters with CRLF between every pair: raw CRLF length is 1999,
    // normalized length is 1000, well under the limit.
    const raw = Array.from({ length: 1000 }, () => "a").join("\r\n");
    const ok = validatePostInput({ body: raw, visibility: "public" });
    expect(ok.ok).toBe(true);

    const tooLong = "a".repeat(BODY_MAX_LENGTH + 1);
    const ng = validatePostInput({ body: tooLong, visibility: "public" });
    expect(ng.ok).toBe(false);
  });

  it("accepts exactly BODY_MAX_LENGTH characters", () => {
    const result = validatePostInput({ body: "a".repeat(BODY_MAX_LENGTH), visibility: "public" });
    expect(result.ok).toBe(true);
  });

  it("preserves surrounding whitespace", () => {
    const result = validatePostInput({ body: "  hello\n", visibility: "public" });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.body).toBe("  hello\n");
  });
});

describe("cursor", () => {
  it("round-trips", () => {
    const cursor = { createdAt: 1767225600000, publicId: "V1StGXR8_Z5jdHi6B-myT" };
    expect(decodeCursor(encodeCursor(cursor))).toEqual(cursor);
  });

  it("rejects malformed values", () => {
    for (const raw of [
      null,
      undefined,
      "",
      "abc",
      "123.",
      ".abc",
      "-1.abc",
      "1.5.2",
      "123.a b",
      "1e5.abc",
      "12.a/b",
    ]) {
      expect(decodeCursor(raw)).toBeNull();
    }
  });
});

describe("linkify", () => {
  it("keeps plain text as is", () => {
    expect(linkify("hello world")).toEqual([{ type: "text", value: "hello world" }]);
  });

  it("splits URLs out of text", () => {
    expect(linkify("see https://example.com/a?b=1 now")).toEqual([
      { type: "text", value: "see " },
      { type: "link", value: "https://example.com/a?b=1", href: "https://example.com/a?b=1" },
      { type: "text", value: " now" },
    ]);
  });

  it("trims trailing punctuation", () => {
    expect(linkify("https://example.com/x.")).toEqual([
      { type: "link", value: "https://example.com/x", href: "https://example.com/x" },
      { type: "text", value: "." },
    ]);
  });

  it("keeps balanced parentheses in the URL", () => {
    expect(linkify("(https://example.com/x_(y))")).toEqual([
      { type: "text", value: "(" },
      {
        type: "link",
        value: "https://example.com/x_(y)",
        href: "https://example.com/x_(y)",
      },
      { type: "text", value: ")" },
    ]);
  });

  it("does not link non-http schemes", () => {
    expect(linkify("javascript:alert(1) ftp://example.com")).toEqual([
      { type: "text", value: "javascript:alert(1) ftp://example.com" },
    ]);
  });
});
