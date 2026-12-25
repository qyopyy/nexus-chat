"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Copy, Heart, ImagePlus, MessageCircle, Play, UserPlus, X } from "lucide-react";
import { useApp, toast } from "@/store/app";
import { openDM, sendFriendRequest, updateMyProfile, uploadAvatar, uploadProfileBackground } from "@/lib/data";
import ProfileBackground from "@/components/profile/ProfileBackground";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/store";
import { changeUsername, coverPath, fmt, followList, gramGo, mediaUrl, profile, publicProfileUrl, setFollow, useGram, type GramProfile } from "@/lib/gram";
import type { ProfileLink } from "@/lib/types";
import Avatar from "@/components/ui/Avatar";
import NameTag, { VerifiedCheck } from "@/components/ui/NameTag";
import { LinkRow } from "@/components/ui/ProfileCard";
import { Ring } from "./Stories";
import { gramHideLikeCounts, profileTotals } from "@/lib/gramTrio";
import { CloseFriendsCard, HighlightsSection } from "./Highlights";
import { detectPlatform } from "@/lib/links";

export default function Profile({ username }: { username: string }) {
  const t = useT();
  const meId = useApp((s) => s.userId);
  const friendships = useApp((s) => s.friendships);
  const [p, setP] = useState<GramProfile | null | undefined>(undefined);
  const [tab, setTab] = useState<"post" | "short" | "media">("post");
  const [edit, setEdit] = useState(false);
  const [list, setList] = useState<{ which: "followers" | "following"; ids: string[] } | null>(null);
  const live = useApp((s) => (p ? s.profiles[p.id] : undefined));

  const load = useCallback(() => void profile(username).then(setP), [username]);
  useEffect(() => load(), [load]);

  if (p === undefined) return <div className="grid h-60 place-items-center text-sub">{t("Loading…")}</div>;
  if (p === null) return <div className="grid h-60 place-items-center text-sub">{t("This account doesn't exist.")}</div>;
  const mine = p.id === meId;
  const fr = friendships.find((f) => (f.requester_id === p.id && f.addressee_id === meId) || (f.addressee_id === p.id && f.requester_id === meId));
  // OG profile tabs: Posts / Shorts / Media. Media is every grid item (all
  // Gram posts carry media). Replies/Likes tabs aren't offered — Gram has
  // no per-user comments or liked-posts feed to fill them honestly.
  const grid = tab === "media" ? p.grid : p.grid.filter((g) => g.kind === tab);
  const banner = live?.banner_url ?? p.banner_url;

  return (
    <div className="pb-10">
      {/* background — OG profile header: banner, avatar overlapping it,
          action buttons on the avatar row */}
      <div className="relative h-44 w-full overflow-hidden sm:h-56">
        <ProfileBackground url={banner} color={p.banner_color} fallback={p.avatar_color} className="absolute inset-0" />
      </div>

      <div className="relative px-4">
        <div className="flex items-start justify-between gap-3">
          <div className="-mt-[52px] shrink-0 sm:-mt-16">
            {p.stories.length ? <Ring userId={p.id} size={104} unseen onClick={() => useGram.setState({ story: { authors: [p.id], index: 0 } })} /> : <Avatar userId={p.id} size={112} plain className="ring-4 ring-[#150a24]" />}
          </div>
          <div className="flex flex-wrap justify-end gap-2 pt-3">
            {mine ? (
              <>
                <button onClick={() => setEdit(true)} className="rounded-full border border-[#463070] px-4 py-1.5 text-[15px] font-bold transition hover:bg-[#1e0f33]">
                  {t("Edit profile")}
                </button>
                <button
                  onClick={() => {
                    void navigator.clipboard.writeText(publicProfileUrl(live?.username ?? p.username));
                    toast("Public page link copied", "success");
                  }}
                  className="grid size-9 place-items-center rounded-full border border-[#463070] transition hover:bg-[#1e0f33]"
                  aria-label={t("Share")}
                  title={t("Share")}
                >
                  <Copy className="size-4 shrink-0" />
                </button>
                <button onClick={() => useGram.setState({ create: "story", remixOf: null })} className="rounded-full border border-[#463070] px-4 py-1.5 text-[15px] font-bold transition hover:bg-[#1e0f33]">
                  + {t("Story")}
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={async () => {
                    const on = !p.is_following;
                    if (await setFollow(p.id, on)) setP({ ...p, is_following: on, followers: p.followers + (on ? 1 : -1) });
                  }}
                  className={cn("rounded-full px-5 py-1.5 text-[15px] font-bold transition", p.is_following ? "border border-[#463070] bg-[#1a0c2c] text-[#f3efff] hover:bg-[#1e0f33] hover:text-[#f4212e]" : "bg-[#f3efff] text-[#170b2a] hover:bg-[#ddd3f5]")}
                >
                  {p.is_following ? t("Following") : p.follows_you ? t("Follow back") : t("Follow")}
                </button>
                <button onClick={() => void openDM(p.id).then(() => useApp.setState({ hub: null, mobileTab: "chats" }))} className="grid size-9 place-items-center rounded-full border border-[#463070] transition hover:bg-[#1e0f33]" aria-label={t("Message")} title={t("Message")}>
                  <MessageCircle className="size-4 shrink-0" />
                </button>
                {fr?.status !== "accepted" && (
                  <button
                    disabled={fr?.status === "pending"}
                    onClick={async () => {
                      const err = await sendFriendRequest(p.username);
                      if (err) toast(err, "error");
                    }}
                    className="flex items-center justify-center gap-1.5 rounded-full border border-[#463070] px-4 py-1.5 text-[15px] font-bold transition hover:bg-[#1e0f33] disabled:opacity-50"
                    title="Add friend"
                  >
                    <UserPlus className="size-4 shrink-0" /> {fr?.status === "pending" ? t("Requested") : t("Add friend")}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
        <div className="mt-2 flex items-center gap-1.5 text-xl font-extrabold">
          {live?.display_name ?? p.display_name}
          {p.verified && <VerifiedCheck size={20} className="shrink-0" />}
        </div>
        <div className="flex items-center gap-1.5 text-[15px] text-[#a794c9]">
          @{live?.username ?? p.username}
          {p.follows_you && !mine && <span className="rounded bg-[#25123f] px-1.5 py-0.5 text-xs">{t("Follows you")}</span>}
        </div>
        {(live?.bio ?? p.bio) && <p className="mt-2.5 text-[15px] whitespace-pre-wrap">{live?.bio ?? p.bio}</p>}
        {!!(live?.links ?? []).length && (
          <div className="mt-2.5 space-y-0.5">
            {(live?.links ?? [])
              .filter((l) => l.url)
              .map((l, i) => {
                const href = /^https?:\/\//i.test(l.url) ? l.url : `https://${l.url}`;
                const type = l.type && l.type !== "link" ? l.type : detectPlatform(href).id;
                return <LinkRow key={i} link={{ ...l, type, url: href }} />;
              })}
          </div>
        )}
        <div className="mt-3 flex items-center gap-5 text-sm">
          <button onClick={async () => setList({ which: "following", ids: await followList(p.id, "following") })} className="hover:underline">
            <b className="font-bold">{fmt(p.following)}</b> <span className="text-[#a794c9]">{t("Following")}</span>
          </button>
          <button onClick={async () => setList({ which: "followers", ids: await followList(p.id, "followers") })} className="hover:underline">
            <b className="font-bold">{fmt(p.followers)}</b> <span className="text-[#a794c9]">{t("Followers")}</span>
          </button>
          <span>
            <b className="font-bold">{fmt(p.posts)}</b> <span className="text-[#a794c9]">{t("posts")}</span>
          </span>
          <span>
            <b className="font-bold">{fmt(p.likes)}</b> <span className="text-[#a794c9]">{t("likes")}</span>
          </span>
        </div>
        {(() => {
          const tot = profileTotals(p.grid);
          if (!tot.posts) return null;
          return (
            <p className="mt-2 text-xs text-[#a794c9]" aria-label="Profile totals">
              {tot.posts} posts · {tot.shorts} Shorts · {fmt(tot.views)} views · {fmt(tot.comments)} comments across the grid
            </p>
          );
        })()}
      </div>

      {/* 1.52.0 — story highlights archive + close-friends manager */}
      <HighlightsSection userId={p.id} mine={mine} />
      {mine && <CloseFriendsCard />}

      <div className="mt-4 flex border-b border-[#37215c]">
        {(
          [
            ["post", "Posts"],
            ["short", "Shorts"],
            ["media", "Media"],
          ] as const
        ).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className="relative flex-1 py-3.5 text-[15px] transition hover:bg-[#1e0f33]" aria-pressed={tab === k}>
            <span className={tab === k ? "font-bold text-[#f3efff]" : "font-medium text-[#a794c9]"}>{l}</span>
            {tab === k && <span className="absolute inset-x-0 bottom-0 mx-auto h-1 w-12 rounded-full bg-[#1d9bf0]" />}
          </button>
        ))}
      </div>
      {grid.length === 0 ? (
        <div className="py-14 text-center text-sm text-sub">{mine ? (tab === "short" ? "Post your first Short" : "Share your first post") : "Nothing here yet."}</div>
      ) : (
        <div className="grid grid-cols-3 gap-0.5">
          {grid.map((g) => (
            <button key={g.id} onClick={() => gramGo(g.kind === "short" ? { view: "shorts", start: g.id } : { view: "post", id: g.id })} className={cn("group relative overflow-hidden bg-[#1e0f33]", tab === "short" ? "aspect-[9/16]" : "aspect-square")}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={mediaUrl(coverPath(g.cover))} alt="" loading="lazy" className="h-full w-full object-cover transition group-hover:scale-105" />
              {g.kind === "short" ? (
                <span className="absolute bottom-1.5 left-1.5 flex items-center gap-1 text-xs font-bold text-white drop-shadow">
                  <Play className="size-3.5 fill-white" /> {fmt(g.view_count)}
                </span>
              ) : (
                g.count > 1 && <span className="absolute top-1.5 right-1.5 rounded bg-black/50 px-1 text-[10px] font-bold text-white">1/{g.count}</span>
              )}
              <span className="absolute inset-0 hidden items-center justify-center gap-3 bg-black/40 text-sm font-bold text-white group-hover:flex">
                <Heart className="size-4 fill-white" /> {gramHideLikeCounts() ? "" : fmt(g.like_count)}
              </span>
            </button>
          ))}
        </div>
      )}

      {edit && <EditProfile onClose={() => (setEdit(false), load())} />}
      {list && (
        <div className="fixed inset-0 z-[85] flex items-end justify-center bg-black/60 sm:items-center" onClick={() => setList(null)}>
          <div className="max-h-[75dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-chat p-4 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-center">
              <span className="flex-1 font-bold capitalize">{list.which}</span>
              <button onClick={() => setList(null)} className="grid size-8 place-items-center rounded-full hover:bg-hover" aria-label="Close">
                <X className="size-5" />
              </button>
            </div>
            {list.ids.length === 0 ? (
              <p className="py-6 text-center text-sm text-sub">No one yet.</p>
            ) : (
              list.ids.map((id) => <ListRow key={id} id={id} onOpen={() => setList(null)} />)
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ListRow({ id, onOpen }: { id: string; onOpen: () => void }) {
  const u = useApp((s) => s.profiles[id]);
  return (
    <button onClick={() => (onOpen(), u && gramGo({ view: "profile", username: u.username }))} className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-hover">
      <Avatar userId={id} size={40} plain />
      <span className="min-w-0">
        <span className="block truncate font-semibold">
          <NameTag userId={id} badges={false} />
        </span>
        <span className="block truncate text-xs text-sub">@{u?.username}</span>
      </span>
    </button>
  );
}

/** edit avatar, background, name, username, bio */
export function EditProfile({ onClose }: { onClose: () => void }) {
  const meId = useApp((s) => s.userId)!;
  const me = useApp((s) => s.profiles[meId]);
  const [name, setName] = useState(me?.display_name ?? "");
  const [user, setUser] = useState(me?.username ?? "");
  const [bio, setBio] = useState(me?.bio ?? "");
  const [links, setLinks] = useState<ProfileLink[]>(me?.links?.length ? me.links : [{ type: "website", url: "", label: "" }]);
  const [busy, setBusy] = useState<string | null>(null);
  const av = useRef<HTMLInputElement>(null);
  const bg = useRef<HTMLInputElement>(null);
  const inp = "w-full rounded-xl border border-line bg-transparent px-3 py-2 text-sm outline-none focus:border-accent";

  const save = async () => {
    setBusy("Saving…");
    try {
      if (user.trim().toLowerCase() !== me?.username) {
        const u = await changeUsername(user);
        setUser(u);
        toast(`Username changed to @${u}`, "success");
      }
      const cleanLinks = links
        .map((l) => ({
          type: (l.type || "link").slice(0, 40),
          url: l.url.trim().slice(0, 300),
          label: (l.label || "").trim().slice(0, 40),
          ...(l.followers != null && l.followers > 0 ? { followers: l.followers } : {}),
        }))
        .filter((l) => l.url);
      await updateMyProfile({
        display_name: name.trim().slice(0, 32) || me?.display_name,
        bio: bio.slice(0, 190) || null,
        links: cleanLinks.slice(0, 6),
      });
      onClose();
    } catch (e) {
      toast((e as Error).message, "error");
    }
    setBusy(null);
  };

  return (
    <div className="fixed inset-0 z-[86] flex items-end justify-center bg-black/70 sm:items-center" onClick={onClose}>
      <div className="max-h-[94dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-chat sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="relative h-36 overflow-hidden">
          <ProfileBackground url={me?.banner_url} color={me?.banner_color} fallback={me?.avatar_color} className="absolute inset-0" />
          <input ref={bg} type="file" accept="image/*,.gif,video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) { setBusy("Uploading background…"); await uploadProfileBackground(f); setBusy(null); } }} />
          <button onClick={() => bg.current?.click()} className="absolute right-3 bottom-3 flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-1.5 text-sm font-semibold text-white">
            <ImagePlus className="size-4" /> Background
          </button>
          <button onClick={onClose} className="absolute top-3 right-3 grid size-8 place-items-center rounded-full bg-black/60 text-white" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>
        <div className="-mt-12 px-5">
          <div className="relative w-fit">
            <Avatar userId={meId} size={96} plain className="ring-4 ring-chat" />
            <input ref={av} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) { setBusy("Uploading photo…"); await uploadAvatar(f); setBusy(null); } }} />
            <button onClick={() => av.current?.click()} className="absolute right-0 bottom-0 grid size-9 place-items-center rounded-full bg-accent text-white ring-4 ring-chat" aria-label="Change profile photo">
              <Camera className="size-4" />
            </button>
          </div>
        </div>
        <div className="space-y-3 p-5">
          <label className="block">
            <span className="mb-1 block text-xs text-sub">Name</span>
            <input className={inp} value={name} maxLength={32} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-sub">Username — your public page is /u/{user || "…"}</span>
            <div className="flex items-center rounded-xl border border-line focus-within:border-accent">
              <span className="pl-3 text-sm text-sub">@</span>
              <input className="w-full bg-transparent px-1 py-2 text-sm outline-none" value={user} maxLength={24} onChange={(e) => setUser(e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, ""))} />
            </div>
            <span className="mt-1 block text-[11px] text-sub">1–24 letters, numbers, _ or . — you can change it twice a week.</span>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-sub">Bio ({(bio ?? "").length}/190)</span>
            <textarea className={cn(inp, "min-h-20")} value={bio ?? ""} maxLength={190} onChange={(e) => setBio(e.target.value)} />
          </label>
          <div>
            <div className="mb-1 flex items-center justify-between text-xs text-sub">
              <span>Share links (shown on your public /u page)</span>
              {links.length < 6 && (
                <button type="button" onClick={() => setLinks([...links, { type: "link", url: "", label: "" }])} className="font-semibold text-accent">
                  + Add
                </button>
              )}
            </div>
            <div className="space-y-2">
              {links.map((l, i) => (
                <div key={i} className="grid grid-cols-[1fr_2fr] gap-2">
                  <input className={inp} placeholder="Label" value={l.label ?? ""} maxLength={40} onChange={(e) => setLinks(links.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                  <input className={inp} placeholder="https://…" value={l.url} maxLength={300} onChange={(e) => setLinks(links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} />
                </div>
              ))}
            </div>
          </div>
          <button disabled={!!busy} onClick={() => void save()} className="w-full rounded-full bg-accent py-2.5 font-bold text-white disabled:opacity-50">
            {busy ?? "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
