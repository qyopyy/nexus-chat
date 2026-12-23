/**
 * Automation Bots (1.58.0) — user-built bots for Nexus AI.
 * (Distinct from lib/bots.ts, the server system/community bots.)
 *
 * ⚠️ SAFETY ARCHITECTURE — read before touching:
 * A "bot" here is DATA, never code. A bot is a list of rules; each rule is
 * one TRIGGER (keyword / !command / schedule / on-join) and one ACTION
 * (template reply / poll / reminder / dice / coin / app info). The
 * "custom script" mode is the exact same rules written as text and parsed
 * back by a STRICT ALLOWLIST parser — there is no eval, no `Function`
 * constructor, no arbitrary JavaScript, and bots can never make network
 * requests. Anything outside the allowlist is rejected with a line error.
 * Bots run ON-DEVICE, in the builder playground and (for the owner's own
 * view) against messages the owner sees; they render with the BOT badge.
 *
 * Persistence is device-local (localStorage), labelled as such in the UI.
 * Sharing rides the Community Creations token format (`[bot:<base64url>]`)
 * and imports are re-validated from scratch — a shared bot can never
 * smuggle anything the builder itself couldn't create.
 */

import { cleanText } from "./creations.ts";

export type BotTrigger =
  | { kind: "keyword"; text: string; match: "contains" | "exact" | "starts" }
  | { kind: "command"; name: string }
  | { kind: "schedule"; minutes: number }
  | { kind: "join" };

export type BotAction =
  | { kind: "reply"; template: string }
  | { kind: "poll"; question: string; options: string[] }
  | { kind: "remind"; template: string; minutes: number }
  | { kind: "dice"; sides: number }
  | { kind: "coin" }
  | { kind: "appinfo"; topic: "version" | "status" };

export type BotRule = { id: string; trigger: BotTrigger; action: BotAction };

export type BotScope = "sandbox" | "server";

export type BotDef = {
  id: string;
  name: string;
  emoji: string;
  enabled: boolean;
  scope: BotScope;
  /** server scope only: the space id + channel ids the owner enabled (owner must be admin there) */
  spaceId?: string;
  channelIds?: string[];
  rules: BotRule[];
  createdAt: number;
  authorName: string;
};

export const BOT_LIMITS = {
  nameMax: 40,
  rulesMax: 12,
  templateMax: 500,
  keywordMax: 60,
  commandMax: 24,
  scheduleMinMinutes: 5,
  scheduleMaxMinutes: 24 * 60,
  remindMaxMinutes: 7 * 24 * 60,
  pollOptionsMax: 6,
  encodedMax: 12_000,
  /** engine guard: at most one response per bot per this many ms */
  rateLimitMs: 3_000,
} as const;

export const BOT_EMOJIS = ["🤖", "🦊", "🐙", "🎧", "🎲", "🌙", "⚡", "🍕", "👾", "🔮", "🎤", "🛡️"];

/* ── sanitising ─────────────────────────────────────────────────────── */

const COMMAND_RE = /^[a-z0-9][a-z0-9_-]{0,23}$/;

function cleanEmoji(v: unknown): string {
  if (typeof v !== "string") return "🤖";
  // Slice by code point, not UTF-16 unit — slicing raw could split a
  // surrogate pair / ZWJ sequence and store a broken replacement glyph.
  const e = Array.from(v.replace(/[<>\\s]/g, "")).slice(0, 8).join("");
  return e || "🤖";
}

export function sanitizeTrigger(raw: unknown): BotTrigger | null {
  const t = (raw ?? {}) as Record<string, unknown>;
  switch (t.kind) {
    case "keyword": {
      const text = cleanText(t.text, BOT_LIMITS.keywordMax);
      if (!text) return null;
      const match = t.match === "exact" || t.match === "starts" ? t.match : "contains";
      return { kind: "keyword", text, match };
    }
    case "command": {
      const name = String(t.name ?? "").toLowerCase().replace(/^!+/, "").trim();
      return COMMAND_RE.test(name) ? { kind: "command", name } : null;
    }
    case "schedule": {
      const minutes = Math.floor(Number(t.minutes) || 0);
      if (minutes < BOT_LIMITS.scheduleMinMinutes || minutes > BOT_LIMITS.scheduleMaxMinutes) return null;
      return { kind: "schedule", minutes };
    }
    case "join":
      return { kind: "join" };
    default:
      return null;
  }
}

