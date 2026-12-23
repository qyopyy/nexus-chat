"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Bot, Copy, Play, Plus, Trash2, Upload } from "lucide-react";
import { useApp } from "@/store/app";
import { NEXUS_RELEASE } from "@/lib/releaseNotes";
import {
  botMessageContent,
  botToScript,
  decodeBot,
  evaluateBot,
  evaluateEvent,
  loadBots,
  parseBotToken,
  saveBots,
  scriptToBot,
  BOT_EMOJIS,
  BOT_LIMITS,
  type BotAction,
  type BotDef,
  type BotOutput,
  type BotTrigger,
} from "@/lib/aiBots";
import { cn } from "@/lib/utils";

type PlayMsg = { id: number; from: "me" | "bot" | "sys"; text: string; poll?: { question: string; options: string[] } };

const STARTER_RULES: { trigger: BotTrigger; action: BotAction }[] = [
  { trigger: { kind: "keyword", text: "hello", match: "contains" }, action: { kind: "reply", template: "Hi {user}! 👋" } },
  { trigger: { kind: "command", name: "dice" }, action: { kind: "dice", sides: 6 } },
];

/**
 * Bot Builder (1.58.0) — bots are declarative automations (blocks or the
 * equivalent script text), never executable code. The playground runs the
 * real engine (rate limit + loop guard included). Bots are stored on this
 * device only; server scope is saved configuration for spaces the owner
 * admins — live channel replies are NOT claimed anywhere in this UI.
 */
