"use client";

// Cutroom — a person's profile, and Explore (reworked in 1.109.0).

import { useCallback, useEffect, useMemo, useState } from "react";
import { Copy, Disc3, RefreshCw, Search, Share2, UserCheck, UserPlus, Users, X } from "lucide-react";
import { useApp, toast } from "@/store/app";
import { cn } from "@/lib/utils";
import Avatar from "@/components/ui/Avatar";
import { loadProfiles } from "@/lib/data";
import { explorePublic, fmtCount, loadUntitledProfile, profileUrl, setUntitledFollow, untitledFollowList, untitledGo, type UntitledProfile, type UntitledProject } from "@/lib/untitled";
import { plural, sortCuts, timeAgo, type CutSort } from "@/lib/cutroomKit";
import { Btn, Cover, CutSheet, Empty, IconBtn, LoadError, SkeletonRows, VisBadge, copyOut, focusRing, inputClass, selectClass, shareOut, useCanShare, useNow } from "./CutUi";

const PUBLIC_SORTS: { id: CutSort; label: string }[] = [
  { id: "updated", label: "Last changed" },
  { id: "listens", label: "Most listened" },
  { id: "tracks", label: "Most tracks" },
  { id: "title", label: "Title A–Z" },
];

export function CutProfile({ username }: { username: string }) {
  const me = useApp((s) => s.userId);
  const profiles = useApp((s) => s.profiles);
  const [p, setP] = useState<UntitledProfile | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<CutSort>("updated");
  const [following, setFollowing] = useState(false);
  const [list, setList] = useState<{ which: "followers" | "following"; ids: string[] | null } | null>(null);
  const canShare = useCanShare();
  const now = useNow();

  const load = useCallback(async () => {
    setError(null);
    try {
      setP(await loadUntitledProfile(username));
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    }
  }, [username]);
  useEffect(() => void load(), [load]);

  const cuts = useMemo(() => sortCuts(p?.projects ?? [], sort), [p, sort]);

  if (p === undefined) return <div className="mx-auto max-w-2xl py-8">{error ? <LoadError what="This profile" error={error} onRetry={() => void load()} /> : <SkeletonRows rows={4} label="Loading the profile" />}</div>;
  if (!p) {
    return (
      <div className="mx-auto max-w-2xl py-8">
        <Empty icon={<Users className="size-6" />} title={`Nobody here is called @${username}`} body="The name may have changed." testId="profile-missing">
          <Btn variant="outline" onClick={() => untitledGo({ view: "explore" })}>
            Look around Explore
          </Btn>
        </Empty>
      </div>
    );
  }

  const mine = p.id === me;
  const link = profileUrl(p.username);

  const toggleFollow = async () => {
    if (following) return;
    const on = !p.is_following;
    setFollowing(true);
    setP({ ...p, is_following: on, followers: Math.max(0, p.followers + (on ? 1 : -1)) }); // shown at once; put back if it fails
    const ok = await setUntitledFollow(p.id, on);
    if (!ok) setP(p);
    else toast(on ? `You follow @${p.username}` : `You no longer follow @${p.username}`, "success");
    setFollowing(false);
  };

  const openList = async (which: "followers" | "following") => {
    setList({ which, ids: null });
    try {
      const ids = await untitledFollowList(p.id, which);
      setList((cur) => (cur?.which === which ? { which, ids } : cur));
    } catch (e) {
      toast(String((e as Error)?.message ?? e), "error");
      setList(null);
    }
  };

  const count = (n: number, label: string, onClick?: () => void, testId?: string) => {
    const body = (
      <>
        <span className="block font-serif text-2xl leading-none tabular-nums">{fmtCount(n)}</span>
        <span className="mt-1 block text-[11px] text-[#8a8478]">{label}</span>
      </>
    );
    return onClick ? (
      <button type="button" onClick={onClick} className={cn("min-h-11 rounded-xl px-2 text-left hover:bg-white/[0.06]", focusRing)} data-testid={testId}>
        {body}
      </button>
    ) : (
      <div className="px-2">{body}</div>
    );
  };

  return (
    <div className="mx-auto max-w-2xl py-6" data-cut-profile={p.username}>
      <div className="flex items-start gap-4">
        <Avatar userId={p.id} size={88} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-serif text-3xl tracking-tight">{p.display_name}</h1>
          <p className="text-sm text-[#8a8478]">
            @{p.username}
            {p.follows_you && !mine && <span className="ml-2 rounded-full bg-white/[0.08] px-2 py-0.5 text-[11px] text-[#cfc8ba]">Follows you</span>}
          </p>
          {p.bio && <p className="mt-2 text-sm whitespace-pre-wrap text-[#cfc8ba]">{p.bio}</p>}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="-ml-2 flex gap-2">
          {count(p.followers, p.followers === 1 ? "follower" : "followers", () => void openList("followers"), "profile-followers")}
          {count(p.following, "following", () => void openList("following"), "profile-following")}
          {count(p.projects.length, mine ? (p.projects.length === 1 ? "cut" : "cuts") : p.projects.length === 1 ? "public cut" : "public cuts")}
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          {mine ? (
            <>
              <Btn variant="soft" icon={<Copy className="size-3.5" />} onClick={() => void copyOut(link, "Profile link copied")} data-profile-copy>
                Copy profile link
              </Btn>
              {canShare && (
                <Btn variant="soft" icon={<Share2 className="size-3.5" />} onClick={() => void shareOut({ title: `${p.display_name} on Cutroom`, url: link })}>
                  Send
                </Btn>
              )}
            </>
          ) : (
            <Btn variant={p.is_following ? "outline" : "primary"} size="md" busy={following} icon={p.is_following ? <UserCheck className="size-4" /> : <UserPlus className="size-4" />} onClick={() => void toggleFollow()} aria-pressed={p.is_following} data-profile-follow>
              {p.is_following ? "Following" : p.follows_you ? "Follow back" : "Follow"}
            </Btn>
          )}
        </div>
      </div>

      <div className="mt-8 mb-3 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-[#cfc8ba]">{mine ? "Your cuts" : "Public cuts"}</h2>
        {cuts.length > 1 && (
          <label>
            <span className="sr-only">Sort the cuts</span>
            <select value={sort} onChange={(e) => setSort(e.target.value as CutSort)} className={selectClass}>
              {PUBLIC_SORTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {cuts.length === 0 ? (
        <Empty icon={<Disc3 className="size-6" />} title={mine ? "No cuts yet" : "Nothing public yet"} body={mine ? "Cuts you set to Public show up here for everyone." : `@${p.username} has not made a cut public.`} testId="profile-empty" />
      ) : (
        <ul className="space-y-2">
          {cuts.map((pr) => (
            <li key={pr.id}>
              <button type="button" onClick={() => untitledGo({ view: "project", id: pr.id })} className={cn("flex w-full items-center gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.03] p-2.5 text-left transition hover:bg-white/[0.06] motion-reduce:transition-none", focusRing)} data-profile-cut={pr.id}>
                <Cover title={pr.title} color={pr.color} className="size-12 text-base" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold" data-cut-name>{pr.title}</span>
                  <span className="block truncate text-xs text-[#8a8478]">
                    {plural(pr.track_count, "track")}, {plural(pr.listen_count, "listen")}, changed {timeAgo(pr.updated_at, now)}
                  </span>
                </span>
                {mine && <VisBadge visibility={pr.visibility} />}
              </button>
            </li>
          ))}
        </ul>
      )}

      <CutSheet open={!!list} title={list?.which === "followers" ? `Followers of @${p.username}` : `@${p.username} follows`} onClose={() => setList(null)} testId="follow-sheet">
        {!list || list.ids === null ? (
          <SkeletonRows rows={3} label="Loading people" />
        ) : list.ids.length === 0 ? (
          <p className="py-6 text-center text-sm text-[#8a8478]">{list.which === "followers" ? "No followers yet." : "Not following anyone yet."}</p>
        ) : (
          <ul className="-mx-2 space-y-0.5">
            {list.ids.map((id) => {
              const u = profiles[id];
              return (
                <li key={id}>
                  <button
                    type="button"
                    disabled={!u}
                    onClick={() => {
                      setList(null);
                      if (u) untitledGo({ view: "profile", username: u.username });
                    }}
                    className={cn("flex min-h-12 w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-white/[0.06] disabled:opacity-60", focusRing)}
                  >
                    <Avatar userId={id} size={36} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">{u?.display_name ?? "A Nexus member"}</span>
                      {u && <span className="block truncate text-xs text-[#8a8478]">@{u.username}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </CutSheet>
    </div>
  );
}

const PAGE = 24;

export function CutExplore() {
  const profiles = useApp((s) => s.profiles);
  const [list, setList] = useState<UntitledProject[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<CutSort>("updated");
  const now = useNow();

  const load = useCallback(async (count: number) => {
    setLoading(true);
    setError(null);
    try {
      const rows = await explorePublic(count);
      setList(rows);
      void loadProfiles([...new Set(rows.map((r) => r.owner_id))]);
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => void load(limit), [load, limit]);

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const rows = (list ?? []).filter((p) => {
      if (!needle) return true;
      const owner = profiles[p.owner_id];
      return `${p.title} ${p.note ?? ""} ${owner?.username ?? ""} ${owner?.display_name ?? ""}`.toLowerCase().includes(needle);
    });
    return sortCuts(rows, sort);
  }, [list, query, sort, profiles]);

  return (
    <div className="mx-auto max-w-2xl py-6" data-cut-explore>
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-4xl tracking-tight">Explore</h1>
          <p className="mt-1.5 text-sm text-[#8a8478]">Cuts that people on Nexus have made public.</p>
        </div>
        <IconBtn label="Refresh Explore" busy={loading && list !== null} onClick={() => void load(limit)} data-explore-refresh>
          <RefreshCw className="size-5" />
        </IconBtn>
      </div>

      {list === null ? (
        <div className="mt-6">{error ? <LoadError what="Explore" error={error} onRetry={() => void load(limit)} /> : <SkeletonRows rows={5} label="Loading public cuts" />}</div>
      ) : list.length === 0 ? (
        <div className="mt-6">
          <Empty icon={<Users className="size-6" />} title="Nothing public yet" body="Set one of your cuts to Public and it shows up here." testId="explore-empty">
            <Btn variant="outline" onClick={() => untitledGo({ view: "home" })}>
              Go to your cuts
            </Btn>
          </Empty>
        </div>
      ) : (
        <>
          <div className="mt-5 flex items-center gap-2">
            <label className="relative min-w-0 flex-1">
              <span className="sr-only">Search public cuts</span>
              <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-[#8a8478]" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setQuery("")} placeholder="Search titles and people" enterKeyHint="search" className={cn(inputClass, "rounded-full py-2 pr-10 pl-10 text-sm")} data-explore-search />
              {query && (
                <IconBtn label="Clear the search" size="sm" className="absolute top-1/2 right-1 -translate-y-1/2 max-md:size-9" onClick={() => setQuery("")}>
                  <X className="size-4" />
                </IconBtn>
              )}
            </label>
            <label className="shrink-0">
              <span className="sr-only">Sort public cuts</span>
              <select value={sort} onChange={(e) => setSort(e.target.value as CutSort)} className={selectClass} data-explore-sort>
                {PUBLIC_SORTS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {error && <p className="mt-2 text-xs text-[#eaa9a9]">Refreshing did not work: {error}</p>}

          {shown.length === 0 ? (
            <div className="mt-4">
              <Empty icon={<Search className="size-6" />} title="No public cuts match" testId="explore-nomatch">
                <Btn variant="outline" onClick={() => setQuery("")}>
                  Clear the search
                </Btn>
              </Empty>
            </div>
          ) : (
            <ul className="mt-3 space-y-2">
              {shown.map((p) => {
                const owner = profiles[p.owner_id];
                return (
                  <li key={p.id} className="flex items-center gap-1 rounded-2xl border border-white/[0.06] bg-white/[0.03] pr-2 transition hover:bg-white/[0.06] motion-reduce:transition-none" data-explore-cut={p.id}>
                    <button type="button" onClick={() => untitledGo({ view: "project", id: p.id })} className={cn("flex min-w-0 flex-1 items-center gap-3 rounded-2xl p-2.5 text-left", focusRing)}>
                      <Cover title={p.title} color={p.color} className="size-12 text-base" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold" data-cut-name>{p.title}</span>
                        <span className="block truncate text-xs text-[#8a8478]">
                          {plural(p.track_count, "track")}, {plural(p.listen_count, "listen")}, changed {timeAgo(p.updated_at, now)}
                        </span>
                      </span>
                    </button>
                    {owner && (
                      <Btn variant="ghost" onClick={() => untitledGo({ view: "profile", username: owner.username })} title={`Open @${owner.username}'s profile`} data-explore-owner>
                        <span className="max-w-24 truncate">@{owner.username}</span>
                      </Btn>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {list.length >= limit && !query.trim() && (
            <div className="mt-4 text-center">
              <Btn variant="outline" busy={loading} onClick={() => setLimit((n) => n + PAGE)} data-explore-more>
                Show more
              </Btn>
            </div>
          )}
        </>
      )}
    </div>
  );
}