export function sanitizeAction(raw: unknown): BotAction | null {
  const a = (raw ?? {}) as Record<string, unknown>;
  switch (a.kind) {
    case "reply": {
      const template = cleanText(a.template, BOT_LIMITS.templateMax);
      return template ? { kind: "reply", template } : null;
    }
    case "poll": {
      const question = cleanText(a.question, 140);
      const options = (Array.isArray(a.options) ? a.options : []).map((o) => cleanText(o, 60)).filter(Boolean).slice(0, BOT_LIMITS.pollOptionsMax);
      return question && options.length >= 2 ? { kind: "poll", question, options } : null;
    }
    case "remind": {
      const template = cleanText(a.template, BOT_LIMITS.templateMax);
      const minutes = Math.floor(Number(a.minutes) || 0);
      if (!template || minutes < 1 || minutes > BOT_LIMITS.remindMaxMinutes) return null;
      return { kind: "remind", template, minutes };
    }
    case "dice": {
      const sides = Math.min(1000, Math.max(2, Math.floor(Number(a.sides) || 6)));
      return { kind: "dice", sides };
    }
    case "coin":
      return { kind: "coin" };
    case "appinfo":
      return { kind: "appinfo", topic: a.topic === "status" ? "status" : "version" };
    default:
      return null;
  }
}

export function sanitizeBot(raw: unknown): BotDef | null {
  const b = (raw ?? {}) as Record<string, unknown>;
  const name = cleanText(b.name, BOT_LIMITS.nameMax);
  if (!name) return null;
  const rulesRaw = Array.isArray(b.rules) ? b.rules.slice(0, BOT_LIMITS.rulesMax) : [];
  const rules: BotRule[] = [];
  const usedIds = new Set<string>();
  for (const r of rulesRaw) {
    const x = (r ?? {}) as Record<string, unknown>;
    const trigger = sanitizeTrigger(x.trigger);
    const action = sanitizeAction(x.action);
    if (!trigger || !action) continue;
    // Rule ids must be unique — the block editor keys/edits rules by id, so
    // a duplicated id in stored/imported data would edit two rules at once.
    let id = typeof x.id === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(x.id) ? x.id : `r-${rules.length}`;
    while (usedIds.has(id)) id = `${id}x`.slice(0, 40);
    usedIds.add(id);
    rules.push({ id, trigger, action });
  }
  if (!rules.length) return null;
  const createdAt = Number(b.createdAt);
  return {
    id: typeof b.id === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(b.id) ? b.id : `bot-${Math.random().toString(36).slice(2, 10)}`,
    name,
    emoji: cleanEmoji(b.emoji),
    enabled: b.enabled !== false,
    scope: b.scope === "server" ? "server" : "sandbox",
    spaceId: typeof b.spaceId === "string" ? b.spaceId.slice(0, 64) : undefined,
    channelIds: Array.isArray(b.channelIds) ? b.channelIds.filter((c): c is string => typeof c === "string").map((c) => c.slice(0, 64)).slice(0, 50) : undefined,
    rules,
    createdAt: Number.isFinite(createdAt) && createdAt > 0 ? createdAt : Date.now(),
    authorName: cleanText(b.authorName, 40) || "Someone",
  };
}

export function makeBot(input: { name: string; emoji?: string; authorName: string; rules: { trigger: unknown; action: unknown }[]; scope?: BotScope; now?: number }): BotDef | null {
  return sanitizeBot({
    id: `bot-${Math.random().toString(36).slice(2, 10)}`,
    name: input.name,
    emoji: input.emoji ?? "🤖",
    enabled: true,
    scope: input.scope ?? "sandbox",
    rules: input.rules.map((r, i) => ({ id: `r-${i}`, trigger: r.trigger, action: r.action })),
    createdAt: input.now ?? Date.now(),
    authorName: input.authorName,
  });
}

/* ── template rendering ─────────────────────────────────────────────── */

