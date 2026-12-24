"use client";

/** Group info sheet (v1.70.0) — rename the group and set its photo.
 *  Rename uses the existing renameGroup(); the photo rides the
 *  set_group_photo RPC from migration 20261227000000 (the sheet says so
 *  plainly until that update is applied). */

import { useRef, useState, useSyncExternalStore } from "react";
import { Camera, Check, Users, X } from "lucide-react";
import { toast, useApp } from "@/store/app";
import { renameGroup } from "@/lib/data";
import { cachedGroupPhoto, clearGroupPhoto, setGroupPhoto, subscribeGroupPhotos } from "@/lib/groupPhoto";

export default function GroupInfoSheet({ conversationId, title, onClose }: { conversationId: string; title: string; onClose: () => void }) {
  const [name, setName] = useState(title);
  const [busy, setBusy] = useState(false);
  const [pendingPhoto, setPendingPhoto] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const members = useApp((s) => s.chatList.find((c) => c.id === conversationId)?.member_count);
  const photo = useSyncExternalStore(subscribeGroupPhotos, () => cachedGroupPhoto(conversationId), () => null);

  const saveName = async () => {
    const next = name.trim();
    if (!next || next === title) return;
    setBusy(true);
    const ok = await renameGroup(conversationId, next);
    setBusy(false);
    if (ok) {
      toast("Group renamed", "success");
      onClose();
    }
  };

  const pickPhoto = async (f: File | null) => {
    if (!f) return;
    setBusy(true);
    const r = await setGroupPhoto(conversationId, f);
    setBusy(false);
    if (r === "saved") toast("Group photo updated", "success");
    else if (r === "pending") setPendingPhoto(true);
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/60 sm:items-center sm:p-6" onClick={onClose}>
      <div className="flex max-h-[86dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl bg-menu shadow-2xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Group info">
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <Users className="size-5 text-accent" />
          <div className="font-bold">Group info</div>
          <button onClick={onClose} className="ml-auto rounded-md p-1.5 hover:bg-hover" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>
        <div className="space-y-5 overflow-y-auto p-4">
          <div className="flex flex-col items-center gap-2">
            <button
              onClick={() => fileRef.current?.click()}
              className="relative grid size-20 place-items-center overflow-hidden rounded-full bg-[#2aabee] text-2xl font-black text-white active:scale-95"
              aria-label="Change group photo"
            >
              {photo ? <img src={photo} alt="" className="size-full object-cover" /> : title.slice(0, 2).toUpperCase()}
              <span className="absolute right-0 bottom-0 grid size-6 place-items-center rounded-full bg-black/60">
                <Camera className="size-3.5" />
              </span>
            </button>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void pickPhoto(e.target.files?.[0] ?? null)} />
            {typeof members === "number" && <div className="text-xs text-sub">{members} members</div>}
            {photo && (
              <button
                className="text-xs font-semibold text-dnd"
                onClick={() => void clearGroupPhoto(conversationId).then((r) => r === "saved" && toast("Group photo removed", "success"))}
              >
                Remove photo
              </button>
            )}
            {pendingPhoto && (
              <p className="rounded-xl bg-idle/15 px-3 py-2 text-center text-xs text-idle">
                Group photos need the latest Nexus update on the server — your photo was uploaded, but it can't be attached to the group yet.
              </p>
            )}
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold tracking-wide text-sub uppercase">Group name</label>
            <div className="flex gap-2">
              <input
                value={name}
                maxLength={60}
                onChange={(e) => setName(e.target.value)}
                className="min-w-0 flex-1 rounded-xl border border-line bg-transparent px-3 py-2 text-sm outline-none focus:border-accent"
                placeholder="Name this group"
              />
              <button
                onClick={() => void saveName()}
                disabled={busy || !name.trim() || name.trim() === title}
                className="flex items-center gap-1 rounded-xl bg-accent px-3 py-2 text-sm font-semibold text-white disabled:opacity-40"
              >
                <Check className="size-4" /> Save
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
