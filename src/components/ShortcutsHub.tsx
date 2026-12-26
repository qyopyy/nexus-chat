"use client";

import { useEffect, useState } from "react";
import Modal from "@/components/ui/Modal";

const SHORTCUTS: { keys: string; action: string }[] = [
  { keys: "Ctrl / ⌘ + K", action: "Quick switcher — jump to a chat, channel, friend or hub" },
  { keys: "?", action: "Open this shortcuts hub" },
  { keys: "Enter", action: "Send message (when Enter to send is on)" },
  { keys: "Shift + Enter", action: "New line in the composer" },
  { keys: "Ctrl / ⌘ + B", action: "Bold the selected composer text" },
  { keys: "Ctrl / ⌘ + U", action: "Underline the selected composer text" },
  { keys: "Alt + M · ⌃M on a Mac", action: "Start or stop voice typing in the open chat" },
  { keys: "↑ (empty composer)", action: "Edit your last message" },
  { keys: "Esc", action: "Cancel an edit or reply, close dialogs" },
  { keys: "Type @", action: "Mention someone — pick from the autocomplete list" },
];

/** Global "?" listener (outside text fields) + the hub dialog itself. */
export default function ShortcutsHub() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "?" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      e.preventDefault();
      setOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <Modal open={open} onClose={() => setOpen(false)} title="Keyboard shortcuts" subtitle="Work faster in Nexus" className="max-w-md">
      <div className="space-y-1">
        {SHORTCUTS.map((s) => (
          <div key={s.keys} className="flex items-center gap-3 rounded-xl px-3 py-2 hover:bg-hover">
            <kbd className="w-40 shrink-0 rounded-lg border border-line bg-rail px-2 py-1 text-center text-[11px] font-bold text-txt">{s.keys}</kbd>
            <span className="min-w-0 flex-1 text-sm text-sub">{s.action}</span>
          </div>
        ))}
      </div>
    </Modal>
  );
}