/**
 * The whole template language: {user}, {message}, {time}, {date} and
 * {random:a|b|c}. Unknown {…} tokens are left untouched. Values are plain
 * text — templates can never contain markup or code by construction.
 */
export function renderTemplate(template: string, ctx: { user: string; message: string; now?: Date; pick?: (n: number) => number }): string {
  const now = ctx.now ?? new Date();
  const pick = ctx.pick ?? ((n: number) => Math.floor(Math.random() * n));
  // Single pass with a replacer FUNCTION, for two reasons:
  //  1. String replacements interpret $-patterns ($&, $', $$…) in the
  //     inserted value, so a user/message containing "$&" corrupted output.
  //  2. Chained replaces re-scanned inserted values, so a message or user
  //     name containing "{time}" / "{user}" got expanded a second time
  //     (template injection through the echoed {message}).
  return template.replace(/\{random:([^}]*)\}|\{user\}|\{message\}|\{time\}|\{date\}/gi, (m, inner?: string) => {
    const token = m.toLowerCase();
    if (token.startsWith("{random:")) {
      const opts = (inner ?? "").split("|").map((s) => s.trim()).filter(Boolean);
      return opts.length ? opts[Math.min(opts.length - 1, Math.max(0, pick(opts.length)))] : "";
    }
    if (token === "{user}") return ctx.user;
    if (token === "{message}") return ctx.message;
    if (token === "{time}") return now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    return now.toLocaleDateString();
  });
}

/* ── trigger matching + engine ──────────────────────────────────────── */

export type BotIncoming = {
  text: string;
  authorName: string;
  /** true when the author is any bot (incl. this one) — loop guard input */
  authorIsBot: boolean;
  /** true when this bot itself authored the message — loop guard input */
  fromSelf: boolean;
  now?: number;
};

export type BotOutput =
  | { kind: "say"; text: string }
  | { kind: "poll"; question: string; options: string[] }
  | { kind: "remind"; text: string; minutes: number };

export function matchTrigger(trigger: BotTrigger, text: string): boolean {
  const t = text.trim();
  switch (trigger.kind) {
    case "keyword": {
      // Collapse runs of whitespace on BOTH sides: the builder cleans the
      // keyword to single spaces, but a real message can carry double
      // spaces / tabs / newlines and would silently never match.
      const hay = t.toLowerCase().replace(/\s+/g, " ");
      const needle = trigger.text.toLowerCase().replace(/\s+/g, " ").trim();
      // An empty needle matches EVERYTHING via includes("")/startsWith("")
      // (and "" === "" for exact) — an incomplete in-editor rule must never
      // fire, so an empty keyword is a non-match.
      if (!needle) return false;
      if (trigger.match === "exact") return hay === needle;
      if (trigger.match === "starts") return hay.startsWith(needle);
      return hay.includes(needle);
    }
    case "command": {
      const m = t.match(/^!([a-z0-9][a-z0-9_-]*)\b/i);
      return !!m && m[1].toLowerCase() === trigger.name;
    }
    default:
      return false; // schedule / join triggers are event-driven, not message-driven
  }
}

export function runAction(action: BotAction, ctx: { user: string; message: string; now?: Date; roll?: (sides: number) => number; flip?: () => boolean; appVersion?: string }): BotOutput | null {
  switch (action.kind) {
    case "reply":
      // An empty/whitespace template (e.g. a rule still being edited in the
      // builder, which holds unsanitised drafts) must not emit an empty
      // bubble — sanitised bots can never hold one, drafts could.
      if (!action.template.trim()) return null;
      return { kind: "say", text: renderTemplate(action.template, { user: ctx.user, message: ctx.message, now: ctx.now }) };
    case "poll":
      return { kind: "poll", question: renderTemplate(action.question, { user: ctx.user, message: ctx.message, now: ctx.now }), options: action.options };
    case "remind":
      return { kind: "remind", text: renderTemplate(action.template, { user: ctx.user, message: ctx.message, now: ctx.now }), minutes: action.minutes };
    case "dice": {
      const roll = ctx.roll ?? ((s: number) => 1 + Math.floor(Math.random() * s));
      return { kind: "say", text: `🎲 ${ctx.user} rolled a ${roll(action.sides)} (d${action.sides})` };
    }
    case "coin": {
      const flip = ctx.flip ?? (() => Math.random() < 0.5);
      return { kind: "say", text: `🪙 ${flip() ? "Heads" : "Tails"}!` };
    }
    case "appinfo":
      return { kind: "say", text: action.topic === "version" ? `Nexus is on version ${ctx.appVersion ?? "?"}.` : "Nexus status: check the Updates tab for the live health check." };
  }
}

