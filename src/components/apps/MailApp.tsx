"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, Mail, PenLine, Search, Send } from "lucide-react";
import { useApp } from "@/store/app";
import { usePrefs } from "@/store/prefs";
import { openConversation, refreshChatList, sendMessage } from "@/lib/data";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { formatLetter, letterProblem, markRead, searchLetters, unreadCount, upsertLetter, type Letter, type MailFolder } from "@/lib/mail";

const KEY = "nexus.mail.v1";
const input = "w-full rounded-xl bg-menu px-3 py-2.5 text-sm outline-none ring-1 ring-black/20 placeholder:text-sub focus:ring-accent";

function loadBox(): Letter[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.filter((x): x is Letter => !!x && typeof x === "object" && typeof (x as Letter).id === "string" && typeof (x as Letter).subject === "string");
  } catch {
    return [];
  }
}
function saveBox(list: Letter[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, 200)));
  } catch {
    /* private mode */
  }
}

export default function MailApp({ onBack }: { onBack: () => void; mobile?: boolean }) {
  const userId = useApp((s) => s.userId);
  const me = useApp((s) => (s.userId ? s.profiles[s.userId] : undefined));
  const chats = useApp((s) => s.chatList);
  const profiles = useApp((s) => s.profiles);
  const [box, setBox] = useState<Letter[]>([]);
  const [folder, setFolder] = useState<MailFolder>("inbox");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Letter | null>(null);
  const [writing, setWriting] = useState(false);
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    setBox(loadBox());
    if (userId) void refreshChatList();
  }, [userId]);

  // Chat Lock (1.94.0 fix): locked DMs must not surface here as letters
  // (subject + body are the last message) — same rule as the chat list.
  const lockedChats = usePrefs((s) => s.locked);
  const inboxFromChats: Letter[] = useMemo(() => {
    return chats
      .filter((c) => c.kind === "dm" && c.last_message && !(lockedChats ?? []).includes(c.id))
      .map((c) => {
        const other = c.other_user_id ? profiles[c.other_user_id] : undefined;
        const name = other?.username || other?.display_name || "Nexus";
        const mine = c.last_author_id === userId;
        return {
          id: `chat:${c.id}`,
          folder: "inbox" as const,
          to: mine ? name : me?.username || "you",
          from: mine ? me?.username || "you" : name,
          subject: c.last_message!.split("\n")[0]?.slice(0, 80) || "Message",
          body: c.last_message!,
          at: Date.parse(c.last_message_at || c.created_at) || Date.now(),
          read: true,
          conv: c.id,
        };
      });
  }, [chats, profiles, userId, me?.username, lockedChats]);

  const local = searchLetters(box.filter((l) => l.folder === folder), q);
  const live = folder === "inbox" ? searchLetters(inboxFromChats, q) : [];
  const rows = [...live, ...local].sort((a, b) => b.at - a.at);
  const unread = unreadCount(box);

  function keep(next: Letter[]) {
    setBox(next);
    saveBox(next);
  }
  function saveDraft() {
    const problem = letterProblem(to, subject || "Draft", body || " ");
    if (problem && !subject && !body) return setNote(problem);
    const letter: Letter = {
      id: open?.folder === "drafts" ? open.id : `d-${Date.now()}`,
      folder: "drafts",
      to: to.replace(/^@/, ""),
      from: me?.username || "me",
      subject: subject || "Draft",
      body,
      at: Date.now(),
      read: true,
    };
    keep(upsertLetter(box, letter));
    setWriting(false);
    setFolder("drafts");
    setNote("Saved in Drafts on this device.");
  }
  async function send() {
    const problem = letterProblem(to, subject, body);
    if (problem) return setNote(problem);
    if (!userId) return setNote("Sign in to deliver a letter. You can still keep it as a draft.");
    setBusy(true);
    setNote("");
    const name = to.replace(/^@+/, "").trim();
    const { data, error } = await supabase.from("profiles").select("id, username").ilike("username", name).maybeSingle();
    if (error || !data?.id) {
      setBusy(false);
      return setNote("No Nexus user has that username.");
    }
    const { data: conv, error: convErr } = await supabase.rpc("get_or_create_dm", { p_user: data.id });
    if (convErr || !conv) {
      setBusy(false);
      return setNote("Could not open a chat with that person.");
    }
    await sendMessage(conv as string, formatLetter(subject, body));
    await refreshChatList();
    const letter: Letter = { id: `s-${Date.now()}`, folder: "sent", to: data.username || name, from: me?.username || "me", subject, body, at: Date.now(), read: true };
    const withoutDraft = open?.folder === "drafts" ? box.filter((l) => l.id !== open.id) : box;
    keep(upsertLetter(withoutDraft, letter));
    setBusy(false);
    setWriting(false);
    setFolder("sent");
    setTo("");
    setSubject("");
    setBody("");
    setNote(`Sent to @${letter.to}. It is also in your chat.`);
    openConversation(conv as string, null);
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-wall text-txt">
      <header className="flex items-center gap-2 border-b border-black/10 px-3 py-3 dark:border-white/10">
        <button onClick={onBack} className="grid size-9 place-items-center rounded-full bg-hover" aria-label="Back">
          <ChevronLeft className="size-5" />
        </button>
        <Mail className="size-5 text-accent" />
        <div className="min-w-0 flex-1">
          <div className="truncate font-extrabold">Nexus Mail</div>
          <div className="truncate text-[11px] text-sub">Letters to Nexus usernames. Drafts stay on this device.</div>
        </div>
        <button onClick={() => { setWriting(true); setOpen(null); setNote(""); }} className="inline-flex items-center gap-1 rounded-full bg-accent px-3 py-1.5 text-xs font-bold text-white">
          <PenLine className="size-3.5" /> Write
        </button>
      </header>
      <div className="flex gap-1.5 overflow-x-auto px-3 pt-2">
        {(["inbox", "sent", "drafts"] as MailFolder[]).map((id) => (
          <button key={id} onClick={() => { setFolder(id); setOpen(null); }} className={cn("rounded-full px-3 py-1.5 text-xs font-bold capitalize", folder === id ? "bg-accent text-white" : "bg-hover")}>
            {id}
            {id === "inbox" && unread > 0 ? ` (${unread})` : ""}
          </button>
        ))}
      </div>
      <div className="px-3 py-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-sub" />
          <input className={cn(input, "pl-9")} placeholder="Search letters" aria-label="Search letters" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      {note && <p className="px-4 pb-1 text-xs text-sub">{note}</p>}
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-6">
        {writing ? (
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <input className={input} placeholder="To @username" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} autoCapitalize="none" autoCorrect="off" />
            <input className={input} placeholder="Subject" aria-label="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={80} />
            <textarea className={cn(input, "min-h-40 resize-y")} placeholder="Message" aria-label="Message" value={body} onChange={(e) => setBody(e.target.value)} maxLength={4000} />
            <div className="flex gap-2">
              <button type="submit" disabled={busy} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-accent py-2.5 text-sm font-bold text-white disabled:opacity-50">
                <Send className="size-4" /> {busy ? "Sending…" : "Send"}
              </button>
              <button type="button" onClick={saveDraft} className="rounded-full bg-hover px-4 py-2.5 text-sm font-bold">
                Save draft
              </button>
            </div>
          </form>
        ) : open ? (
          <article className="rounded-2xl bg-menu p-4">
            <div className="text-xs text-sub">From {open.from} · to {open.to}</div>
            <h2 className="mt-1 text-lg font-extrabold">{open.subject}</h2>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed">{open.body}</p>
            {open.folder === "drafts" && (
              <button
                className="mt-4 rounded-full bg-accent px-4 py-2 text-sm font-bold text-white"
                onClick={() => {
                  setTo(open.to);
                  setSubject(open.subject === "Draft" ? "" : open.subject);
                  setBody(open.body);
                  setWriting(true);
                }}
              >
                Continue
              </button>
            )}
            {"conv" in open && typeof (open as { conv?: string }).conv === "string" && (
              <button className="mt-4 rounded-full bg-hover px-4 py-2 text-sm font-bold" onClick={() => openConversation((open as { conv: string }).conv, null)}>
                Open in chat
              </button>
            )}
          </article>
        ) : (
          <ul className="space-y-1.5">
            {rows.map((l) => (
              <li key={l.id}>
                <button
                  onClick={() => {
                    setOpen(l);
                    if (!l.read) keep(markRead(box, l.id));
                  }}
                  className="flex w-full flex-col rounded-2xl bg-menu px-3 py-2.5 text-left hover:bg-hover"
                >
                  <span className="flex items-baseline justify-between gap-2">
                    <b className={cn("truncate text-sm", !l.read && "text-accent")}>{l.folder === "sent" ? `To ${l.to}` : l.from}</b>
                    <span className="shrink-0 text-[11px] text-sub">{new Date(l.at).toLocaleDateString()}</span>
                  </span>
                  <span className="truncate text-sm">{l.subject}</span>
                  <span className="truncate text-xs text-sub">{l.body}</span>
                </button>
              </li>
            ))}
            {!rows.length && <li className="rounded-2xl bg-menu p-8 text-center text-sm text-sub">{folder === "inbox" ? "No letters yet. Write one, or your direct messages will show up here." : "Nothing in this folder."}</li>}
          </ul>
        )}
      </div>
    </div>
  );
}
