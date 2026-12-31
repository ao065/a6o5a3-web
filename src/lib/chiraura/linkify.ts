export type TextPart =
  | { type: "text"; value: string }
  | { type: "link"; value: string; href: string };

const URL_RE = /https?:\/\/[^\s<>"']+/g;
const TRAILING_PUNCTUATION = new Set([
  ".",
  ",",
  ";",
  ":",
  "!",
  "?",
  '"',
  "'",
  "]",
  "}",
  "、",
  "。",
]);

function trimTrailing(url: string): string {
  let end = url.length;
  while (end > 0) {
    const ch = url[end - 1];
    if (TRAILING_PUNCTUATION.has(ch)) {
      end--;
      continue;
    }
    if (ch === ")") {
      const opens = url.slice(0, end).split("(").length - 1;
      const closes = url.slice(0, end).split(")").length - 1;
      if (closes > opens) {
        end--;
        continue;
      }
    }
    break;
  }
  return url.slice(0, end);
}

/**
 * Splits plain text into text and http(s) URL parts.
 * The result is rendered element by element (never through {@html}),
 * so the original text stays escaped by Svelte.
 */
export function linkify(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let lastIndex = 0;
  for (const match of text.matchAll(URL_RE)) {
    const start = match.index;
    const raw = match[0];
    const url = trimTrailing(raw);
    if (!url || url.length <= "https://".length) continue;
    if (start > lastIndex) parts.push({ type: "text", value: text.slice(lastIndex, start) });
    parts.push({ type: "link", value: url, href: url });
    lastIndex = start + url.length;
  }
  if (lastIndex < text.length) parts.push({ type: "text", value: text.slice(lastIndex) });
  return parts;
}
