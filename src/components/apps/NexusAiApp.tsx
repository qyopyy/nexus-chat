"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowUp, Bot, Sparkles, Trash2 } from "lucide-react";
import { openModal, useApp, type ModalKind } from "@/store/app";
import { placeForGuide, type GuideAction } from "@/lib/guideIndex";
import { AI_STARTER_CHIPS, answerAi, type AiAction, type AiReply } from "@/lib/nexusAi";
import { evaluateBot, loadBots, type BotOutput } from "@/lib/aiBots";
import type { SubmissionKind } from "@/lib/aiSubmissions";
import { roleRank } from "@/lib/theme";
import { sendCommand } from "@/lib/phoneLink";
import { myDevices } from "@/lib/locator";
import { newestHandset } from "@/lib/phonePlugins";
import { cn } from "@/lib/utils";
import BotsBuilder from "./BotsBuilder";
import AiHelpPanel, { type AiHelpTab } from "./AiHelpPanel";

type Msg = { id: number; from: "me" | "ai" | "bot"; text: string; reply?: AiReply; botName?: string; botEmoji?: string; poll?: { question: string; options: string[] } };

const GREETING =
  "Hi, I'm Nexus AI — I run right here on your device, using Nexus's built-in guide knowledge (no external AI service is connected). Ask where anything lives, or try “open games”, “create a poll”, “report a bug”, “send an update”, “check issues” — or build your own bot in the Bots tab.";

