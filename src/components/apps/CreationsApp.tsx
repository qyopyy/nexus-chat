"use client";

import { useMemo, useState } from "react";
import { ArrowLeft, BadgeCheck, Link2, Play, Plus, Send, Sparkles, Trash2, X } from "lucide-react";
import {
  CREATION_KINDS,
  canCreateCreation,
  cleanText,
  creationMessageContent,
  decodeCreation,
  loadCreations,
  loadSuggestions,
  makeCreation,
  markSuggestionSent,
  parseCreationToken,
  saveCreations,
  saveSuggestion,
  type Creation,
  type CreationKind,
  type PollPackData,
  type QuizData,
  type SoundPackData,
  type StickerData,
  type ThemeData,
  type ToneSpec,
} from "@/lib/creations";
import { myRank } from "@/lib/admin";
import { sendMessage } from "@/lib/data";
import { supabase } from "@/lib/supabase";
import { toast, useApp } from "@/store/app";
import { cn } from "@/lib/utils";
import CreationCard, { playTone } from "@/components/chat/CreationCard";

const inp = "w-full rounded-xl bg-black/25 px-3 py-2.5 text-sm outline-none ring-accent/60 placeholder:text-sub focus:ring-2";
const lbl = "mb-1 block text-xs font-semibold tracking-wide text-sub uppercase";

type Draft =
  | { kind: "theme"; accent: string; bg: string; panel: string }
  | { kind: "soundpack"; tones: ToneSpec[] }
  | { kind: "quiz"; questions: { q: string; options: string[]; answer: number }[] }
  | { kind: "pollpack"; polls: { q: string; options: string[] }[] }
  | { kind: "stickers"; text: string };

function emptyDraft(kind: CreationKind): Draft {
  switch (kind) {
    case "theme":
      return { kind, accent: "#5865f2", bg: "#11131a", panel: "#1e1f22" };
    case "soundpack":
      return { kind, tones: [{ label: "Pop", freq: 660, wave: "sine", ms: 300 }] };
    case "quiz":
      return { kind, questions: [{ q: "", options: ["", ""], answer: 0 }] };
    case "pollpack":
      return { kind, polls: [{ q: "", options: ["", ""] }] };
    case "stickers":
      return { kind, text: "🔥 💎" };
  }
}

function draftData(d: Draft): unknown {
  switch (d.kind) {
    case "theme":
      return { accent: d.accent, bg: d.bg, panel: d.panel };
    case "soundpack":
      return { tones: d.tones };
    case "quiz":
      return { questions: d.questions };
    case "pollpack":
      return { polls: d.polls };
    case "stickers":
      return { emojis: d.text.split(/\s+/).filter(Boolean) };
  }
}

