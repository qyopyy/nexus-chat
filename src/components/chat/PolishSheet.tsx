"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Languages, Sparkles, Wand2 } from "lucide-react";
import Sheet from "@/components/ui/Sheet";
import { addWriteHistory, applyAllIssues, checkText, loadWriteHistory, WRITE_HISTORY_KEY } from "@/lib/writeCheck";
import { rewriteWithAi } from "@/lib/writeAi";
import { identifyLanguage } from "@/lib/speechLangs";
import { translateSupported } from "@/lib/chatTranslate";
import { draftTargets, translateTo, useCanTranslate } from "./MessageLanguage";

/**
 * Composer "Polish" (1.88.0) — the Grammarly-in-chat moment.
 *
 * Runs the Nexus Write on-device checker over the current draft, shows the
 * corrected preview, and (when the server AI is configured) offers a
 * professional tone pass. Accepting writes the result back into the draft;
 * nothing is sent anywhere until the user sends the message themselves.
 * When the AI isn't set up the sheet says so and the on-device fix stands.
 *
 * 1.101.0 adds Translate: the draft in another language, to read before it
 * replaces the draft. Same translation path as voice typing and messages.
 */
export default function PolishSheet({
  open,
  draft,
  onClose,
  onAccept,
}: {
  open: boolean;
  draft: string;
  onClose: () => void;
  onAccept: (text: string) => void;
}) {
  const issues = useMemo(() => (open ? checkText(draft) : []), [open, draft]);
  const fixable = useMemo(() => issues.filter((i) => i.suggestion !== null), [issues]);
  const fixed = useMemo(() => applyAllIssues(draft, issues), [draft, issues]);
  const [aiText, setAiText] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Translate (1.101.0): the draft's own language is left out of the list. Only there where something can translate (1.102.0).
  const canTranslate = useCanTranslate();
  const draftLang = useMemo(() => (open ? (identifyLanguage(draft)?.code ?? null) : null), [open, draft]);
  const targets = useMemo(() => (open ? draftTargets(draftLang) : []), [open, draftLang]);
  const [trLang, setTrLang] = useState("");
  const [trText, setTrText] = useState<string | null>(null);
  const [trNote, setTrNote] = useState<string | null>(null);
  const [trBusy, setTrBusy] = useState(false);
  const target = targets.some((l) => l.code === trLang) ? trLang : (targets[0]?.code ?? "en");

  useEffect(() => {
    if (open) {
      setAiText(null);
      setNote(null);
      setBusy(false);
      setTrText(null);
      setTrNote(null);
      setTrBusy(false);
    }
  }, [open ]);

  async function translate() {
    if (trBusy) return;
    setTrBusy(true);
    setTrNote(null);
    const r = await translateTo(draft, target);
    setTrBusy(false);
    if (r.ok) {
      setTrText(r.text);
      return;
    }
    setTrText(null);
    setTrNote(r.message);
  }

  function remember(result: string) {
    try {
      const list = loadWriteHistory(localStorage.getItem(WRITE_HISTORY_KEY));
      localStorage.setItem(WRITE_HISTORY_KEY, JSON.stringify(addWriteHistory(list, { at: Date.now(), mode: "Composer polish", result })));
    } catch {
      /* history is a nice-to-have */
    }
  }

  function accept(value: string) {
    remember(value);
    onAccept(value);
  }

  async function professional() {
    if (busy) return;
    setBusy(true);
    setNote(null);
    const r = await rewriteWithAi(fixed, "professional");
    setBusy(false);
    if (r.ok) {
      setAiText(r.text);
      return;
    }
    setAiText(null);
    setNote(r.message);
  }

  return (
    <Sheet open={open} onClose={onClose} title="Polish message">
      <div className="max-h-[70dvh] space-y-3 overflow-y-auto px-4 pt-1 pb-4">
        {!draft.trim() && <p className="text-sm text-sub">Write a draft first — Polish checks it for grammar, spelling and tone right here.</p>}
        {draft.trim() && (
          <>
            <p className="flex items-center gap-1.5 text-sm text-sub">
              <Wand2 className="size-4 shrink-0" />
              {fixable.length === 0
                ? "The on-device checker found nothing to fix in this draft."
                : `${fixable.length} fix${fixable.length > 1 ? "es" : ""} ready from the on-device checker${issues.length > fixable.length ? ` · ${issues.length - fixable.length} more note${issues.length - fixable.length > 1 ? "s" : ""} in Nexus Write` : ""}.`}
            </p>
            {fixed !== draft && (
              <div className="space-y-2">
                <div className="rounded-xl bg-black/20 px-3 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words">{fixed}</div>
                <button onClick={() => accept(fixed)} className="flex items-center gap-1.5 rounded-xl bg-accent px-3 py-2 text-sm font-semibold text-white">
                  <Check className="size-4" /> Use fixed text
                </button>
              </div>
            )}
            <div className="space-y-2 border-t border-white/[.06] pt-3">
              <button onClick={() => void professional()} disabled={busy} className="flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-sm font-semibold hover:bg-white/15 disabled:opacity-40">
                <Sparkles className="size-4" /> {busy ? "Polishing…" : "Make it professional (AI)"}
              </button>
              {note && <p className="text-sm text-sub">{note}</p>}
              {aiText && (
                <div className="space-y-2">
                  <div className="rounded-xl bg-black/20 px-3 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words">{aiText}</div>
                  <button onClick={() => accept(aiText)} className="flex items-center gap-1.5 rounded-xl bg-accent px-3 py-2 text-sm font-semibold text-white">
                    <Check className="size-4" /> Use polished text
                  </button>
                </div>
              )}
              <p className="text-xs text-sub/70">Checks run on this device. The AI pass only runs when the server has Nexus AI configured — otherwise the fixed text above is the result.</p>
            </div>
            {canTranslate && (
              <div className="space-y-2 border-t border-white/[.06] pt-3" data-polish-translate="">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={target}
                    onChange={(e) => {
                      setTrLang(e.target.value);
                      setTrText(null);
                      setTrNote(null);
                    }}
                    aria-label="Language to translate the draft into"
                    className="min-h-10 max-w-full cursor-pointer rounded-xl bg-rail px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-accent/60"
                  >
                    {targets.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.name === l.en ? l.name : `${l.name} · ${l.en}`}
                      </option>
                    ))}
                  </select>
                  <button onClick={() => void translate()} disabled={trBusy} className="flex min-h-10 items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-sm font-semibold hover:bg-white/15 disabled:opacity-40">
                    <Languages className="size-4" /> {trBusy ? "Translating…" : "Translate draft"}
                  </button>
                </div>
                {trNote && <p className="text-sm text-sub">{trNote}</p>}
                {trText && (
                  <div className="space-y-2">
                    <div className="rounded-xl bg-black/20 px-3 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words" data-polish-translation="">
                      {trText}
                    </div>
                    <button onClick={() => accept(trText)} className="flex items-center gap-1.5 rounded-xl bg-accent px-3 py-2 text-sm font-semibold text-white">
                      <Check className="size-4" /> Use translation
                    </button>
                  </div>
                )}
                <p className="text-xs text-sub/70">
                  {translateSupported()
                    ? "Translated on this device when the browser already has that language pair; otherwise the draft goes to the Nexus server, where an AI model translates it."
                    : "The draft goes to the Nexus server, where an AI model translates it. Nothing is sent to the chat until you send it."}
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </Sheet>
  );
}