export default function NexusAiApp({ onBack, onOpenTool }: { onBack: () => void; onOpenTool?: (tool: string) => void }) {
  const router = useRouter();
  const staff = useApp((s) => roleRank(s.userId ? s.profiles[s.userId]?.site_role : null) >= 2);
  const myId = useApp((s) => s.userId);
  const myName = useApp((s) => (s.userId ? (s.profiles[s.userId]?.display_name ?? s.profiles[s.userId]?.username ?? "") : ""));
  const conversationId = useApp((s) => s.conversationId);
  const [tab, setTab] = useState<"chat" | "bots" | "help">("chat");
  const [helpKind, setHelpKind] = useState<SubmissionKind>("bug");
  const [helpTab, setHelpTab] = useState<AiHelpTab>("check");
  const [msgs, setMsgs] = useState<Msg[]>([{ id: 0, from: "ai", text: GREETING, reply: { kind: "chat", text: "", actions: [], chips: AI_STARTER_CHIPS } }]);
  const [text, setText] = useState("");
  const [typing, setTyping] = useState(false);
  const seq = useRef(1);
  const end = useRef<HTMLDivElement>(null);
  const botEngine = useRef(new Map<string, { lastAt: number }>());

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [msgs, typing]);

  const say = (from: "me" | "ai", t: string, reply?: AiReply) => setMsgs((m) => [...m.slice(-40), { id: seq.current++, from, text: t, reply }]);

  const sayBot = (botName: string, botEmoji: string, out: BotOutput) => {
    if (out.kind === "poll") setMsgs((m) => [...m.slice(-40), { id: seq.current++, from: "bot", text: "", botName, botEmoji, poll: { question: out.question, options: out.options } }]);
    else if (out.kind === "remind") sayBotText(botName, botEmoji, `⏰ Reminder set for ${out.minutes}m: ${out.text}`);
    else sayBotText(botName, botEmoji, out.text);
  };
  const sayBotText = (botName: string, botEmoji: string, t: string) => setMsgs((m) => [...m.slice(-40), { id: seq.current++, from: "bot" as const, text: t, botName, botEmoji }]);

  /** Enabled sandbox bots get first shot at a message — the real engine,
   *  loop guard + 3s rate limit included. Returns true when a bot answered. */
  const runBots = (t: string): boolean => {
    for (const b of loadBots()) {
      if (!b.enabled || b.scope !== "sandbox") continue;
      const state = botEngine.current.get(b.id) ?? { lastAt: 0 };
      botEngine.current.set(b.id, state);
      const out = evaluateBot(b, { text: t, authorName: myName || "You", authorIsBot: false, fromSelf: false }, state);
      if (out) {
        window.setTimeout(() => sayBot(b.name, b.emoji, out), 300);
        return true;
      }
    }
    return false;
  };

  const runGuide = async (a: GuideAction) => {
    try {
      if (a.kind === "route") {
        router.push(a.to);
      } else if (a.kind === "hub") {
        const place = placeForGuide(a);
        useApp.setState({
          hub: (place?.hub ?? null) as never,
          mobileTab: place?.mobileTab ?? "chats",
          mobileSidebar: true,
          conversationId: null,
          appsTool: a.hub === "apps" ? "phonecheck" : null,
        });
      } else if (a.kind === "modal") {
        openModal(a.modal as ModalKind);
      } else {
        const list = await myDevices();
        const phone = newestHandset(list);
        if (!phone) say("ai", "No phone is linked yet. Open the Nexus app on the phone and leave it signed in.");
        else {
          await sendCommand(phone.device_id, a.command ?? "ring");
          say("ai", `Done — told ${phone.label || "your phone"}.`);
        }
      }
    } catch (e) {
      say("ai", e instanceof Error ? e.message : "That didn't work. Try again.");
    }
  };

  const run = (a: AiAction) => {
    if (a.type === "guide") void runGuide(a.action);
    else if (a.type === "appsTool") {
      if (onOpenTool) onOpenTool(a.tool);
      else useApp.setState({ hub: "apps", appsTool: a.tool, mobileTab: "apps" });
    } else if (a.type === "searchMessages") {
      useApp.setState({ hub: null, mobileTab: "chats", mobileSidebar: true });
      window.setTimeout(() => window.dispatchEvent(new CustomEvent("nexus:global-search", { detail: { query: a.query } })), 60);
    } else if (a.type === "panel") {
      if (a.panel === "help") {
        const kind = a.label.toLowerCase().includes("update") ? "update" : "bug";
        setHelpKind(kind);
        setHelpTab(kind);
      }
      setTab(a.panel);
    } else if (a.type === "checkIssues") {
      // Must open the panel ON the Check tab — it used to inherit the
      // default helpKind ("bug"), so "Check issues" opened the bug form.
      setHelpTab("check");
      setTab("help");
    } else if (a.type === "createPoll") {
      if (!conversationId) {
        say("ai", "Open a chat first, then ask me again — the poll creator opens right in that chat.");
        return;
      }
      useApp.setState({ hub: null, mobileTab: "chats" });
      window.setTimeout(() => window.dispatchEvent(new CustomEvent("nexus:create-poll", { detail: { conversationId } })), 60);
    }
  };

  const send = (raw: string) => {
    const t = raw.trim();
    if (!t || typing) return;
    say("me", t);
    setText("");
    // A user's own sandbox bot may answer first (bots never see bot/AI
    // messages, so they can't chain or loop — see aiBots loop guard).
    if (runBots(t)) return;
    setTyping(true);
    window.setTimeout(() => {
      setTyping(false);
      const reply = answerAi(t, { staff });
      say("ai", reply.text, reply);
    }, 450);
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-chat">
      <div className="flex items-center gap-3 border-b border-black/25 px-4 py-3">
        <button type="button" onClick={onBack} className="grid size-9 place-items-center rounded-full text-sub hover:bg-hover hover:text-txt" aria-label="Back to Apps">
          <ArrowLeft className="size-5" />
        </button>
        <span className="grid size-10 place-items-center rounded-2xl bg-accent text-white">
          <Bot className="size-5" />
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="font-bold">Nexus AI</div>
          <div className="truncate text-xs text-sub">On-device assistant · built-in guide knowledge · nothing leaves your device to answer</div>
        </div>
        <button
          type="button"
          onClick={() => setMsgs([{ id: 0, from: "ai", text: GREETING, reply: { kind: "chat", text: "", actions: [], chips: AI_STARTER_CHIPS } }])}
          className="grid size-9 place-items-center rounded-full text-sub hover:bg-hover hover:text-txt"
          aria-label="Clear chat"
          title="Clear chat"
        >
          <Trash2 className="size-4" />
        </button>
      </div>

      <div className="flex gap-1.5 border-b border-black/25 px-4 py-2">
        {(
          [
            ["chat", "Chat"],
            ["bots", "Bots"],
            ["help", "Updates & issues"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={cn("rounded-full px-3.5 py-1.5 text-xs font-bold transition", tab === id ? "bg-accent text-white" : "bg-black/20 text-sub hover:text-txt")}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "bots" && (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <BotsBuilder myName={myName} myId={myId} />
        </div>
      )}
      {tab === "help" && (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <AiHelpPanel myName={myName} initialKind={helpKind} initialTab={helpTab} />
        </div>
      )}

      {tab === "chat" && (
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <div className="mx-auto flex max-w-2xl flex-col gap-3">
          {msgs.map((m) => (
            <div key={m.id} className={cn("flex", m.from === "me" ? "justify-end" : "justify-start")}>
              <div className={cn("max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-wrap", m.from === "me" ? "bg-accent text-white" : "bg-side")}>
                {m.from === "ai" && <Sparkles className="mr-1.5 inline size-3.5 text-accent" aria-hidden />}
                {m.from === "bot" && (
                  <span className="mb-1 flex items-center gap-1.5 text-xs font-bold">
                    {m.botEmoji} {m.botName}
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
                {m.reply && m.reply.actions.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {m.reply.actions.map((a, i) => (
                      <button key={i} type="button" onClick={() => run(a)} className="rounded-full bg-accent px-3 py-1.5 text-xs font-bold text-white transition hover:bg-accent/85">
                        {a.label}
                      </button>
                    ))}
                  </div>
                )}
                {m.reply && m.reply.chips.length > 0 && m.id === msgs[msgs.length - 1].id && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {m.reply.chips.slice(0, 6).map((c) => (
                      <button key={c} type="button" onClick={() => send(c)} className="rounded-full bg-black/20 px-2.5 py-1 text-xs font-semibold transition hover:bg-black/30">
                        {c}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
          {typing && (
            <div className="flex justify-start" aria-live="polite">
              <div className="flex items-center gap-1 rounded-2xl bg-side px-3.5 py-3">
                {[0, 150, 300].map((d) => (
                  <span key={d} className="size-1.5 animate-bounce rounded-full bg-sub" style={{ animationDelay: `${d}ms` }} />
                ))}
              </div>
            </div>
          )}
          <div ref={end} />
        </div>
      </div>
      )}

      {tab === "chat" && (
      <div className="border-t border-black/25 p-3 pb-safe-3">
        <div className="mx-auto flex max-w-2xl items-end gap-2">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(text);
              }
            }}
            rows={1}
            placeholder="Ask Nexus AI…"
            aria-label="Ask Nexus AI"
            className="max-h-32 min-h-11 min-w-0 flex-1 resize-none rounded-2xl bg-side px-4 py-3 text-[15px] outline-none ring-accent/60 placeholder:text-sub focus:ring-2"
          />
          <button
            type="button"
            onClick={() => send(text)}
            disabled={!text.trim()}
            className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-white transition active:scale-90 disabled:opacity-40"
            aria-label="Send"
          >
            <ArrowUp className="size-5" />
          </button>
        </div>
      </div>
      )}
    </div>
  );
}
