"use client";

import { useEffect, useState } from "react";
import { Link2, Music, Palette, Shield, Trash2 } from "lucide-react";
import { useApp, toast } from "@/store/app";
import { deleteSpace } from "@/lib/data";
import { setSpaceAppearance } from "@/lib/spaceExtras";
import { setSpaceMusicEnabled } from "@/lib/spaceMusic";
import { loadSpaceSettings, saveSpaceSettings, useSpaceSettings, type SpaceSettings } from "@/lib/spaceSettings";
import { cn } from "@/lib/utils";

const COLORS = ["#5865F2", "#3BA55D", "#FAA61A", "#ED4245", "#EB459E", "#2AABEE", "#9B59B6", "#1ABC9C", "#F47B67", "#23272A"];

function Toggle({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center gap-3 py-2">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-bold">{label}</div>
        <p className="text-[12px] text-sub">{hint}</p>
      </div>
      <button
        onClick={() => onChange(!checked)}
        className={cn("relative h-6 w-11 shrink-0 rounded-full transition", checked ? "bg-ok" : "bg-hover")}
        role="switch"
        aria-checked={checked}
        aria-label={label}
      >
        <span className={cn("absolute top-0.5 size-5 rounded-full bg-white transition-all", checked ? "left-[22px]" : "left-0.5")} />
      </button>
    </div>
  );
}

/**
 * Server Settings — one home for the basics (name, description, accent),
 * feature toggles (music), join & member-permission prefs, and the danger
 * zone. Look/Invites/Roles keep their own tabs; this panel links across.
 */
export default function ServerSettingsPanel({ spaceId, staff, owner, onJump }: { spaceId: string; staff: boolean; owner: boolean; onJump: (tab: string) => void }) {
  const space = useApp((s) => s.spaces.find((x) => x.id === spaceId));
  const prefs = useSpaceSettings((s) => s.bySpace[spaceId]);
  const pending = useSpaceSettings((s) => !!s.pending[spaceId]);
  const [name, setName] = useState(space?.name ?? "");
  const [desc, setDesc] = useState(space?.description ?? "");
  const [color, setColor] = useState(space?.icon_color ?? COLORS[0]);

  useEffect(() => {
    void loadSpaceSettings(spaceId);
  }, [spaceId]);
  useEffect(() => {
    if (!space) return;
    setName(space.name);
    setDesc(space.description ?? "");
    setColor(space.icon_color);
  }, [space?.id, space?.name, space?.description, space?.icon_color]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!space) return <p className="text-sm text-sub">Server not found.</p>;
  if (!staff) return <p className="text-sm text-sub">Only server admins can change server settings.</p>;
  const s: SpaceSettings = prefs ?? { membersCanInvite: true, joinMode: "link" };
  const musicOn = space.music_enabled !== false;

  return (
    <div className="space-y-5">
      {pending && (
        <p className="rounded-lg bg-[#faa61a]/15 px-3 py-2 text-xs font-semibold text-[#faa61a]">
          Join &amp; permission prefs are saved on this device until the server settings table lands — they apply in this app right away.
        </p>
      )}

      <section>
        <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold tracking-wide text-sub uppercase"><Palette className="size-3.5" /> Basics</h3>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-sub">Server name</span>
          <input value={name} maxLength={64} onChange={(e) => setName(e.target.value)} className="w-full rounded-xl border border-line bg-transparent px-3 py-2 text-sm outline-none focus:border-accent" />
        </label>
        <label className="mt-2 block">
          <span className="mb-1 block text-xs font-semibold text-sub">Description</span>
          <textarea value={desc} maxLength={1000} onChange={(e) => setDesc(e.target.value)} className="min-h-20 w-full rounded-xl border border-line bg-transparent px-3 py-2 text-sm outline-none focus:border-accent" placeholder="Shown on invites, the hub and link embeds." />
        </label>
        <div className="mt-2 flex flex-wrap gap-2">
          {COLORS.map((c) => (
            <button key={c} onClick={() => setColor(c)} className={cn("size-8 rounded-full ring-2", color === c ? "ring-white" : "ring-transparent")} style={{ background: c }} aria-label={`Accent ${c}`} />
          ))}
        </div>
        <button
          onClick={() => void setSpaceAppearance(spaceId, { name: name.trim(), description: desc, icon_color: color })}
          className="mt-3 w-full rounded-full bg-accent py-2.5 font-bold text-white"
        >
          Save basics
        </button>
        <p className="mt-1.5 text-[12px] text-sub">Icon, banner and background live in the Look tab.</p>
      </section>

      <section>
        <h3 className="mb-1 flex items-center gap-1.5 text-xs font-bold tracking-wide text-sub uppercase"><Music className="size-3.5" /> Features</h3>
        <Toggle
          label="Listen together (server music)"
          hint="The shared music player in this server's sidebar."
          checked={musicOn}
          onChange={(v) => void setSpaceMusicEnabled(spaceId, v)}
        />
      </section>

      <section>
        <h3 className="mb-1 flex items-center gap-1.5 text-xs font-bold tracking-wide text-sub uppercase"><Shield className="size-3.5" /> Joining &amp; member permissions</h3>
        <Toggle
          label="Members can create invites"
          hint="When off, only admins see Invite People and can mint invite codes in this app."
          checked={s.membersCanInvite}
          onChange={(v) => void saveSpaceSettings(spaceId, { membersCanInvite: v })}
        />
        <div className="py-2">
          <div className="text-sm font-bold">Join mode</div>
          <p className="text-[12px] text-sub">How new members get in with the server link or code.</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {(
              [
                ["link", "Anyone with the link", "Instant join, like today."],
                ["approval", "Approval mode", "Policy for staff: vet people before sharing the code. The setting is shown to members in this hub."],
              ] as const
            ).map(([mode, label, hint]) => (
              <button
                key={mode}
                onClick={() => void saveSpaceSettings(spaceId, { joinMode: mode })}
                className={cn("rounded-xl border p-3 text-left", s.joinMode === mode ? "border-accent bg-accent/10" : "border-line hover:bg-hover")}
              >
                <div className="text-sm font-bold">{label}</div>
                <div className="mt-0.5 text-[12px] text-sub">{hint}</div>
              </button>
            ))}
          </div>
        </div>
        <button onClick={() => onJump("invites")} className="mt-1 flex items-center gap-1.5 rounded-full bg-hover px-4 py-2 text-sm font-semibold hover:bg-active">
          <Link2 className="size-4" /> Manage invite codes &amp; vanity link
        </button>
      </section>

      {owner && (
        <section className="rounded-2xl border border-dnd/40 p-3">
          <h3 className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-dnd uppercase"><Trash2 className="size-3.5" /> Danger zone</h3>
          <p className="mt-1 text-[12px] text-sub">Deleting the server removes it, its channels and its messages for everyone. This can&apos;t be undone.</p>
          <button
            onClick={() => {
              if (confirm(`Delete "${space.name}" for everyone? This can't be undone.`)) {
                void deleteSpace(spaceId);
                toast("Server deleted", "success");
              }
            }}
            className="mt-2 rounded-full bg-dnd px-4 py-2 text-sm font-bold text-white"
          >
            Delete server
          </button>
        </section>
      )}
    </div>
  );
}