/**
 * One message through one bot. Returns at most ONE output (first matching
 * rule wins). Guards, in order: bot enabled → loop guard (never answer
 * bots, never answer itself) → rate limit (1 response / 3 s per bot).
 * `state` is the engine's per-bot mutable record — pass the same object
 * across calls for a bot.
 */
export function evaluateBot(bot: BotDef, msg: BotIncoming, state: { lastAt: number }, ctx: { appVersion?: string } = {}): BotOutput | null {
  if (!bot.enabled) return null;
  if (msg.fromSelf || msg.authorIsBot) return null; // loop guard
  const now = msg.now ?? Date.now();
  if (now - state.lastAt < BOT_LIMITS.rateLimitMs) return null; // rate limit
  for (const rule of bot.rules) {
    if (!matchTrigger(rule.trigger, msg.text)) continue;
    // Pass the message's own time through — {time}/{date} in templates used
    // to render the wall-clock moment of evaluation, ignoring msg.now.
    const out = runAction(rule.action, { user: msg.authorName, message: msg.text, now: new Date(now), appVersion: ctx.appVersion });
    if (out) state.lastAt = now;
    return out;
  }
  return null;
}

/** Event triggers (schedule / on-join) — fired by timers/events, never by messages. */
export function evaluateEvent(bot: BotDef, event: "schedule" | "join", state: { lastAt: number }, ctx: { user?: string; now?: number; appVersion?: string } = {}): BotOutput | null {
  if (!bot.enabled) return null;
  const now = ctx.now ?? Date.now();
  if (now - state.lastAt < BOT_LIMITS.rateLimitMs) return null;
  for (const rule of bot.rules) {
    const hit = event === "schedule" ? rule.trigger.kind === "schedule" : rule.trigger.kind === "join";
    if (!hit) continue;
    const out = runAction(rule.action, { user: ctx.user ?? "everyone", message: "", now: new Date(now), appVersion: ctx.appVersion });
    if (out) state.lastAt = now;
    return out;
  }
  return null;
}

/* ── custom script mode: rules ⇄ text ───────────────────────────────── */
/**
 * Script grammar (one rule per block, blocks separated by a blank line):
 *
 *   when keyword "hello" contains
 *   reply "Hi {user}!"
 *
 *   when command !dice
 *   dice 20
 *
 * Verbs — triggers: keyword "…" [contains|exact|starts] · command !name ·
 * every <n>m · on join. Actions: reply "…" · poll "Q" | "A" | "B" ·
 * remind <n>m "…" · dice [n] · coin · appinfo [version|status].
 * NOTHING else exists. No eval, no functions, no network — by design.
 */

export function botToScript(bot: BotDef): string {
  const lines: string[] = [];
  for (const r of bot.rules) {
    const t = r.trigger;
    if (t.kind === "keyword") lines.push(`when keyword "${t.text}" ${t.match}`);
    else if (t.kind === "command") lines.push(`when command !${t.name}`);
    else if (t.kind === "schedule") lines.push(`when every ${t.minutes}m`);
    else lines.push(`when on join`);
    const a = r.action;
    if (a.kind === "reply") lines.push(`reply "${a.template}"`);
    else if (a.kind === "poll") lines.push(`poll "${a.question}"${a.options.map((o) => ` | "${o}"`).join("")}`);
    else if (a.kind === "remind") lines.push(`remind ${a.minutes}m "${a.template}"`);
    else if (a.kind === "dice") lines.push(`dice ${a.sides}`);
    else if (a.kind === "coin") lines.push(`coin`);
    else lines.push(`appinfo ${a.topic}`);
    lines.push("");
  }
  return lines.join("\n").trimEnd();
}