export default function BotsBuilder({ myName, myId }: { myName: string; myId: string | null }) {
  const spaces = useApp((s) => s.spaces);
  const spaceMembers = useApp((s) => s.spaceMembers);
  const channels = useApp((s) => s.channels);
  const [bots, setBots] = useState<BotDef[]>([]);
  const [selId, setSelId] = useState<string | null>(null);
  const [mode, setMode] = useState<"blocks" | "script">("blocks");
  const [script, setScript] = useState("");
  const [scriptDirty, setScriptDirty] = useState(false);
  const [scriptErrors, setScriptErrors] = useState<string[]>([]);
  const [importText, setImportText] = useState("");
  const [note, setNote] = useState<string | null>(null);
  // playground
  const [play, setPlay] = useState<PlayMsg[]>([]);
  const [draft, setDraft] = useState("");
  const seq = useRef(1);
  const engineState = useRef<{ lastAt: number }>({ lastAt: 0 });

  useEffect(() => {
    const list = loadBots();
    setBots(list);
    if (list[0]) {
      setSelId(list[0].id);
      setScript(botToScript(list[0]));
    }
  }, []);

  const bot = useMemo(() => bots.find((b) => b.id === selId) ?? null, [bots, selId]);

  const adminSpaces = useMemo(
    () =>
      spaces.filter((sp) => {
        if (!myId) return false;
        if (sp.owner_id === myId) return true;
        return (spaceMembers[sp.id] ?? []).some((m) => m.user_id === myId && (m.role === "owner" || m.role === "admin"));
      }),
    [spaces, spaceMembers, myId],
  );

  const persist = (next: BotDef[]) => {
    saveBots(next);
    setBots(next);
  };
  const patch = (id: string, p: Partial<BotDef>) => persist(bots.map((b) => (b.id === id ? { ...b, ...p } : b)));

  /** Switch the selected bot AND reset every per-bot surface. The script
   *  textarea used to keep the PREVIOUS bot's script after switching, so
   *  "Apply script" wrote one bot's rules into another bot. */
  const selectBot = (b: BotDef | null) => {
    setSelId(b?.id ?? null);
    setPlay([]);
    engineState.current = { lastAt: 0 };
    setScript(b ? botToScript(b) : "");
    setScriptDirty(false);
    setScriptErrors([]);
  };

  const create = () => {
    const n = bots.length + 1;
    const fresh: BotDef = {
      id: `bot-${Math.random().toString(36).slice(2, 10)}`,
      name: `Bot ${n}`,
      emoji: BOT_EMOJIS[(n - 1) % BOT_EMOJIS.length],
      enabled: true,
      scope: "sandbox",
      rules: STARTER_RULES.map((r, i) => ({ id: `r-${i}`, trigger: r.trigger, action: r.action })),
      createdAt: Date.now(),
      authorName: myName || "Someone",
    };
    persist([fresh, ...bots]);
    selectBot(fresh);
  };

  const pushPlay = (m: Omit<PlayMsg, "id">) => setPlay((p) => [...p.slice(-40), { ...m, id: seq.current++ }]);

  const showOutput = (out: BotOutput | null, b: BotDef) => {
    if (!out) return;
    if (out.kind === "poll") pushPlay({ from: "bot", text: "", poll: { question: out.question, options: out.options } });
    else if (out.kind === "remind") pushPlay({ from: "bot", text: `⏰ Reminder set for ${out.minutes}m: ${out.text} (playground — nothing is actually scheduled)` });
    else pushPlay({ from: "bot", text: out.text });
    void b;
  };

  const sendPlay = (raw: string) => {
    const t = raw.trim();
    if (!t || !bot) return;
    pushPlay({ from: "me", text: t });
    setDraft("");
    const out = evaluateBot(bot, { text: t, authorName: myName || "You", authorIsBot: false, fromSelf: false }, engineState.current, { appVersion: NEXUS_RELEASE.version });
    if (out) window.setTimeout(() => showOutput(out, bot), 250);
  };

  const fireEvent = (ev: "join" | "schedule") => {
    if (!bot) return;
    const out = evaluateEvent(bot, ev, engineState.current, { user: "NewMember", appVersion: NEXUS_RELEASE.version });
    pushPlay({ from: "sys", text: ev === "join" ? "— a member joined —" : "— the schedule timer fired —" });
    if (out) window.setTimeout(() => showOutput(out, bot), 250);
    else pushPlay({ from: "sys", text: "— no rule matched (or the 3-second rate limit is cooling down) —" });
  };

  const applyScript = () => {
    if (!bot) return;
    const r = scriptToBot(script, { name: bot.name, emoji: bot.emoji, authorName: bot.authorName });
    if (!r.bot) {
      setScriptErrors(r.errors);
      return;
    }
    setScriptErrors([]);
    setScriptDirty(false);
    patch(bot.id, { rules: r.bot.rules });
    setNote("Script applied — it's the same blocks underneath, nothing executable was created.");
  };

  const doImport = () => {
    const token = parseBotToken(importText) ?? importText.trim();
    const b = decodeBot(token);
    if (!b) {
      setNote("That doesn't look like a valid bot code — imports are re-validated and anything outside the block allowlist is rejected.");
      return;
    }
    persist([b, ...bots]);
    selectBot(b);
    setImportText("");
    setNote(`Imported “${b.name}” — it arrives switched OFF in the sandbox. Review its rules, then enable it.`);
  };

  const share = async (b: BotDef) => {
    const content = botMessageContent(b);
    if (!content) {
      setNote("This bot is too big to share as a code.");
      return;
    }
    try {
      await navigator.clipboard.writeText(content);
      setNote("Bot code copied — anyone can import it in this builder. It carries rules only, never code.");
    } catch {
      setNote(content);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-4">
      <div className="rounded-3xl bg-side p-4 text-sm leading-relaxed">
        <div className="flex items-center gap-2 font-bold">
          <Bot className="size-4 text-accent" /> Bot Builder
        </div>
        <p className="mt-1 text-sub">
          Bots are <b className="text-txt">declarative automations</b> — a trigger plus an action, built from blocks or the same blocks as script text. They are{" "}
          <b className="text-txt">not executable code</b>: no JavaScript, no eval, no network access, ever. That's what makes them safe to build and share. Bots live{" "}
          <b className="text-txt">on this device</b>, answer at most once every 3 seconds, and never reply to other bots or themselves.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={create} className="flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-2 text-xs font-bold text-white transition hover:bg-accent/85">
            <Plus className="size-3.5" /> New bot
          </button>
          {bots.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => selectBot(b)}
              className={cn("rounded-full px-3 py-2 text-xs font-bold transition", b.id === selId ? "bg-white/15 text-txt ring-1 ring-white/25" : "bg-black/20 text-sub hover:text-txt")}
            >
              {b.emoji} {b.name} {b.enabled ? "" : "· off"}
            </button>
          ))}
        </div>
        <div className="mt-3 flex gap-2">
          <input
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder="Paste a [bot:…] code to import"
            aria-label="Import bot code"
            className="min-w-0 flex-1 rounded-full bg-chat px-3.5 py-2 text-xs outline-none ring-accent/60 placeholder:text-sub focus:ring-2"
          />
          <button type="button" onClick={doImport} className="flex shrink-0 items-center gap-1.5 rounded-full bg-black/25 px-3.5 py-2 text-xs font-bold transition hover:bg-black/35">
            <Upload className="size-3.5" /> Import
          </button>
        </div>
        {note && <p className="mt-2 rounded-xl bg-black/25 px-3 py-2 text-xs">{note}</p>}
      </div>

      {bot && (
        <>
          <div className="flex flex-col gap-3 rounded-3xl bg-side p-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex gap-1">
                {BOT_EMOJIS.map((e) => (
                  <button key={e} type="button" onClick={() => patch(bot.id, { emoji: e })} className={cn("grid size-8 place-items-center rounded-full text-base transition", bot.emoji === e ? "bg-accent/30 ring-1 ring-accent" : "hover:bg-hover")} aria-label={`Emoji ${e}`}>
                    {e}
                  </button>
                ))}
              </div>
              <input
                value={bot.name}
                onChange={(e) => patch(bot.id, { name: e.target.value.slice(0, BOT_LIMITS.nameMax) })}
                aria-label="Bot name"
                className="min-w-0 flex-1 rounded-xl bg-chat px-3 py-2 text-sm font-bold outline-none ring-accent/60 focus:ring-2"
              />
              <label className="flex items-center gap-2 text-xs font-bold text-sub">
                <input type="checkbox" checked={bot.enabled} onChange={(e) => patch(bot.id, { enabled: e.target.checked })} className="size-4 accent-[#5865f2]" />
                Enabled
              </label>
              <button type="button" onClick={() => void share(bot)} className="flex items-center gap-1.5 rounded-full bg-black/25 px-3 py-2 text-xs font-bold transition hover:bg-black/35">
                <Copy className="size-3.5" /> Share code
              </button>
              <button
                type="button"
                onClick={() => {
                  persist(bots.filter((b) => b.id !== bot.id));
                  selectBot(null);
                }}
                className="flex items-center gap-1.5 rounded-full bg-black/25 px-3 py-2 text-xs font-bold text-dnd transition hover:bg-black/35"
              >
                <Trash2 className="size-3.5" /> Delete
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-bold text-sub">Scope:</span>
              {(["sandbox", "server"] as const).map((sc) => (
                <button
                  key={sc}
                  type="button"
                  onClick={() => patch(bot.id, { scope: sc })}
                  className={cn("rounded-full px-3 py-1.5 font-bold transition", bot.scope === sc ? "bg-accent text-white" : "bg-black/20 text-sub hover:text-txt")}
                >
                  {sc === "sandbox" ? "Playground / my view" : "A server I admin"}
                </button>
              ))}
              {bot.scope === "server" && (
                <select
                  value={bot.spaceId ?? ""}
                  onChange={(e) => patch(bot.id, { spaceId: e.target.value || undefined, channelIds: [] })}
                  aria-label="Server"
                  className="rounded-full bg-chat px-3 py-1.5 font-bold outline-none"
                >
                  <option value="">Pick a server…</option>
                  {adminSpaces.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            {bot.scope === "server" &&
              (adminSpaces.length === 0 ? (
                <p className="text-xs text-sub">You don't admin any servers here, so server scope has nowhere to run — the bot stays in the playground.</p>
              ) : bot.spaceId ? (
                <div className="flex flex-wrap gap-1.5">
                  {(channels[bot.spaceId] ?? []).map((c) => {
                    const on = (bot.channelIds ?? []).includes(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => patch(bot.id, { channelIds: on ? (bot.channelIds ?? []).filter((x) => x !== c.id) : [...(bot.channelIds ?? []), c.id] })}
                        className={cn("rounded-full px-2.5 py-1 text-xs font-bold transition", on ? "bg-accent text-white" : "bg-black/20 text-sub hover:text-txt")}
                      >
                        #{c.name || "channel"}
                      </button>
                    );
                  })}
                  <span className="w-full text-xs text-sub">Channel picks are saved with the bot on this device. In this version bots answer in the playground and your Nexus AI chat; automatic replies inside server channels are not live yet.</span>
                </div>
              ) : null)}

            <div className="flex gap-1.5 self-start rounded-full bg-black/20 p-1">
              {(["blocks", "script"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setMode(m);
                    // Regenerate from the blocks only when the script has
                    // no unapplied edits — switching tabs used to silently
                    // discard a half-edited script.
                    if (m === "script" && !scriptDirty) setScript(botToScript(bot));
                  }}
                  className={cn("rounded-full px-3 py-1 text-xs font-bold", mode === m ? "bg-accent text-white" : "text-sub")}
                >
                  {m === "blocks" ? "Blocks" : "Script"}
                </button>
              ))}
            </div>

            {mode === "blocks" ? (
              <RuleEditor bot={bot} onChange={(rules) => patch(bot.id, { rules })} />
            ) : (
              <div className="flex flex-col gap-2">
                <textarea
                  value={script}
                  onChange={(e) => {
                    setScript(e.target.value);
                    setScriptDirty(true);
                  }}
                  rows={10}
                  spellCheck={false}
                  aria-label="Bot script"
                  className="resize-y rounded-2xl bg-chat px-4 py-3 font-mono text-xs leading-relaxed outline-none ring-accent/60 focus:ring-2"
                />
                <p className="text-xs text-sub">
                  Grammar: <code>when keyword "…" [contains|exact|starts]</code> · <code>when command !name</code> · <code>when every &lt;n&gt;m</code> · <code>when on join</code> — then one action:{" "}
                  <code>reply "…"</code> · <code>poll "Q" | "A" | "B"</code> · <code>remind &lt;n&gt;m "…"</code> · <code>dice [n]</code> · <code>coin</code> · <code>appinfo</code>. Templates: {"{user} {message} {time} {date} {random:a|b}"}.
                </p>
                {scriptErrors.length > 0 && (
                  <ul className="flex flex-col gap-1 rounded-xl bg-dnd/10 px-3 py-2 text-xs text-dnd">
                    {scriptErrors.map((e, i) => (
                      <li key={i}>{e}</li>
                    ))}
                  </ul>
                )}
                <button type="button" onClick={applyScript} className="self-start rounded-full bg-accent px-4 py-2 text-xs font-bold text-white transition hover:bg-accent/85">
                  Apply script
                </button>
              </div>
            )}
          </div>

          {/* playground */}
          <div className="flex flex-col rounded-3xl bg-side p-4">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Play className="size-4 text-accent" /> Playground — test “{bot.name}” before you trust it
            </div>
            <div className="mt-3 flex max-h-72 flex-col gap-2 overflow-y-auto pr-1">
              {play.length === 0 && <p className="text-sm text-sub">Send a message — keyword and !command rules answer here, with the real 3-second rate limit and loop guard switched on.</p>}
              {play.map((m) =>
                m.from === "sys" ? (
                  <div key={m.id} className="text-center text-xs text-sub">
                    {m.text}
                  </div>
                ) : (
                  <div key={m.id} className={cn("flex", m.from === "me" ? "justify-end" : "justify-start")}>
                    <div className={cn("max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-wrap", m.from === "me" ? "bg-accent text-white" : "bg-chat")}>
                      {m.from === "bot" && (
                        <span className="mb-1 flex items-center gap-1.5 text-xs font-bold">
                          {bot.emoji} {bot.name}
                          <span className="rounded bg-accent px-1 py-px text-[9px] font-black tracking-wide text-white">BOT</span>
                        </span>
                      )}
                      {m.poll ? (
                        <span>
                          📊 <b>{m.poll.question}</b>
                          {m.poll.options.map((o) => (
                            <span key={o} className="mt-1 block rounded-lg bg-black/25 px-2.5 py-1.5 text-xs">
                              {o}
                            </span>
                          ))}
                        </span>
                      ) : (
                        m.text
                      )}
                    </div>
                  </div>
                ),
              )}
            </div>
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={() => fireEvent("join")} className="rounded-full bg-black/25 px-3 py-2 text-xs font-bold transition hover:bg-black/35">
                Simulate join
              </button>
              <button type="button" onClick={() => fireEvent("schedule")} className="rounded-full bg-black/25 px-3 py-2 text-xs font-bold transition hover:bg-black/35">
                Fire schedule
              </button>
            </div>
            <div className="mt-2 flex items-end gap-2">
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") sendPlay(draft);
                }}
                placeholder={`Message as a user… (try “hello” or “!dice”)`}
                aria-label="Playground message"
                className="min-w-0 flex-1 rounded-2xl bg-chat px-4 py-3 text-sm outline-none ring-accent/60 placeholder:text-sub focus:ring-2"
              />
              <button type="button" onClick={() => sendPlay(draft)} disabled={!draft.trim()} className="flex shrink-0 items-center gap-1.5 rounded-full bg-accent px-4 py-3 text-sm font-bold text-white transition disabled:opacity-40">
                Send
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Poll options are edited as one "A | B | C" string, but the field keeps
 * its own raw text while mounted: deriving the value from the parsed
 * options on every keystroke ate the "|" character itself (the parsed
 * options no longer contained it), so a second option could never be
 * typed. Raw text lives here; the parsed options go to the rule.
 */
