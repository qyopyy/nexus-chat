"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUp, Compass, Sparkles, X } from "lucide-react";
import { openModal, useApp, type ModalKind } from "@/store/app";
import { roleRank } from "@/lib/theme";
import { sendCommand } from "@/lib/phoneLink";
import { myDevices } from "@/lib/locator";
import { askGuide, placeForGuide, starter, type GuideAction, type GuideReply } from "@/lib/guideIndex";
import { useLang, useT } from "@/lib/i18n/store";
import { loadGuardState, noteTranslateFailure, noteTranslateSuccess, translateDown } from "@/lib/translateGuard";
import { newestHandset } from "@/lib/phonePlugins";
import { cn } from "@/lib/utils";
import UiTranslator from "@/components/i18n/UiTranslator";

type Msg = { id: number; from: "me" | "ai"; text: string; reply?: GuideReply };

const OPEN_EVENT = "nexus:guide";
export const openGuide = () => window.dispatchEvent(new Event(OPEN_EVENT));

/** One sheet for every app. The sidebar card opens it; no floating button. */
export function GuideHost() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => setOpen(true);
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA") return;
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener(OPEN_EVENT, on);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener(OPEN_EVENT, on);
      window.removeEventListener("keydown", key);
    };
  }, []);
  return (
    <>
      <UiTranslator />
      {/* No floating corner button: it overlapped other apps' UI (removed at
          Martin's request). The Guide opens from the sidebar launcher card,
          from Apps, or with Ctrl/⌘ J. */}
      {open && <GuideSheet onClose={() => setOpen(false)} />}
    </>
  );
}

/** The home-screen card. The sheet itself lives in GuideHost so every app shares one chat. */
export default function GuideLauncher() {
  const t = useT();
  return (
    <button
      type="button"
      onClick={() => openGuide()}
      title="Nexus Guide (Ctrl/⌘ J)"
      className="mx-2 mt-2 flex w-[calc(100%-1rem)] items-center gap-2 rounded-2xl bg-rail px-3 py-2 text-left text-sm text-sub transition hover:bg-hover hover:text-txt"
    >
      <span className="grid size-7 place-items-center rounded-full bg-accent text-white">
        <Sparkles className="size-4" />
      </span>
      <span className="flex-1 truncate">{t("Ask Nexus Guide — where is…?")}</span>
      <kbd className="hidden rounded bg-black/20 px-1.5 text-[0.7rem] sm:block">⌘J</kbd>
    </button>
  );
}

async function inLanguage(answer: string, question: string, lang: string) {
  if (lang === "en") return answer;
  // Translate guard (1.110.0): the Guide's answers are written locally,
  // only their translation rides the AI route. While that route is
  // known-down, skip the call entirely and show the English answer —
  // the Guide keeps working, quietly.
  if (translateDown(loadGuardState())) return answer;
  try {
    const r = await fetch("/api/assistant", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ lang, question, answer }),
    });
    if (!r.ok) {
      noteTranslateFailure();
      return answer;
    }
    const j = (await r.json()) as { text?: string };
    if (typeof j.text === "string" && j.text.trim()) {
      noteTranslateSuccess();
      return j.text.trim();
    }
    return answer;
  } catch {
    noteTranslateFailure();
    return answer;
  }
}

async function ringPhone(command: "ring" | "find_stop" | "locate" = "ring"): Promise<string> {
  const list = await myDevices();
  const phone = newestHandset(list);
  if (!phone) return "No phone is linked yet. Open the Nexus app on the phone and leave it signed in.";
  await sendCommand(phone.device_id, command);
  const name = phone.label || "your phone";
  if (command === "find_stop") return `Told ${name} to stop ringing.`;
  if (command === "locate") return `Asked ${name} for a fresh location. Keep the app open.`;
  return `Ringing ${name}. Keep the Nexus app open on that phone — the screen flashes, it buzzes, and a banner plays a sound.`;
}

