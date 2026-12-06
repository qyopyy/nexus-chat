"use client";

import { useState } from "react";
import presets from "@/lib/snapCameraPresets.json";
import { PanelBox, copyText } from "./SnapUi";
import { toast } from "@/store/app";

export default function SnapCameraPresets({ onClose, onApply }: { onClose: () => void; onApply: (command: string) => void }) {
  const [query, setQuery] = useState("");
  const [command, setCommand] = useState("");
  const term = query.trim().toLowerCase();
  const matches = presets.filter((p) => p.command.includes(term) || p.name.toLowerCase().includes(term));
  const selected = matches.find((p) => p.command === command) ?? matches[0];

  return (
    <PanelBox title="Camera Presets" onClose={onClose}>
      <input type="search" aria-label="Search camera presets" placeholder="Search a name or /command" value={query}
        onChange={(e) => setQuery(e.target.value)}
        className="w-full rounded-lg bg-white/10 px-3 py-2 text-base text-white" />
      {selected ? (
        <>
          <select aria-label="Camera preset" value={selected.command} onChange={(e) => setCommand(e.target.value)}
            className="w-full rounded-lg bg-zinc-800 px-2 py-2 text-sm text-white">
            {matches.map((p) => <option key={p.command} value={p.command}>{p.name} · {p.command}</option>)}
          </select>
          <p className="select-text text-sm leading-relaxed">{selected.prompt}</p>
          <p className="text-white/70">Apply the color grade live. For the full scene edit, use this command with a photo in chat or Drive.</p>
          <button type="button" onClick={() => onApply(selected.command)} className="rounded-full bg-white px-4 py-2 font-semibold text-black">Apply live look</button>
          <button type="button" className="rounded-full bg-white/80 px-4 py-2 font-semibold text-black"
            onClick={async () => {
              if (await copyText(selected.prompt)) toast("Preset prompt copied", "success");
              else toast("Select the prompt above to copy it manually.");
            }}>Copy prompt</button>
        </>
      ) : <p role="status">No presets match your search.</p>}
    </PanelBox>
  );
}
