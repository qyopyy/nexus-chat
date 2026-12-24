/**
 * Pure chat-markup parser + composer editing helpers (no React, no DOM).
 *
 * Message text is stored as plain-text markup source and rendered at display
 * time by `FormattedText` (src/lib/chatFormat.tsx), which turns the token /
 * block tree built here into React elements. User text only ever travels as
 * string children of React elements — it is never injected as HTML — and the
 * only hrefs the parser can produce come from http(s) URLs (bare autolinks or
 * `[label](https://…)`), so there is no path for `javascript:` / `data:` /
 * raw-HTML injection through a message.
 *
 * Supported inline syntax:
 *   **bold**  *italic*  __underline__  ~~strike~~  `code`  ||spoiler||
 *   [label](https://link)   bare https:// links (autolinked)
 *   {c:#hex|name}colored{/c}   {rainbow}…{/rainbow}   {ghost}…{/ghost}
 *   {v:30}vanishes 30s after send{/v}   (also {v:5m} {v:1h})
 *   <:name:uuid> custom emoji (Nexus internal form)
 *
 * Supported block syntax (see parseBlocks):
 *   ```lang … ``` fenced code blocks (content is verbatim, never re-parsed)
 *   > quoted line  (consecutive lines merge; >>> quotes the rest)
 */

import { URL_RE } from "./unfurl.ts";

export const NAMED: Record<string, string> = {
  red: "#ef4444",
  orange: "#f97316",
  amber: "#f59e0b",
  yellow: "#eab308",
  lime: "#84cc16",
  green: "#22c55e",
  teal: "#14b8a6",
  cyan: "#06b6d4",
  blue: "#3b82f6",
  indigo: "#6366f1",
  violet: "#8b5cf6",
  purple: "#a855f7",
  pink: "#ff4da6",
  rose: "#f43f5e",
  white: "#f8fafc",
  gray: "#94a3b8",
  grey: "#94a3b8",
};

export function parseVanishSecs(token: string): number | null {
  const m = /^(\d+)(s|m|h|d)?$/i.exec(token.trim());
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n <= 0) return null;
  const u = (m[2] || "s").toLowerCase();
  if (u === "m") return n * 60;
  if (u === "h") return n * 3600;
  if (u === "d") return n * 86400;
  return n;
}

// ---------------------------------------------------------------------------
// Inline tokens

export type Token =
  | { t: "text"; v: string }
  | { t: "bold" | "italic" | "under" | "strike" | "spoiler" | "code" | "rainbow" | "ghost"; kids: Token[] }
  | { t: "color"; color: string; kids: Token[] }
  | { t: "vanish"; secs: number; kids: Token[] }
  | { t: "link"; href: string }
  | { t: "mdlink"; href: string; kids: Token[] }
  | { t: "emoji"; id: string; name: string; big?: boolean };

