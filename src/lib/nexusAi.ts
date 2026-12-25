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
  | { type: "searchMessages"; query: string; label: string }
  | { type: "panel"; panel: "bots" | "help"; label: string }
  | { type: "checkIssues"; label: string };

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
  | { type: "reportBug" }
  | { type: "sendUpdate" }
  | { type: "checkIssues" }
  | { type: "openBots" }
  | { type: "question" };

const WHATS_NEW = /\b(what'?s new|what is new|latest (version|update|release)|new (features|in nexus)|changelog|release notes)\b/;
const SEARCH_MESSAGES = /^(?:search|find|look up)(?:\s+messages?)?\s+(?:for\s+)?(.+)$/;
const CREATE_POLL = /\b(create|make|start|new|open)\b[^.?!]*\bpoll\b|\bpoll\b[^.?!]*\b(create|make|start)\b|^poll$/;
const FOCUS_TIMER = /\b(focus timer|pomodoro|start focus|focus session)\b/;
const REPORT_BUG = /\b(report|file|submit|log)\b[^.?!]*\b(bug|issue|problem|crash|error)\b|\b(bug|issue|problem|crash)\b[^.?!]*\b(report|reporting)\b|^report a bug$|something (is )?broken/;
const SEND_UPDATE = /\b(send|submit|suggest|propose|request)\b[^.?!]*\b(update|feature|idea|suggestion)\b|^(send an update|suggest an update|feature request)$/;
const CHECK_ISSUES = /\b(check|known|open|current)\b[^.?!]*\b(issues?|bugs?|status|outage)\b|\b(is nexus|app|server)\b[^.?!]*\b(down|up|working|status)\b|^check issues$|my submissions|my reports/;
const OPEN_BOTS = /\b(bot builder|build a bot|create a bot|make a bot|my bots|custom bot|automation|auto[- ]?repl)/;

/** "open games" / "open teams" style direct app opens handled by the Guide; a few tools live only in Apps. */
const APP_OPENS: { re: RegExp; tool: string; label: string }[] = [
  { re: /\b(creations|create (an? )?(theme|quiz|sticker|sound pack)|community creations)\b/, tool: "creations", label: "Open Community Creations" },
  { re: /\bnexus ai\b/, tool: "nexusai", label: "Open Nexus AI" },
  { re: /\b(nexus write|grammar|grammarly|spell ?check|proofread|polish (my|this|the) (message|text|email|writing)|writing assistant)\b/, tool: "write", label: "Open Nexus Write" },
];

/** Bare search phrases with no actual query ("search", "search messages for"). */
const BARE_SEARCH = /^(search|find|look up)( messages?)?( for)?$/;

export function parseAiIntent(raw: string): AiIntent {
  // Fold curly apostrophes/quotes (what phone keyboards actually type:
  // "what’s new") to ASCII — the intent regexes only know the straight
  // forms, so curly-typed commands silently fell through to the guide.
  const q = raw.trim().toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ");
  if (!q) return { type: "question" };
  if (WHATS_NEW.test(q)) return { type: "whatsNew" };
  const sm = q.match(SEARCH_MESSAGES);
  if (sm && sm[1]) {
    const query = sm[1].trim().replace(/[?.!]+$/, "").trim();
    // "search messages for" used to extract the literal query "for", and
    // "search for" the same — a bare search with no query is a question,
    // not a search for the word "for".
    if (query && !BARE_SEARCH.test(q)) {
      // The app-name guard ("search games" → open Games via the guide)
      // only applies when the user did NOT explicitly say "messages":
      // "search messages for games" is a real message search for "games".
      const explicitMessages = /\bmessages?\b/.test(q);
      if (explicitMessages || !/^(games|music|teams|apps|settings)\b/.test(query)) return { type: "searchMessages", query };
    }
  }
  if (CREATE_POLL.test(q)) return { type: "createPoll" };
  if (FOCUS_TIMER.test(q)) return { type: "focusTimer" };
  if (REPORT_BUG.test(q)) return { type: "reportBug" };
  if (SEND_UPDATE.test(q)) return { type: "sendUpdate" };
  if (CHECK_ISSUES.test(q)) return { type: "checkIssues" };
  if (OPEN_BOTS.test(q)) return { type: "openBots" };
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
  "Report a bug",
  "Send an update",
  "Check issues",
  "Build a bot",
  "Open games",
  "Create a poll",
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
    case "reportBug":
      return {
        kind: "command",
        text: "Sorry something's broken. The bug form asks what happened, what you expected, and where — it goes straight into the team's real support queue (as a bug ticket), and you'll see it under “My submissions”.",
        actions: [{ type: "panel", panel: "help", label: "Report an issue / bug" }],
        chips: AI_STARTER_CHIPS,
      };
    case "sendUpdate":
      return {
        kind: "command",
        text: "Love it — the update form sends your feature idea or suggestion to the team through the support queue, tagged as a Nexus AI update. Your sent updates stay listed under “My submissions” on this device.",
        actions: [{ type: "panel", panel: "help", label: "Send an update" }],
        chips: AI_STARTER_CHIPS,
      };
    case "checkIssues":
      return {
        kind: "command",
        text: "Opening “Check issues”: the live app status (straight from the health check), the latest release notes, and your own submissions with their ticket numbers.",
        actions: [{ type: "checkIssues", label: "Check issues & my submissions" }],
        chips: AI_STARTER_CHIPS,
      };
    case "openBots":
      return {
        kind: "command",
        text: "Opening the Bot Builder. Bots here are safe automations built from blocks — a trigger (keyword, !command, schedule, on-join) plus an action (reply template, poll, reminder, dice…). There's also a script mode, but scripts are the same blocks as text: no code execution, no network, ever.",
        actions: [{ type: "panel", panel: "bots", label: "Open Bot Builder" }],
        chips: AI_STARTER_CHIPS,
      };
    default: {
      // A bare "search" / "search messages for" has no query to run — ask
      // for one instead of letting the guide brain guess at the word
      // "search" and offer an unrelated feature.
      if (BARE_SEARCH.test(raw.trim().toLowerCase().replace(/\s+/g, " "))) {
        return { kind: "chat", text: "What should I search your messages for? Type it like: search messages for <words>.", actions: [], chips: AI_STARTER_CHIPS };
      }
      const reply = askGuide(raw, { staff: ctx.staff });
      return {
        kind: reply.kind === "do" ? "command" : reply.kind === "answer" ? "answer" : "chat",
        text: reply.text,
        actions: reply.actions.map((a) => ({ type: "guide" as const, action: a, label: a.label })),
        // Dedupe chips: the guide index can return the same title twice
        // (duplicate entries), which rendered as two identical chip buttons.
        chips: reply.choices?.length ? [...new Set(reply.choices)] : starter(ctx.staff),
      };
    }
  }
}
