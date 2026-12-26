/**
 * A chat message as plain words (1.101.0).
 *
 * Message text is stored as markup source (see chatMarkup.ts). The language
 * tools want the words a reader actually sees: to tell which language a
 * message is in, to translate it, and to read it aloud. Three modes:
 *
 *   "read"    for translating: the words and their line breaks, links kept.
 *   "speak"   for reading aloud: a link is said as "link", a code block as "code".
 *   "detect"  for telling the language: links and code carry none, so they go.
 *
 * In every mode text that is set to vanish is left out (it must not live on
 * in a translation, or be spoken, after it has gone), and an inline spoiler
 * stays hidden: "•••" when read, nothing when spoken.
 *
 * The grammar below repeats chatMarkup.ts on purpose. That parser reaches
 * client-only code through its imports, and this file is also loaded by the
 * translation route on the server, so it imports nothing.
 * messagePlain.test.mts checks the two against each other.
 */

export type PlainMode = "read" | "speak" | "detect";

// The same alternatives, in the same order, as INLINE_RE in chatMarkup.ts.
// Groups: 1 spoiler · 2 code · 3 bold · 4 under · 5 strike · 6 italic ·
// 7 link label · 8 link href · 9 color · 10 colored text · 11 rainbow ·
// 12 ghost · 13 vanish time · 14 vanishing text · 15 emoji name · 16 emoji id.
const INLINE =
  /\|\|(.+?)\|\||`([^`]+)`|\*\*(.+?)\*\*|__(.+?)__|~~(.+?)~~|\*(.+?)\*|(?<!!)\[([^\]\n]+)\]\((https?:\/\/[^\s()]+(?:\([^\s)]*\)[^\s()]*)*)\)|\{c:([#\w]+)\}([\s\S]*?)\{\/c\}|\{rainbow\}([\s\S]*?)\{\/rainbow\}|\{ghost\}([\s\S]*?)\{\/ghost\}|\{v:([^}]+)\}([\s\S]*?)\{\/v\}|<a?:([a-z0-9_]{2,32}):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})>/g;
// URL_RE in unfurl.ts.
const LINK = /(https?:\/\/[^\s<]+[^\s<.,:;"')\]!?])/g;

const FENCE_OPEN = /^```([A-Za-z0-9#+.-]*)\s*$/;
const FENCE_CLOSE = /^```\s*$/;
const QUOTE_LINE = /^>\s?(.*)$/;
const QUOTE_REST = /^>>>\s?(.*)$/;

/** What stands in for an inline spoiler when a message is read as plain text. */
export const SPOILER_MARK = "•••";

function plainRun(text: string, mode: PlainMode): string {
  if (mode === "read") return text;
  return text.replace(new RegExp(LINK.source, "g"), mode === "speak" ? " link " : " ");
}

function inline(input: string, mode: PlainMode): string {
  let out = "";
  let last = 0;
  const re = new RegExp(INLINE.source, "g");
  let m: RegExpExecArray | null;
  while ((m = re.exec(input))) {
    if (m.index > last) out += plainRun(input.slice(last, m.index), mode);
    if (m[1] != null) out += mode === "read" ? SPOILER_MARK : " ";
    else if (m[2] != null) out += mode === "detect" ? " " : m[2];
    else if (m[3] != null) out += inline(m[3], mode);
    else if (m[4] != null) out += inline(m[4], mode);
    else if (m[5] != null) out += inline(m[5], mode);
    else if (m[6] != null) out += inline(m[6], mode);
    else if (m[7] != null && m[8] != null) out += inline(m[7], mode);
    else if (m[9] != null) out += inline(m[10] ?? "", mode);
    else if (m[11] != null) out += inline(m[11], mode);
    else if (m[12] != null) out += inline(m[12], mode);
    else if (m[13] != null) out += ""; // vanishing text is carried nowhere
    else if (m[15] != null) out += " "; // a custom emoji is a picture
    last = m.index + m[0].length;
  }
  if (last < input.length) out += plainRun(input.slice(last), mode);
  return out;
}

/**
 * The words of a message, without its markup. Line breaks are kept; runs of
 * blanks left behind by what was taken out are closed up.
 */
export function plainMessage(source: string | null | undefined, mode: PlainMode = "read"): string {
  const lines = String(source ?? "").replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  let flow: string[] = [];
  const flush = () => {
    if (flow.length) out.push(inline(flow.join("\n"), mode));
    flow = [];
  };
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (FENCE_OPEN.test(line)) {
      flush();
      const body: string[] = [];
      i++;
      while (i < lines.length && !FENCE_CLOSE.test(lines[i])) body.push(lines[i++]);
      i++; // the closing fence, or the end of an unclosed block
      out.push(mode === "read" ? body.join("\n") : mode === "speak" ? "code" : "");
      continue;
    }
    const rest = QUOTE_REST.exec(line);
    if (rest) {
      flush();
      out.push(inline([rest[1], ...lines.slice(i + 1)].join("\n"), mode));
      i = lines.length;
      break;
    }
    if (QUOTE_LINE.test(line)) {
      flush();
      const quoted: string[] = [];
      while (i < lines.length) {
        const q = QUOTE_LINE.exec(lines[i]);
        if (!q) break;
        quoted.push(q[1]);
        i++;
      }
      out.push(inline(quoted.join("\n"), mode));
      continue;
    }
    flow.push(line);
    i++;
  }
  flush();
  return out
    .join("\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .trim();
}

/** True when a message has words in it at all: something to translate or read, not only links, pictures and marks. */
export function hasWords(source: string | null | undefined): boolean {
  return /\p{L}{2}/u.test(plainMessage(source, "detect"));
}