// Capture groups: 1 spoiler · 2 code · 3 bold · 4 under · 5 strike · 6 italic ·
// 7 mdlink label · 8 mdlink href · 9 color raw · 10 color kids · 11 rainbow ·
// 12 ghost · 13 vanish token · 14 vanish kids · 15 emoji name · 16 emoji id.
// The mdlink href is restricted to http(s) and tolerates one level of
// balanced parentheses; anything else (javascript:, data:, //, ftp:) simply
// never matches and stays literal text.
const INLINE_RE =
  /\|\|(.+?)\|\||`([^`]+)`|\*\*(.+?)\*\*|__(.+?)__|~~(.+?)~~|\*(.+?)\*|(?<!!)\[([^\]\n]+)\]\((https?:\/\/[^\s()]+(?:\([^\s)]*\)[^\s()]*)*)\)|\{c:([#\w]+)\}([\s\S]*?)\{\/c\}|\{rainbow\}([\s\S]*?)\{\/rainbow\}|\{ghost\}([\s\S]*?)\{\/ghost\}|\{v:([^}]+)\}([\s\S]*?)\{\/v\}|<a?:([a-z0-9_]{2,32}):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})>/g;

export function tokenize(input: string): Token[] {
  const out: Token[] = [];
  let last = 0;
  const re = new RegExp(INLINE_RE.source, "g");
  let m: RegExpExecArray | null;
  while ((m = re.exec(input))) {
    if (m.index > last) out.push(...linkSplit(input.slice(last, m.index)));
    if (m[1] != null) out.push({ t: "spoiler", kids: tokenize(m[1]) });
    else if (m[2] != null) out.push({ t: "code", kids: [{ t: "text", v: m[2] }] });
    else if (m[3] != null) out.push({ t: "bold", kids: tokenize(m[3]) });
    else if (m[4] != null) out.push({ t: "under", kids: tokenize(m[4]) });
    else if (m[5] != null) out.push({ t: "strike", kids: tokenize(m[5]) });
    else if (m[6] != null) out.push({ t: "italic", kids: tokenize(m[6]) });
    else if (m[7] != null && m[8] != null) out.push({ t: "mdlink", href: m[8], kids: tokenize(m[7]) });
    else if (m[9] != null) {
      const raw = m[9].toLowerCase();
      const color = raw.startsWith("#") ? raw : NAMED[raw] || "#94a3b8";
      out.push({ t: "color", color, kids: tokenize(m[10] ?? "") });
    } else if (m[11] != null) out.push({ t: "rainbow", kids: tokenize(m[11]) });
    else if (m[12] != null) out.push({ t: "ghost", kids: tokenize(m[12]) });
    else if (m[13] != null) {
      const secs = parseVanishSecs(m[13]) ?? 30;
      out.push({ t: "vanish", secs, kids: tokenize(m[14] ?? "") });
    } else if (m[15] != null && m[16] != null) out.push({ t: "emoji", name: m[15], id: m[16] });
    last = m.index + m[0].length;
  }
  if (last < input.length) out.push(...linkSplit(input.slice(last)));
  return out;
}

function linkSplit(text: string): Token[] {
  const parts = text.split(URL_RE);
  const out: Token[] = [];
  for (let i = 0; i < parts.length; i++) {
    if (!parts[i]) continue;
    if (i % 2 === 1) out.push({ t: "link", href: parts[i] });
    else out.push({ t: "text", v: parts[i] });
  }
  return out;
}

/** True when every href anywhere in the token tree is http(s). Defense-in-depth
 *  assertion used by the tests — the parser already only produces those. */
export function hrefsAreSafe(tokens: Token[]): boolean {
  for (const tok of tokens) {
    if (tok.t === "link" || tok.t === "mdlink") {
      if (!/^https?:\/\//i.test(tok.href)) return false;
      if (/[\s<"']/.test(tok.href)) return false;
    }
    if ("kids" in tok && !hrefsAreSafe(tok.kids)) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Blocks: fenced code + quotes split a message into block-level pieces.
// Everything else stays one "flow" run and goes through the inline tokenizer,
// so pre-existing multi-line spans (colors, vanish, …) keep working.

export type Block =
  | { t: "flow"; text: string }
  | { t: "codeblock"; code: string; lang: string }
  | { t: "quote"; text: string };

const FENCE_OPEN = /^```([A-Za-z0-9#+.-]*)\s*$/;
const FENCE_CLOSE = /^```\s*$/;
const QUOTE_LINE = /^>\s?(.*)$/;
const QUOTE_REST = /^>>>\s?(.*)$/;

export function parseBlocks(input: string): Block[] {
  const lines = input.split("\n");
  const blocks: Block[] = [];
  let flow: string[] = [];
  const flushFlow = () => {
    if (flow.length) blocks.push({ t: "flow", text: flow.join("\n") });
    flow = [];
  };
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const fence = FENCE_OPEN.exec(line);
    if (fence) {
      flushFlow();
      const body: string[] = [];
      i++;
      while (i < lines.length && !FENCE_CLOSE.test(lines[i])) {
        body.push(lines[i]);
        i++;
      }
      i++; // skip the closing fence (or run off the end — unterminated fence still renders as code)
      blocks.push({ t: "codeblock", code: body.join("\n"), lang: fence[1] ?? "" });
      continue;
    }
    const rest = QUOTE_REST.exec(line);
    if (rest) {
      flushFlow();
      blocks.push({ t: "quote", text: [rest[1], ...lines.slice(i + 1)].join("\n") });
      break;
    }
    if (QUOTE_LINE.test(line)) {
      flushFlow();
      const quoted: string[] = [];
      while (i < lines.length) {
        const q = QUOTE_LINE.exec(lines[i]);
        if (!q) break;
        quoted.push(q[1]);
        i++;
      }
      blocks.push({ t: "quote", text: quoted.join("\n") });
      continue;
    }
    flow.push(line);
    i++;
  }
  flushFlow();
  return blocks;
}

// ---------------------------------------------------------------------------
// Editing helpers shared by the composer and the message edit box.
// Each returns the new text plus the selection to restore afterwards.

export interface EditResult {
  text: string;
  selStart: number;
  selEnd: number;
}

export function wrapSelection(text: string, start: number, end: number, open: string, close: string) {
  const a = Math.min(start, end);
  const b = Math.max(start, end);
  if (a === b) return { text: text.slice(0, a) + open + close + text.slice(b), cursor: a + open.length };
  return { text: text.slice(0, a) + open + text.slice(a, b) + close + text.slice(b), cursor: a + open.length + (b - a) + close.length };
}

/** Insert a [label](url) markdown link around the selection:
 *  - selection is a URL  → [text](url), placeholder label selected
 *  - selection is text    → [text](https://), URL stub selected for typing/pasting
 *  - no selection         → [text](https://), placeholder label selected */
export function insertLinkMarkup(text: string, start: number, end: number): EditResult {
  const a = Math.min(start, end);
  const b = Math.max(start, end);
  const sel = text.slice(a, b);
  const trimmed = sel.trim();
  if (/^https?:\/\/\S+$/i.test(trimmed)) {
    const inserted = `[text](${trimmed})`;
    return { text: text.slice(0, a) + inserted + text.slice(b), selStart: a + 1, selEnd: a + 5 };
  }
  if (sel) {
    const inserted = `[${sel}](https://)`;
    const urlStart = a + sel.length + 3; // after "]("
    return { text: text.slice(0, a) + inserted + text.slice(b), selStart: urlStart, selEnd: urlStart + "https://".length };
  }
  const inserted = "[text](https://)";
  return { text: text.slice(0, a) + inserted + text.slice(a), selStart: a + 1, selEnd: a + 5 };
}

/** Prefix every line touched by the selection with `prefix` (e.g. "> " for a
 *  blockquote). The returned selection covers the prefixed lines. */
export function applyLinePrefix(text: string, start: number, end: number, prefix: string): EditResult {
  const a = Math.min(start, end);
  const b = Math.max(start, end);
  const lineStart = a === 0 ? 0 : text.lastIndexOf("\n", a - 1) + 1;
  // a selection ending exactly on a line start doesn't touch that last line
  const effEnd = b > a && text[b - 1] === "\n" ? b - 1 : b;
  let lineEnd = text.indexOf("\n", effEnd);
  if (lineEnd === -1) lineEnd = text.length;
  const segment = text.slice(lineStart, lineEnd);
  const prefixed = segment
    .split("\n")
    .map((l) => prefix + l)
    .join("\n");
  return { text: text.slice(0, lineStart) + prefixed + text.slice(lineEnd), selStart: lineStart, selEnd: lineStart + prefixed.length };
}

/** Wrap the selection in a ``` fence on its own lines. With no selection,
 *  inserts an empty fenced block and puts the cursor on the blank middle line. */
export function wrapCodeBlock(text: string, start: number, end: number): EditResult {
  const a = Math.min(start, end);
  const b = Math.max(start, end);
  const sel = text.slice(a, b);
  if (!sel) {
    const inserted = "```\n\n```";
    const cursor = a + 4; // start of the blank middle line
    return { text: text.slice(0, a) + inserted + text.slice(b), selStart: cursor, selEnd: cursor };
  }
  const before = a > 0 && text[a - 1] !== "\n" ? "\n" : "";
  const after = b < text.length && text[b] !== "\n" ? "\n" : "";
  const inserted = `${before}\`\`\`\n${sel}\n\`\`\`${after}`;
  const cursor = a + inserted.length;
  return { text: text.slice(0, a) + inserted + text.slice(b), selStart: cursor, selEnd: cursor };
}