export default function CreationsApp({ onBack }: { onBack: () => void }) {
  const me = useApp((s) => s.userId);
  const myName = useApp((s) => (s.userId ? s.profiles[s.userId]?.display_name ?? "Me" : "Me"));
  const conversationId = useApp((s) => s.conversationId);
  const rank = myRank();
  const [mine, setMine] = useState<Creation[]>(() => loadCreations());
  const [kind, setKind] = useState<CreationKind | null>(null);
  const [name, setName] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [importText, setImportText] = useState("");
  const [sgKind, setSgKind] = useState<"feature" | "bug">("feature");
  const [sgTitle, setSgTitle] = useState("");
  const [sgBody, setSgBody] = useState("");
  const [suggestions, setSuggestions] = useState(() => loadSuggestions());
  const gate = canCreateCreation(mine.filter((c) => c.authorId === me), rank);

  const persist = (next: Creation[]) => {
    setMine(next);
    saveCreations(next);
  };

  const startCreate = (k: CreationKind) => {
    if (!gate.ok) {
      toast(`Daily limit reached (${gate.limit}/day for regular accounts). Founders & moderators are exempt.`, "error");
      return;
    }
    setKind(k);
    setDraft(emptyDraft(k));
    setName("");
  };

  const save = () => {
    if (!kind || !draft || !me) return;
    const c = makeCreation({ kind, name, authorId: me, authorName: myName, rank, data: draftData(draft) });
    if (!c) {
      toast("Fill in a name and valid template fields first", "error");
      return;
    }
    persist([c, ...mine]);
    setKind(null);
    setDraft(null);
    toast(c.official ? "Creation saved — Official ✨" : "Creation saved", "success");
  };

  const share = async (c: Creation) => {
    const content = creationMessageContent(c);
    if (!content) {
      toast("That creation is too big to share as a message", "error");
      return;
    }
    if (conversationId) {
      await sendMessage(conversationId, content);
      toast("Shared to the open chat", "success");
    } else {
      try {
        await navigator.clipboard.writeText(content);
        toast("Share code copied — anyone can import it in Creations", "success");
      } catch {
        toast("Open a chat to share it there", "info");
      }
    }
  };

  const doImport = () => {
    const token = parseCreationToken(importText) ?? importText.trim();
    const c = decodeCreation(token);
    if (!c) {
      toast("That doesn't look like a valid creation code", "error");
      return;
    }
    if (!mine.some((x) => x.id === c.id)) persist([c, ...mine]);
    setImportText("");
    toast(`Imported “${c.name}”`, "success");
  };

  const applyTheme = (c: Creation) => {
    const d = c.data as ThemeData;
    document.documentElement.style.setProperty("--color-accent", d.accent);
    try {
      localStorage.setItem("nexus.creations.activeTheme", c.id);
    } catch { /* ignore */ }
    toast(`Theme “${c.name}” applied on this device`, "success");
  };

  const submitSuggestion = async () => {
    const title = cleanText(sgTitle, 120);
    const body = cleanText(sgBody, 1000);
    if (title.length < 3 || body.length < 10) {
      toast("Give it a title (3+) and a few details (10+ characters)", "error");
      return;
    }
    const saved = saveSuggestion({ kind: sgKind, title, body, sent: false });
    setSuggestions(loadSuggestions());
    setSgTitle("");
    setSgBody("");
    // best-effort delivery to staff through the existing support-ticket flow
    try {
      const { data } = await supabase.auth.getSession();
      const user = data.session?.user;
      if (user?.email && data.session?.access_token) {
        const r = await fetch("/api/support/ticket", {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${data.session.access_token}` },
          body: JSON.stringify({
            name: myName,
            email: user.email,
            category: sgKind === "bug" ? "bug" : "general",
            subject: `[${sgKind === "bug" ? "Bug" : "Feature idea"}] ${title}`,
            message: body,
            website: "",
          }),
        });
        if (r.ok) {
          markSuggestionSent(saved.id);
          setSuggestions(loadSuggestions());
          toast("Sent to the Nexus team — thank you!", "success");
          return;
        }
      }
      toast("Saved on this device — sign-in email needed to send it to staff", "info");
    } catch {
      toast("Saved on this device", "info");
    }
  };

  const previewCreation = useMemo(() => (preview ? mine.find((c) => c.id === preview) ?? null : null), [preview, mine]);

  return (
    <div className="flex h-full min-h-0 flex-col bg-chat">
      <div className="flex items-center gap-3 border-b border-black/25 px-4 py-3">
        <button type="button" onClick={onBack} className="grid size-9 place-items-center rounded-full text-sub hover:bg-hover hover:text-txt" aria-label="Back to Apps">
          <ArrowLeft className="size-5" />
        </button>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="font-bold">Community Creations</div>
          <div className="truncate text-xs text-sub">
            Build little add-ons from safe templates — no code. {gate.limit ? `${gate.used}/${gate.limit} created today` : "Staff account: no daily limit"}
          </div>
        </div>
        <Sparkles className="size-5 text-accent" />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="mx-auto flex max-w-3xl flex-col gap-5">
          {/* create */}
          {!kind && (
            <section>
              <h3 className="mb-2 text-sm font-bold tracking-wide text-sub uppercase">Create something</h3>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {CREATION_KINDS.map((k) => (
                  <button key={k.id} type="button" onClick={() => startCreate(k.id)} className="rounded-2xl bg-side p-3.5 text-left transition hover:bg-hover">
                    <span className="text-2xl" aria-hidden>{k.emoji}</span>
                    <span className="mt-1 block font-bold">{k.label}</span>
                    <span className="block text-xs text-sub">{k.blurb}</span>
                  </button>
                ))}
              </div>
              {!gate.ok && <p className="mt-2 text-xs text-idle">Daily limit reached for regular accounts — founders & moderators are exempt.</p>}
            </section>
          )}

          {kind && draft && (
            <section className="rounded-2xl bg-side p-4">
              <div className="mb-3 flex items-center gap-2">
                <h3 className="flex-1 font-bold">New {CREATION_KINDS.find((k) => k.id === kind)?.label}</h3>
                <button type="button" onClick={() => { setKind(null); setDraft(null); }} className="grid size-8 place-items-center rounded-full text-sub hover:bg-hover" aria-label="Cancel">
                  <X className="size-4" />
                </button>
              </div>
              <label className={lbl}>Name</label>
              <input className={inp} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="My creation" />
              <div className="mt-3">
                <DraftEditor draft={draft} onChange={setDraft} />
              </div>
              <button type="button" onClick={save} className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-white">
                <Plus className="size-4" /> Save creation
              </button>
            </section>
          )}

          {/* mine */}
          <section>
            <h3 className="mb-2 text-sm font-bold tracking-wide text-sub uppercase">Your creations</h3>
            {mine.length === 0 && <p className="text-sm text-sub">Nothing yet — make your first theme, quiz or sticker pack above.</p>}
            <div className="flex flex-col gap-2">
              {mine.map((c) => (
                <div key={c.id} className="flex items-center gap-3 rounded-2xl bg-side px-3.5 py-3">
                  <span className="text-2xl" aria-hidden>{CREATION_KINDS.find((k) => k.id === c.kind)?.emoji}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <span className="truncate">{c.name}</span>
                      {c.official && (
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[#f0b232]/20 px-1.5 py-0.5 text-[10px] font-black text-[#f0b232]">
                          <BadgeCheck className="size-3" /> OFFICIAL
                        </span>
                      )}
                    </div>
                    <div className="truncate text-xs text-sub">{CREATION_KINDS.find((k) => k.id === c.kind)?.label} · by {c.authorName}</div>
                  </div>
                  {c.kind === "theme" && (
                    <button type="button" onClick={() => applyTheme(c)} className="shrink-0 rounded-full bg-black/25 px-3 py-1.5 text-xs font-bold hover:bg-black/35">Use theme</button>
                  )}
                  {c.kind === "soundpack" && (
                    <button type="button" onClick={() => (c.data as SoundPackData).tones.forEach((t, i) => window.setTimeout(() => playTone(t), i * 260))} className="grid size-9 shrink-0 place-items-center rounded-full bg-black/25" aria-label="Play sound pack">
                      <Play className="size-4" />
                    </button>
                  )}
                  {c.kind === "stickers" && <span className="max-w-28 truncate text-lg">{(c.data as StickerData).emojis.slice(0, 4).join(" ")}</span>}
                  <button type="button" onClick={() => setPreview(preview === c.id ? null : c.id)} className="shrink-0 rounded-full bg-black/25 px-3 py-1.5 text-xs font-bold hover:bg-black/35">Preview</button>
                  <button type="button" onClick={() => void share(c)} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-accent px-3 py-1.5 text-xs font-bold text-white">
                    <Send className="size-3" /> Share
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${c.name}`}
                    onClick={() => persist(mine.filter((x) => x.id !== c.id))}
                    className="grid size-9 shrink-0 place-items-center rounded-full text-sub hover:bg-hover hover:text-dnd"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              ))}
            </div>
            {previewCreation && (
              <div className="mt-3">
                <CreationCard encoded={creationMessageContent(previewCreation)?.slice(10, -1) ?? ""} conversationId={conversationId ?? ""} />
              </div>
            )}
          </section>

          {/* import */}
          <section className="rounded-2xl bg-side p-4">
            <h3 className="mb-1 font-bold">Import a creation</h3>
            <p className="mb-2 text-xs text-sub">Paste a share code (or a message containing one). Imports are checked and cleaned before they land.</p>
            <div className="flex gap-2">
              <input className={inp} value={importText} onChange={(e) => setImportText(e.target.value)} placeholder="[creation:…] share code" aria-label="Creation share code" />
              <button type="button" onClick={doImport} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-accent px-4 text-sm font-bold text-white">
                <Link2 className="size-4" /> Import
              </button>
            </div>
          </section>

          {/* suggest an update */}
          <section className="rounded-2xl bg-side p-4">
            <h3 className="mb-1 font-bold">Suggest an update</h3>
            <p className="mb-3 text-xs text-sub">Feature ideas and bug reports go to the Nexus team through the support flow; a copy stays on this device.</p>
            <div className="mb-2 flex gap-1.5">
              {(["feature", "bug"] as const).map((k) => (
                <button key={k} type="button" onClick={() => setSgKind(k)} className={cn("rounded-full px-3 py-1.5 text-xs font-bold capitalize", sgKind === k ? "bg-accent text-white" : "bg-black/25 text-sub")}>
                  {k === "feature" ? "💡 Feature" : "🐛 Bug"}
                </button>
              ))}
            </div>
            <label className={lbl}>Title</label>
            <input className={inp} value={sgTitle} maxLength={120} onChange={(e) => setSgTitle(e.target.value)} placeholder={sgKind === "bug" ? "What broke?" : "What should Nexus do?"} />
            <label className={cn(lbl, "mt-3")}>Details</label>
            <textarea className={inp} rows={3} value={sgBody} maxLength={1000} onChange={(e) => setSgBody(e.target.value)} placeholder="A few details help a lot…" />
            <button type="button" onClick={() => void submitSuggestion()} className="mt-3 rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-white">
              Send suggestion
            </button>
            {suggestions.length > 0 && (
              <div className="mt-3 flex flex-col gap-1">
                {suggestions.slice(0, 5).map((s) => (
                  <div key={s.id} className="flex items-center gap-2 text-xs text-sub">
                    <span>{s.kind === "bug" ? "🐛" : "💡"}</span>
                    <span className="min-w-0 flex-1 truncate">{s.title}</span>
                    <span>{s.sent ? "sent to staff" : "saved on device"}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function DraftEditor({ draft, onChange }: { draft: Draft; onChange: (d: Draft) => void }) {
  if (draft.kind === "theme") {
    return (
      <div className="grid grid-cols-3 gap-2">
        {(["accent", "bg", "panel"] as const).map((k) => (
          <label key={k} className="block">
            <span className={lbl}>{k}</span>
            <span className="flex items-center gap-2">
              <input type="color" value={draft[k]} onChange={(e) => onChange({ ...draft, [k]: e.target.value })} className="h-10 w-12 shrink-0 cursor-pointer rounded-lg bg-black/25 p-1" aria-label={`${k} colour`} />
              <span className="text-xs text-sub">{draft[k]}</span>
            </span>
          </label>
        ))}
      </div>
    );
  }
  if (draft.kind === "stickers") {
    return (
      <>
        <label className={lbl}>Emojis (space separated, up to 24)</label>
        <input className={inp} value={draft.text} onChange={(e) => onChange({ ...draft, text: e.target.value })} placeholder="🔥 💎 🚀" />
      </>
    );
  }
  if (draft.kind === "soundpack") {
    return (
      <div className="flex flex-col gap-2">
        {draft.tones.map((t, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <input className={cn(inp, "w-28")} value={t.label} maxLength={24} onChange={(e) => onChange({ ...draft, tones: draft.tones.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} aria-label="Tone name" />
            <input type="range" min={30} max={2000} value={t.freq} onChange={(e) => onChange({ ...draft, tones: draft.tones.map((x, j) => (j === i ? { ...x, freq: Number(e.target.value) } : x)) })} aria-label="Frequency" className="min-w-24 flex-1" />
            <span className="w-16 text-xs text-sub">{t.freq} Hz</span>
            <select value={t.wave} onChange={(e) => onChange({ ...draft, tones: draft.tones.map((x, j) => (j === i ? { ...x, wave: e.target.value as OscillatorType } : x)) })} className="rounded-lg bg-black/25 px-2 py-2 text-sm" aria-label="Waveform">
              {["sine", "square", "triangle", "sawtooth"].map((w) => (
                <option key={w} value={w}>{w}</option>
              ))}
            </select>
            <button type="button" onClick={() => playTone(t)} className="grid size-9 place-items-center rounded-full bg-black/25" aria-label="Preview tone">
              <Play className="size-4" />
            </button>
            {draft.tones.length > 1 && (
              <button type="button" onClick={() => onChange({ ...draft, tones: draft.tones.filter((_, j) => j !== i) })} className="grid size-9 place-items-center rounded-full text-sub hover:text-dnd" aria-label="Remove tone">
                <Trash2 className="size-4" />
              </button>
            )}
          </div>
        ))}
        {draft.tones.length < 8 && (
          <button type="button" onClick={() => onChange({ ...draft, tones: [...draft.tones, { label: "Tone", freq: 440, wave: "sine", ms: 300 }] })} className="self-start rounded-full bg-black/25 px-3 py-1.5 text-xs font-bold">
            + Add tone
          </button>
        )}
      </div>
    );
  }
  if (draft.kind === "quiz") {
    return (
      <div className="flex flex-col gap-3">
        {draft.questions.map((q, qi) => (
          <div key={qi} className="rounded-xl bg-black/20 p-3">
            <input className={inp} value={q.q} maxLength={140} onChange={(e) => onChange({ ...draft, questions: draft.questions.map((x, j) => (j === qi ? { ...x, q: e.target.value } : x)) })} placeholder={`Question ${qi + 1}`} />
            <div className="mt-2 grid grid-cols-2 gap-2">
              {q.options.map((o, oi) => (
                <label key={oi} className="flex items-center gap-1.5">
                  <input type="radio" name={`ans-${qi}`} checked={q.answer === oi} onChange={() => onChange({ ...draft, questions: draft.questions.map((x, j) => (j === qi ? { ...x, answer: oi } : x)) })} aria-label={`Mark option ${oi + 1} correct`} />
                  <input className={inp} value={o} maxLength={60} onChange={(e) => onChange({ ...draft, questions: draft.questions.map((x, j) => (j === qi ? { ...x, options: x.options.map((y, k) => (k === oi ? e.target.value : y)) } : x)) })} placeholder={`Option ${oi + 1}`} />
                </label>
              ))}
            </div>
            <div className="mt-2 flex gap-2">
              {q.options.length < 4 && (
                <button type="button" className="text-xs font-bold text-accent" onClick={() => onChange({ ...draft, questions: draft.questions.map((x, j) => (j === qi ? { ...x, options: [...x.options, ""] } : x)) })}>
                  + Option
                </button>
              )}
              {draft.questions.length > 1 && (
                <button type="button" className="text-xs font-bold text-dnd" onClick={() => onChange({ ...draft, questions: draft.questions.filter((_, j) => j !== qi) })}>
                  Remove question
                </button>
              )}
            </div>
          </div>
        ))}
        {draft.questions.length < 12 && (
          <button type="button" onClick={() => onChange({ ...draft, questions: [...draft.questions, { q: "", options: ["", ""], answer: 0 }] })} className="self-start rounded-full bg-black/25 px-3 py-1.5 text-xs font-bold">
            + Add question
          </button>
        )}
      </div>
    );
  }
  // pollpack
  return (
    <div className="flex flex-col gap-3">
      {draft.polls.map((p, pi) => (
        <div key={pi} className="rounded-xl bg-black/20 p-3">
          <input className={inp} value={p.q} maxLength={140} onChange={(e) => onChange({ ...draft, polls: draft.polls.map((x, j) => (j === pi ? { ...x, q: e.target.value } : x)) })} placeholder={`Poll ${pi + 1} question`} />
          <div className="mt-2 grid grid-cols-2 gap-2">
            {p.options.map((o, oi) => (
              <input key={oi} className={inp} value={o} maxLength={60} onChange={(e) => onChange({ ...draft, polls: draft.polls.map((x, j) => (j === pi ? { ...x, options: x.options.map((y, k) => (k === oi ? e.target.value : y)) } : x)) })} placeholder={`Option ${oi + 1}`} />
            ))}
          </div>
          {p.options.length < 6 && (
            <button type="button" className="mt-2 text-xs font-bold text-accent" onClick={() => onChange({ ...draft, polls: draft.polls.map((x, j) => (j === pi ? { ...x, options: [...x.options, ""] } : x)) })}>
              + Option
            </button>
          )}
        </div>
      ))}
      {draft.polls.length < 6 && (
        <button type="button" onClick={() => onChange({ ...draft, polls: [...draft.polls, { q: "", options: ["", ""] }] })} className="self-start rounded-full bg-black/25 px-3 py-1.5 text-xs font-bold">
          + Add poll
        </button>
      )}
    </div>
  );
}
