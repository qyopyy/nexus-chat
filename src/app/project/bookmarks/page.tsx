"use client";

import { useState } from "react";
import Link from "next/link";
import { saveBookmark } from "@/lib/projectBookmarks";

export default function Page() {
  const [messageId, setMessageId] = useState("");
  const [noteText, setNoteText] = useState("");
  const [note, setNote] = useState("");
  const save = async () => {
    const result = await saveBookmark({ messageId, note: noteText });
    setNote(result.error || "Saved.");
  };
  return (
    <main className="min-h-screen bg-[#070b14] px-5 py-10 text-white">
      <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
        <Link href="/project" className="text-xs font-bold tracking-wide text-white/50 uppercase">Nexus Project</Link>
        <h1 className="text-3xl font-black">Bookmarks</h1>
        <p className="text-sm text-white/60">Use the message id from a chat you are in. The note is optional.</p>
        <label className="text-sm">Message id<input value={messageId} onChange={(e) => setMessageId(e.target.value)} className="mt-1 w-full rounded-xl bg-black/40 px-3 py-2" /></label>
        <label className="text-sm">Note<input value={noteText} onChange={(e) => setNoteText(e.target.value)} className="mt-1 w-full rounded-xl bg-black/40 px-3 py-2" /></label>
        <button type="button" onClick={() => void save()} className="w-fit rounded-full bg-white px-4 py-2 text-sm font-bold text-black">Save</button>
        {note && <p className="text-sm text-amber-200">{note}</p>}
      </div>
    </main>
  );
}