const FORBIDDEN_SCRIPT = /\b(eval|function|fetch|http|import|require|while|for\s*\(|=>|;|&&|\|\|)/i;
/** Dangerous anywhere in a line, even inside a quoted string. */
const FORBIDDEN_ANYWHERE = /(`|\$\{)/;
/** Zero-width / bidi-control characters — used to disguise forbidden words
 *  from a naive scan ("ev<zero-width>al") and invisible in the editor. */
const INVISIBLE_CHARS = /[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g;

export type ScriptParse = { bot: BotDef | null; errors: string[] };

function quoted(s: string): string | null {
  const m = s.match(/^"([^"]*)"$/);
  return m ? m[1] : null;
}

/** Parse script text into a bot. Strict allowlist; every bad line is reported. */
export function scriptToBot(text: string, meta: { name: string; emoji?: string; authorName: string; now?: number }): ScriptParse {
  const errors: string[] = [];
  const rules: { trigger: unknown; action: unknown }[] = [];
  // Normalise line endings (incl. lone \r) and strip invisible characters
  // BEFORE any check, so disguised words can't slip past the scan and a
  // \r-separated script can't hide a second statement on one "line".
  const lines = text.replace(/\r\n?/g, "\n").replace(INVISIBLE_CHARS, "").split("\n");
  let pending: { trigger: unknown; line: number } | null = null;

  const flush = () => {
    if (pending) {
      errors.push(`Line ${pending.line}: trigger has no action — add a reply/dice/coin/poll/remind/appinfo line after it`);
      pending = null;
    }
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) return;
    {
      const lineNo = idx + 1; // the real 1-based line in the textarea
      // Forbidden scan runs on the line with QUOTED literals removed: the
      // old whole-line scan rejected legitimate bots whose reply/keyword
      // text merely contained an ordinary word like "http", "fetch" or
      // "while". Code-shaped tokens OUTSIDE quotes are still rejected, and
      // backticks / ${ are rejected even inside quotes (template safety).
      const outsideQuotes = line.replace(/"[^"]*"/g, '""');
      if (FORBIDDEN_ANYWHERE.test(line) || FORBIDDEN_SCRIPT.test(outsideQuotes)) {
        errors.push(`Line ${lineNo}: "${line.slice(0, 40)}" — scripts are declarative automations only: no code, functions, network or expressions are allowed`);
        return;
      }
      let m: RegExpMatchArray | null;
      if ((m = line.match(/^when\s+keyword\s+("(?:[^"]*)")\s*(contains|exact|starts)?$/i))) {
        flush();
        const q = quoted(m[1]);
        if (q == null) errors.push(`Line ${lineNo}: keyword text must be "quoted"`);
        else pending = { trigger: { kind: "keyword", text: q, match: (m[2] ?? "contains").toLowerCase() }, line: lineNo };
      } else if ((m = line.match(/^when\s+command\s+!([a-z0-9][a-z0-9_-]*)$/i))) {
        flush();
        pending = { trigger: { kind: "command", name: m[1].toLowerCase() }, line: lineNo };
      } else if ((m = line.match(/^when\s+every\s+(\d+)\s*m$/i))) {
        flush();
        pending = { trigger: { kind: "schedule", minutes: Number(m[1]) }, line: lineNo };
      } else if (/^when\s+on\s+join$/i.test(line)) {
        flush();
        pending = { trigger: { kind: "join" }, line: lineNo };
      } else if (/^when\b/i.test(line)) {
        errors.push(`Line ${lineNo}: unknown trigger — use: when keyword "…" [contains|exact|starts], when command !name, when every <n>m, when on join`);
      } else if ((m = line.match(/^reply\s+("(?:[^"]*)")$/i))) {
        if (!pending) return errors.push(`Line ${lineNo}: action without a trigger above it`);
        const q = quoted(m[1]);
        if (q == null) errors.push(`Line ${lineNo}: reply text must be "quoted"`);
        else {
          rules.push({ trigger: pending.trigger, action: { kind: "reply", template: q } });
          pending = null;
        }
      } else if ((m = line.match(/^poll\s+("(?:[^"]*)")((?:\s*\|\s*"(?:[^"]*)")+)$/i))) {
        if (!pending) return errors.push(`Line ${lineNo}: action without a trigger above it`);
        const question = quoted(m[1]);
        const options = [...m[2].matchAll(/"([^"]*)"/g)].map((x) => x[1]);
        if (question == null) errors.push(`Line ${lineNo}: poll question must be "quoted"`);
        else {
          rules.push({ trigger: pending.trigger, action: { kind: "poll", question, options } });
          pending = null;
        }
      } else if ((m = line.match(/^remind\s+(\d+)\s*m\s+("(?:[^"]*)")$/i))) {
        if (!pending) return errors.push(`Line ${lineNo}: action without a trigger above it`);
        const q = quoted(m[2]);
        if (q == null) errors.push(`Line ${lineNo}: reminder text must be "quoted"`);
        else {
          rules.push({ trigger: pending.trigger, action: { kind: "remind", minutes: Number(m[1]), template: q } });
          pending = null;
        }
      } else if ((m = line.match(/^dice(?:\s+(\d+))?$/i))) {
        if (!pending) return errors.push(`Line ${lineNo}: action without a trigger above it`);
        rules.push({ trigger: pending.trigger, action: { kind: "dice", sides: m[1] ? Number(m[1]) : 6 } });
        pending = null;
      } else if (/^coin$/i.test(line)) {
        if (!pending) return errors.push(`Line ${lineNo}: action without a trigger above it`);
        rules.push({ trigger: pending.trigger, action: { kind: "coin" } });
        pending = null;
      } else if ((m = line.match(/^appinfo(?:\s+(version|status))?$/i))) {
        if (!pending) return errors.push(`Line ${lineNo}: action without a trigger above it`);
        rules.push({ trigger: pending.trigger, action: { kind: "appinfo", topic: (m[1] ?? "version").toLowerCase() } });
        pending = null;
      } else {
        errors.push(`Line ${lineNo}: can't parse "${line.slice(0, 40)}" — allowed actions: reply "…", poll "Q" | "A" | "B", remind <n>m "…", dice [n], coin, appinfo`);
      }
    }
  });
  flush();
  if (errors.length) return { bot: null, errors };
  if (!rules.length) return { bot: null, errors: ["The script has no rules — add at least one when… + action pair"] };
  const bot = makeBot({ name: meta.name, emoji: meta.emoji, authorName: meta.authorName, rules, now: meta.now });
  return bot ? { bot, errors: [] } : { bot: null, errors: ["The rules didn't validate — check keyword/command lengths and limits"] };
}

