"use client";

import { useState } from "react";
import { FOLDER_SWATCHES, deleteNestFolder, fileInNestFolder, recolorNestFolder, renameNestFolder, type NestFolder } from "@/lib/spacePrefs";
import { cn } from "@/lib/utils";

export default function NestFolderEditor({
  folder,
  choices,
  onClose,
}: {
  folder: NestFolder;
  choices: { id: string; name: string }[];
  onClose: () => void;
}) {
  const [name, setName] = useState(folder.name);
  return (
    <div className="fixed inset-0 z-[80] grid place-items-end bg-black/50 p-3 sm:place-items-center" onClick={onClose}>
      <div
        className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#1e1f22] p-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 text-sm font-bold">Folder</div>
        <label className="mb-3 block text-xs font-semibold text-sub">
          Name
          <input
            value={name}
            maxLength={24}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => renameNestFolder(folder.id, name)}
            className="mt-1 w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-accent"
          />
        </label>
        <div className="mb-3 text-xs font-semibold text-sub">Color</div>
        <div className="mb-4 flex flex-wrap gap-2">
          {FOLDER_SWATCHES.map((color) => (
            <button
              key={color}
              type="button"
              aria-label={color}
              onClick={() => recolorNestFolder(folder.id, color)}
              className={cn("size-8 rounded-full ring-2 ring-offset-2 ring-offset-[#1e1f22]", folder.color === color ? "ring-white" : "ring-transparent")}
              style={{ background: color }}
            />
          ))}
        </div>
        <div className="mb-2 text-xs font-semibold text-sub">{folder.kind === "server" ? "Servers in this folder" : "Chats in this folder"}</div>
        <div className="max-h-48 space-y-1 overflow-y-auto">
          {choices.length === 0 && <p className="text-sm text-sub">Nothing to add yet.</p>}
          {choices.map((item) => {
            const on = folder.itemIds.includes(item.id);
            return (
              <label key={item.id} className="flex cursor-pointer items-center gap-2 rounded-xl px-2 py-1.5 text-sm hover:bg-white/5">
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => fileInNestFolder(folder.kind, item.id, on ? null : folder.id)}
                  className="size-4 accent-[var(--accent,#5865f2)]"
                />
                <span className="min-w-0 flex-1 truncate">{item.name}</span>
              </label>
            );
          })}
        </div>
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            className="rounded-xl px-3 py-2 text-sm font-semibold text-dnd hover:bg-white/5"
            onClick={() => {
              deleteNestFolder(folder.id);
              onClose();
            }}
          >
            Delete
          </button>
          <button type="button" className="ml-auto rounded-xl bg-accent px-3 py-2 text-sm font-semibold text-white" onClick={() => { renameNestFolder(folder.id, name); onClose(); }}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