function PollOptionsInput({ options, onOptions, className }: { options: string[]; onOptions: (options: string[]) => void; className?: string }) {
  const [raw, setRaw] = useState(() => options.join(" | "));
  return (
    <input
      value={raw}
      onChange={(e) => {
        setRaw(e.target.value);
        onOptions(e.target.value.split("|").map((s) => s.trim()).filter(Boolean).slice(0, BOT_LIMITS.pollOptionsMax));
      }}
      placeholder="Options, split with |"
      className={className}
      aria-label="Poll options"
    />
  );
}

/* ── block rule editor ──────────────────────────────────────────────── */

function RuleEditor({ bot, onChange }: { bot: BotDef; onChange: (rules: BotDef["rules"]) => void }) {
  const setRule = (id: string, p: Partial<BotDef["rules"][number]>) => onChange(bot.rules.map((r) => (r.id === id ? { ...r, ...p } : r)));
  const add = () => {
    if (bot.rules.length >= BOT_LIMITS.rulesMax) return;
    // Start from a VALID rule the user edits in place: an empty keyword +
    // empty template draft could never survive a reload (the sanitiser
    // drops it) and an empty "contains" keyword is a match-everything trap
    // in any unsanitised draft state.
    onChange([...bot.rules, { id: `r-${Date.now().toString(36)}`, trigger: { kind: "keyword", text: "hello", match: "contains" }, action: { kind: "reply", template: "Hi {user}!" } }]);
  };
  const input = "rounded-lg bg-chat px-2.5 py-1.5 text-xs outline-none ring-accent/60 focus:ring-2 min-w-0";
  return (
    <div className="flex flex-col gap-2">
      {bot.rules.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center gap-1.5 rounded-2xl bg-black/20 p-2.5 text-xs">
          <span className="font-black tracking-wide text-sub uppercase">When</span>
          <select
            value={r.trigger.kind}
            onChange={(e) => {
              const k = e.target.value as BotTrigger["kind"];
              const t: BotTrigger = k === "keyword" ? { kind: "keyword", text: "", match: "contains" } : k === "command" ? { kind: "command", name: "" } : k === "schedule" ? { kind: "schedule", minutes: 30 } : { kind: "join" };
              setRule(r.id, { trigger: t });
            }}
            className={input}
            aria-label="Trigger type"
          >
            <option value="keyword">keyword</option>
            <option value="command">!command</option>
            <option value="schedule">schedule</option>
            <option value="join">member joins</option>
          </select>
          {r.trigger.kind === "keyword" && (
            <>
              <input value={r.trigger.text} onChange={(e) => setRule(r.id, { trigger: { ...r.trigger, text: e.target.value } as BotTrigger })} placeholder="keyword" className={cn(input, "w-28")} aria-label="Keyword" />
              <select value={r.trigger.match} onChange={(e) => setRule(r.id, { trigger: { ...r.trigger, match: e.target.value as "contains" | "exact" | "starts" } as BotTrigger })} className={input} aria-label="Match mode">
                <option value="contains">contains</option>
                <option value="exact">exact</option>
                <option value="starts">starts with</option>
              </select>
            </>
          )}
          {r.trigger.kind === "command" && (
            <input value={r.trigger.name} onChange={(e) => setRule(r.id, { trigger: { kind: "command", name: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, "") } })} placeholder="command (no !)" className={cn(input, "w-28")} aria-label="Command name" />
          )}
          {r.trigger.kind === "schedule" && (
            <label className="flex items-center gap-1">
              every
              <input type="number" min={BOT_LIMITS.scheduleMinMinutes} max={BOT_LIMITS.scheduleMaxMinutes} value={r.trigger.minutes} onChange={(e) => setRule(r.id, { trigger: { kind: "schedule", minutes: Number(e.target.value) || 30 } })} className={cn(input, "w-16")} aria-label="Every N minutes" />
              min
            </label>
          )}
          <span className="font-black tracking-wide text-sub uppercase">Do</span>
          <select
            value={r.action.kind}
            onChange={(e) => {
              const k = e.target.value as BotAction["kind"];
              const a: BotAction =
                k === "reply" ? { kind: "reply", template: "" } : k === "poll" ? { kind: "poll", question: "", options: ["Yes", "No"] } : k === "remind" ? { kind: "remind", template: "", minutes: 10 } : k === "dice" ? { kind: "dice", sides: 6 } : k === "coin" ? { kind: "coin" } : { kind: "appinfo", topic: "version" };
              setRule(r.id, { action: a });
            }}
            className={input}
            aria-label="Action type"
          >
            <option value="reply">reply</option>
            <option value="poll">poll</option>
            <option value="remind">reminder</option>
            <option value="dice">dice roll</option>
            <option value="coin">coin flip</option>
            <option value="appinfo">app info</option>
          </select>
          {r.action.kind === "reply" && <input value={r.action.template} onChange={(e) => setRule(r.id, { action: { kind: "reply", template: e.target.value } })} placeholder="Reply — {user} {message} {time} {random:a|b}" className={cn(input, "flex-1")} aria-label="Reply template" />}
          {r.action.kind === "poll" && (
            <>
              <input value={r.action.question} onChange={(e) => setRule(r.id, { action: { ...r.action, question: e.target.value } as BotAction })} placeholder="Poll question" className={cn(input, "w-36")} aria-label="Poll question" />
              <PollOptionsInput
                key={r.id}
                options={r.action.options}
                onOptions={(options) => setRule(r.id, { action: { ...r.action, options } as BotAction })}
                className={cn(input, "flex-1")}
              />
            </>
          )}
          {r.action.kind === "remind" && (
            <>
              <input type="number" min={1} max={BOT_LIMITS.remindMaxMinutes} value={r.action.minutes} onChange={(e) => setRule(r.id, { action: { ...r.action, minutes: Number(e.target.value) || 10 } as BotAction })} className={cn(input, "w-16")} aria-label="Remind in minutes" />
              <input value={r.action.template} onChange={(e) => setRule(r.id, { action: { ...r.action, template: e.target.value } as BotAction })} placeholder="Reminder text" className={cn(input, "flex-1")} aria-label="Reminder text" />
            </>
          )}
          {r.action.kind === "dice" && (
            <label className="flex items-center gap-1">
              d
              <input type="number" min={2} max={1000} value={r.action.sides} onChange={(e) => setRule(r.id, { action: { kind: "dice", sides: Number(e.target.value) || 6 } })} className={cn(input, "w-16")} aria-label="Dice sides" />
            </label>
          )}
          {r.action.kind === "appinfo" && (
            <select value={r.action.topic} onChange={(e) => setRule(r.id, { action: { kind: "appinfo", topic: e.target.value as "version" | "status" } })} className={input} aria-label="Info topic">
              <option value="version">version</option>
              <option value="status">status</option>
            </select>
          )}
          <button type="button" onClick={() => onChange(bot.rules.filter((x) => x.id !== r.id))} className="ml-auto grid size-7 place-items-center rounded-full text-dnd hover:bg-dnd/15" aria-label="Remove rule">
            <Trash2 className="size-3.5" />
          </button>
        </div>
      ))}
      <button type="button" onClick={add} disabled={bot.rules.length >= BOT_LIMITS.rulesMax} className="self-start rounded-full bg-black/25 px-3.5 py-2 text-xs font-bold transition hover:bg-black/35 disabled:opacity-40">
        <Plus className="mr-1 inline size-3.5" /> Add rule ({bot.rules.length}/{BOT_LIMITS.rulesMax})
      </button>
    </div>
  );
}
