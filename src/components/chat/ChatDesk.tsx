"use client";

import { useState } from "react";
import { X } from "lucide-react";
import {
  CHAT_FEATURES,
  breathLines,
  capsRatio,
  checklist,
  checklistText,
  clearerDraft,
  countdownPhrase,
  fairPick,
  handoffSummary,
  icebreaker,
  inQuietHours,
  lyricStamp,
  mentionCount,
  oneViewSeal,
  passphraseOk,
  promiseCard,
  replyWaitSec,
  scriptHint,
  shorterDraft,
  softenShouting,
  splitBill,
  spoilerWrap,
  sumPrices,
  theirHour,
  tooManyMentions,
  unsignedNote,
} from "@/lib/chatStudio";

/** Turns the current draft into something Discord and Telegram do not offer as a set. */
export default function ChatDesk({ text, chatId, onText, onClose }: { text: string; chatId: string; onText: (next: string) => void; onClose: () => void }) {
  const [word, setWord] = useState("");
  const [due, setDue] = useState("Friday");
  const [tip, setTip] = useState(10);
  const now = new Date();
  const hourThere = theirHour(now.getHours(), -now.getTimezoneOffset(), -now.getTimezoneOffset() - 360);
  const bill = splitBill(sumPrices(text) || 0, 2, tip, 0);
  const items = checklist(text);
  const rows: { title: string; line: string; next?: string }[] = [
    { title: "Cool-off", line: "A heated draft waits on Send. You do not have to remember." },
    { title: "Soften shouting", line: softenShouting(text || "STOP YELLING NOW"), next: softenShouting(text) },
    { title: "Breath lines", line: "Breaks the draft into lines.", next: breathLines(text) },
    { title: "Fair wheel", line: fairPick(text.split("\n"), chatId) ?? "Put one option on each line.", next: fairPick(text.split("\n"), chatId) ?? undefined },
    { title: "Bill split", line: bill.each ? `€${bill.each} each, tip ${tip}%` : "Write amounts like €12." },
    { title: "Promise card", line: "Makes a dated card from the draft.", next: text.trim() ? promiseCard(text, due) : undefined },
    { title: "One-view seal", line: text.trim() ? `Seal ${oneViewSeal(text)}` : "Type a note first." },
    { title: "Word lock", line: passphraseOk(word, "river") ? "river opens the sample lock." : "Try the sample word river." },
    { title: "Shorter", line: "Drops filler.", next: shorterDraft(text) },
    { title: "Clearer", line: "Expands idk, u, rn.", next: clearerDraft(text) },
    { title: "Shared list", line: items.length ? checklistText(items) : "One item per line.", next: items.length ? checklistText(items) : undefined },
    { title: "Countdown", line: countdownPhrase(now.getTime() + 90 * 60_000, now.getTime()) },
    { title: "Their clock", line: `Your ${now.getHours()}:00 is ${hourThere}:00 six hours west.` },
    { title: "Quiet hours", line: inQuietHours(hourThere) ? "That hour is inside a 23:00–07:00 quiet window." : "That hour is outside the quiet window." },
    { title: "Lyric stamp", line: lyricStamp(text.trim() || "Untitled", 83), next: lyricStamp(text.trim() || "Untitled", 83) },
    { title: "Icebreaker", line: icebreaker(chatId, now.toISOString().slice(0, 10)), next: icebreaker(chatId, now.toISOString().slice(0, 10)) },
    { title: "Focus hold", line: "Low-priority pings wait while focus is on. A high one still comes through." },
    { title: "Quote trim", line: "Citing keeps one sentence, not the whole paste." },
    { title: "Unsigned note", line: unsignedNote(text || "Ask a friend", []), next: unsignedNote(text, []) },
    { title: "Reply pace", line: text ? `Wait about ${replyWaitSec(text.length)} s before answering this length.` : "Type something first." },
    { title: "Link honesty", line: "A label that names a different site than the link is flagged before you trust it." },
    { title: "Price tally", line: sumPrices(text) ? `€${sumPrices(text)}` : "No amounts yet." },
    { title: "Whose turn", line: "The desk picks a stable name from the people in the chat, so it is not always the same person volunteering." },
    { title: "Overlap", line: "Two free windows become the hours you both have." },
    { title: "Spoiler wrap", line: "Hides the draft until it is opened.", next: text.trim() ? spoilerWrap(text) : undefined },
    { title: "Script hint", line: `This draft looks ${scriptHint(text)}.` },
    { title: "Duplicate guard", line: "Send blocks the same text again for 30 seconds." },
    { title: "Late join", line: handoffSummary(text.split("\n")) || "Add a few lines." },
    { title: "Mention budget", line: tooManyMentions(text) ? `${mentionCount(text)} mentions is over the budget of 5.` : `${mentionCount(text)} mentions.` },
    { title: "Caps budget", line: `${Math.round(capsRatio(text) * 100)}% capitals.` },
  ];

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/60 sm:items-center" onClick={onClose}>
      <div className="max-h-[86dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-chat p-4 pb-safe-4 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-2 flex items-center gap-2">
          <h2 className="flex-1 text-lg font-bold">Chat desk</h2>
          <button type="button" onClick={onClose} aria-label="Close chat desk" className="grid size-8 place-items-center rounded-full hover:bg-hover">
            <X className="size-4" />
          </button>
        </div>
        <p className="mb-3 text-sm text-sub">{CHAT_FEATURES.length} tools for this draft. They stay here until you put one back in the box.</p>
        <div className="mb-3 grid grid-cols-2 gap-2">
          <label className="text-xs text-sub">Promise due
            <input value={due} onChange={(e) => setDue(e.target.value)} className="mt-1 w-full rounded-xl bg-side px-3 py-2 text-sm text-txt" />
          </label>
          <label className="text-xs text-sub">Tip %
            <input type="number" value={tip} onChange={(e) => setTip(Number(e.target.value))} className="mt-1 w-full rounded-xl bg-side px-3 py-2 text-sm text-txt" />
          </label>
          <label className="col-span-2 text-xs text-sub">Sample word lock
            <input value={word} onChange={(e) => setWord(e.target.value)} placeholder="river" className="mt-1 w-full rounded-xl bg-side px-3 py-2 text-sm text-txt" />
          </label>
        </div>
        <ul className="space-y-2">
          {rows.map((row) => (
            <li key={row.title} className="rounded-2xl bg-side px-3 py-2">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-sub">{row.title}</div>
                  <div className="whitespace-pre-wrap text-sm">{row.line}</div>
                </div>
                {row.next && (
                  <button type="button" onClick={() => { onText(row.next!); onClose(); }} className="shrink-0 rounded-full bg-accent px-3 py-1 text-xs font-bold text-white">
                    Use
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