function GuideSheet({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const t = useT();
  const lang = useLang((s) => s.lang);
  const staff = useApp((s) => roleRank(s.userId ? s.profiles[s.userId]?.site_role : null) >= 2);
  const [msgs, setMsgs] = useState<Msg[]>(() => [
    { id: 0, from: "ai", text: t("Hi, I'm the Nexus Guide. Ask where anything is, tell me to open it, or give me a goal — I'll ask what I need."), reply: { kind: "chat", text: "", hits: [], choices: starter(false), actions: [] } },
  ]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const seq = useRef(1);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [msgs]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);

  const say = (from: "me" | "ai", t: string, reply?: GuideReply) => setMsgs((m) => [...m.slice(-40), { id: seq.current++, from, text: t, reply }]);

  const run = async (a: GuideAction) => {
    try {
      if (a.kind === "route") {
        onClose();
        router.push(a.to);
      } else if (a.kind === "hub") {
        onClose();
        const place = placeForGuide(a);
        useApp.setState({
          hub: (place?.hub ?? null) as never,
          mobileTab: place?.mobileTab ?? "chats",
          mobileSidebar: true,
          conversationId: null,
          appsTool: a.hub === "apps" ? "phonecheck" : null,
        });
      } else if (a.kind === "modal") {
        onClose();
        openModal(a.modal as ModalKind);
      } else {
        setBusy(true);
        say("ai", await ringPhone(a.command ?? "ring"));
      }
    } catch (e) {
      say("ai", e instanceof Error ? e.message : "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const send = (raw: string) => {
    const q = raw.trim();
    if (!q || busy) return;
    setText("");
    say("me", q);
    const r = askGuide(q, { staff });
    void (async () => {
      const spoken = await inLanguage(r.text, q, lang);
      say("ai", spoken, r);
      if (r.kind === "do" && r.actions[0]) void run(r.actions[0]);
    })();
  };

  return (
    <div className="fixed inset-0 z-[85] grid place-items-end bg-black/60 sm:place-items-center" onClick={onClose}>
      <div className="flex h-[85dvh] w-full max-w-lg animate-pop flex-col overflow-hidden rounded-t-3xl bg-menu text-txt shadow-2xl ring-1 ring-white/10 sm:h-[36rem] sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 px-4 pt-4 pb-2">
          <span className="grid size-8 place-items-center rounded-full bg-accent text-white">
            <Compass className="size-4" />
          </span>
          <h2 className="flex-1 text-lg font-bold">{t("Nexus Guide")}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-9 place-items-center rounded-full text-sub hover:bg-hover">
            <X className="size-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-3">
          {msgs.map((m, i) => {
            const last = i === msgs.length - 1;
            const r = m.reply;
            return (
              <div key={m.id} className={cn("flex flex-col gap-1.5", m.from === "me" ? "items-end" : "items-start")}>
                {m.text && (
                  <div className={cn("max-w-[88%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap", m.from === "me" ? "bg-accent text-white" : "bg-rail")}>{m.text}</div>
                )}
                {last && r && r.kind !== "do" && r.actions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {r.actions.map((a) => (
                      <button key={a.label} type="button" onClick={() => void run(a)} className="rounded-full bg-accent px-3 py-1 text-xs font-semibold text-white">
                        {a.label} →
                      </button>
                    ))}
                  </div>
                )}
                {last && r?.choices && r.choices.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {r.choices.map((c) => (
                      <button key={c} type="button" onClick={() => send(c)} className="rounded-full bg-rail px-3 py-1 text-xs font-medium text-sub ring-1 ring-white/10 hover:text-txt">
                        {c}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          <div ref={end} />
        </div>
        <form
          className="flex items-center gap-2 border-t border-white/10 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            send(text);
          }}
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t("Where is… / open… / ring my phone")}
            maxLength={300}
            autoFocus
            className="min-w-0 flex-1 rounded-full bg-rail px-4 py-2 text-sm outline-none placeholder:text-sub"
          />
          <button type="submit" disabled={!text.trim() || busy} aria-label="Send" className="grid size-9 place-items-center rounded-full bg-accent text-white disabled:opacity-40">
            <ArrowUp className="size-5" />
          </button>
        </form>
      </div>
    </div>
  );
}


