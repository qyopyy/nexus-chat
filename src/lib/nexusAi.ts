/**
 * Nexus AI (1.46.0) — the in-app assistant panel.
 *
 * Honest scope: Nexus AI runs ON-DEVICE. It has no external AI service
 * behind it — its knowledge is the built-in Nexus Guide index (the same
 * brain as the Guide sheet) plus a small set of local quick-action
 * commands parsed here. Answers cite the feature and carry a deep-link
 * action that opens it. Nothing is sent anywhere to answer a question.
 */

import { askGuide, starter, type GuideAction } from "./guideIndex.ts";
import { NEXUS_RELEASE } from "./releaseNotes.ts";

export type AiAction =
  | { type: "guide"; action: GuideAction; label: string }
  | { type: "appsTool"; tool: string; label: string }
  | { type: "createPoll"; label: string }
  | { type: "searchMessages"; query: string; label: string };

export type AiReply = {
  kind: "answer" | "command" | "chat";
  text: string;
  actions: AiAction[];
  chips: string[];
};

export type AiIntent =
  | { type: "whatsNew" }
  | { type: "searchMessages"; query: string }
  | { type: "createPoll" }
  | { type: "focusTimer" }
  | { type: "openApp"; tool: string; label: string }
  | { type: "question" };

const WHATS_NEW = /\b(what'?s new|what is new|latest (version|update|release)|new (features|in nexus)|changelog|release notes)\b/;
const SEARCH_MESSAGES = /^(?:search|find|look up)(?:\s+messages?)?\s+(?:for\s+)?(.+)$/;
const CREATE_POLL = /\b(create|make|start|new|open)\b[^.?!]*\bpoll\b|\bpoll\b[^.?!]*\b(create|make|start)\b|^poll$/;
const FOCUS_TIMER = /\b(focus timer|pomodoro|start focus|focus session)\b/;

/** "open games" / "open teams" style direct app opens handled by the Guide; a few tools live only in Apps. */
const APP_OPENS: { re: RegExp; tool: string; label: string }[] = [
  { re: /\b(creations|create (an? )?(theme|quiz|sticker|sound pack)|community creations)\b/, tool: "creations", label: "Open Community Creations" },
  { re: /\bnexus ai\b/, tool: "nexusai", label: "Open Nexus AI" },
];

export function parseAiIntent(raw: string): AiIntent {
  const q = raw.trim().toLowerCase().replace(/\s+/g, " ");
  if (!q) return { type: "question" };
  if (WHATS_NEW.test(q)) return { type: "whatsNew" };
  const sm = q.match(SEARCH_MESSAGES);
  if (sm && sm[1] && !/^(games|music|teams|apps|settings)\b/.test(sm[1])) return { type: "searchMessages", query: sm[1].trim() };
  if (CREATE_POLL.test(q)) return { type: "createPoll" };
  if (FOCUS_TIMER.test(q)) return { type: "focusTimer" };
  for (const a of APP_OPENS) if (a.re.test(q)) return { type: "openApp", tool: a.tool, label: a.label };
  return { type: "question" };
}

/** One-line summary of the current release for "what's new" answers. */
export function whatsNewSummary(): string {
  const items = NEXUS_RELEASE.items.slice(0, 5).map((i) => `• ${i.title}`).join("\n");
  return `Nexus is on version ${NEXUS_RELEASE.version}. Newest changes:\n${items}`;
}

export const AI_STARTER_CHIPS = [
  "What's new?",
  "Open games",
  "Start focus timer",
  "Create a poll",
  "Search messages for release",
  "Where is Nexus Drive?",
];

/**
 * Answer one user message. `staff` unlocks staff-only guide entries,
 * exactly like the Guide sheet.
 */
export function answerAi(raw: string, ctx: { staff?: boolean } = {}): AiReply {
  const intent = parseAiIntent(raw);
  switch (intent.type) {
    case "whatsNew":
      return { kind: "answer", text: whatsNewSummary(), actions: [], chips: AI_STARTER_CHIPS };
    case "searchMessages":
      return {
        kind: "command",
        text: `Searching your messages for “${intent.query}” — results open in message search.`,
        actions: [{ type: "searchMessages", query: intent.query, label: `Search messages for “${intent.query}”` }],
        chips: AI_STARTER_CHIPS,
      };
    case "createPoll":
      return {
        kind: "command",
        text: "Opening the poll creator in your current chat — write the question, add options, done. (Pick a chat first if you're not in one.)",
        actions: [{ type: "createPoll", label: "Create a poll in this chat" }],
        chips: AI_STARTER_CHIPS,
      };
    case "focusTimer":
      return {
        kind: "command",
        text: "Focus timer is in Apps — 25-minute pomodoro sessions with breaks.",
        actions: [{ type: "appsTool", tool: "focus", label: "Open Focus timer" }],
        chips: AI_STARTER_CHIPS,
      };
    case "openApp":
      return {
        kind: "command",
        text: "Opening it for you.",
        actions: [{ type: "appsTool", tool: intent.tool, label: intent.label }],
        chips: AI_STARTER_CHIPS,
      };
    default: {
      const reply = askGuide(raw, { staff: ctx.staff });
      return {
        kind: reply.kind === "do" ? "command" : reply.kind === "answer" ? "answer" : "chat",
        text: reply.text,
        actions: reply.actions.map((a) => ({ type: "guide" as const, action: a, label: a.label })),
        chips: reply.choices?.length ? reply.choices : starter(ctx.staff),
      };
    }
  }
}