/* ── sharing: [bot:<base64url>] — same envelope as creations ────────── */

function toB64Url(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64Url(s: string): string | null {
  try {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

export const BOT_TOKEN_RE = /\[bot:([A-Za-z0-9_-]+)\]/;

export function encodeBot(bot: BotDef): string | null {
  const s = toB64Url(JSON.stringify(bot));
  return s.length <= BOT_LIMITS.encodedMax ? s : null;
}

export function botMessageContent(bot: BotDef): string | null {
  const enc = encodeBot(bot);
  return enc ? `[bot:${enc}]` : null;
}

export function parseBotToken(content: string | null | undefined): string | null {
  if (!content) return null;
  const m = content.match(BOT_TOKEN_RE);
  return m ? m[1] : null;
}

/** Decode + RE-VALIDATE an imported bot. Never trusts the payload; imported bots start disabled in the sandbox. */
export function decodeBot(encoded: string): BotDef | null {
  if (!encoded || encoded.length > BOT_LIMITS.encodedMax) return null;
  const json = fromB64Url(encoded);
  if (!json) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  const bot = sanitizeBot(raw);
  if (!bot) return null;
  return { ...bot, enabled: false, scope: "sandbox", spaceId: undefined, channelIds: undefined };
}

/* ── device-local storage ───────────────────────────────────────────── */

const STORE_KEY = "nexus.bots.mine";

export function loadBots(): BotDef[] {
  try {
    const arr = JSON.parse(localStorage.getItem(STORE_KEY) ?? "[]") as unknown[];
    if (!Array.isArray(arr)) return [];
    return arr.map((b) => sanitizeBot(b)).filter((b): b is BotDef => !!b).slice(0, 50);
  } catch {
    return [];
  }
}

export function saveBots(list: BotDef[]) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(list.slice(0, 50)));
  } catch {
    /* storage unavailable */
  }
}
