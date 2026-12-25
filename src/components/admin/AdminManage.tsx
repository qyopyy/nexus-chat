"use client";

/**
 * Admin → Manage (1.56.0) — user management + staff utilities on the
 * EXISTING admin surface (admin_list_users / admin_set_role / admin_ban /
 * admin_ban_until / admin_unban / admin_set_username / admin_reset_profile /
 * admin_search_messages / admin_activity / reports / site_settings /
 * site_notices / user_presence). Rank authority follows the one rule the
 * server enforces: manage only members ranked strictly below you; the
 * founder (rank 5) is untouchable. Notes/warns also attempt the log_admin
 * audit RPC and fall back to clearly-labelled on-device records — nothing
 * here pretends a write happened when it didn't.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Users } from "lucide-react";
import { auditLog, banUntil, banUser, listUsers, resetProfile, setRole, unbanUser } from "@/lib/admin";
import { sendStaffNotice } from "@/lib/staffNotices";
import {
  activity,
  getSiteSettings,
  listReports,
  renameUser,
  searchMessages,
  saveSiteSettings,
  type ActivityDay,
  type Report,
  type SiteSettings,
} from "@/lib/adminTools";
import {
  addStaffNote,
  buildUserExport,
  canManageUser,
  chartSeries,
  cleanWordList,
  exportFilename,
  filterDirectory,
  isMutedRow,
  isSuspended,
  lastSeenMap,
  notesFor,
  onlineIds,
  parseStaffNotes,
  rankOf,
  releaseSnippet,
  roleOptionsFor,
  seriesTotal,
  suspendUntil,
  toggleWord,
  EMPTY_DIR_FILTER,
  SUSPEND_PRESETS,
  type DirFilter,
  type StaffNote,
} from "@/lib/adminManage";
import { supabase } from "@/lib/supabase";
import { MOD_NOTE_TEMPLATES } from "@/lib/nightly198";
import { fetchSiteNotice, setSiteNotice } from "@/lib/privileges";
import type { AdminAction, AdminUserRow, Profile } from "@/lib/types";
import { toast, useApp } from "@/store/app";

const NOTES_LS = "nexus.staffNotes.v1";
const section = "rounded-2xl border border-line bg-side p-4";
const btn = "rounded-full bg-hover px-3 py-1.5 text-xs font-bold hover:bg-active disabled:opacity-50";
const btnDanger = "rounded-full bg-red-500/15 px-3 py-1.5 text-xs font-bold text-red-300 hover:bg-red-500/25 disabled:opacity-50";
const input = "w-full rounded-xl border border-line bg-transparent px-3 py-2 text-sm outline-none focus:border-accent";
const select = "rounded-xl bg-menu px-2.5 py-2 text-sm outline-none";

type Handset = { id: string; label?: string | null; model?: string | null; platform?: string | null; battery?: number | null; last_seen?: string | null };
type SpaceRow = { id: string; name: string; owner_id: string; created_at: string };

async function tryLog(target: string, action: string, detail: string): Promise<boolean> {
  try {
    const { error } = await supabase.rpc("log_admin", { p_target: target, p_action: action, p_detail: detail.slice(0, 500) });
    return !error;
  } catch {
    return false;
  }
}

export default function AdminManage({ me, rank }: { me: string; rank: number }) {
  const profiles = useApp((s) => s.profiles);
  const [users, setUsers] = useState<AdminUserRow[] | null>(null);
  const [filter, setFilter] = useState<DirFilter>(EMPTY_DIR_FILTER);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [presence, setPresence] = useState<{ user_id: string; updated_at: string }[]>([]);
  const [days, setDays] = useState<ActivityDay[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [audit, setAudit] = useState<AdminAction[]>([]);
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [notice, setNotice] = useState("");
  const [noticeDraft, setNoticeDraft] = useState("");
  const [spaces, setSpaces] = useState<SpaceRow[]>([]);
  const [spaceCounts, setSpaceCounts] = useState<Map<string, number>>(new Map());
  const [notes, setNotes] = useState<StaffNote[]>(() => parseStaffNotes(typeof window !== "undefined" ? localStorage.getItem(NOTES_LS) : null));
  const [chartDays, setChartDays] = useState<7 | 30>(30);

  const load = useCallback(async () => {
    const [u, d, r, a, s, n] = await Promise.allSettled([listUsers(""), activity(30), listReports("all"), auditLog(), getSiteSettings(), fetchSiteNotice()]);
    if (u.status === "fulfilled") setUsers(u.value);
    if (d.status === "fulfilled") setDays(d.value);
    if (r.status === "fulfilled") setReports(r.value);
    if (a.status === "fulfilled") setAudit(a.value);
    if (s.status === "fulfilled") setSettings(s.value);
    if (n.status === "fulfilled") {
      const live = n.value?.active ? (n.value.body ?? "") : "";
      setNotice(live);
      setNoticeDraft(n.value?.body ?? "");
    }
    const pres = await supabase.from("user_presence").select("user_id, updated_at").order("updated_at", { ascending: false }).limit(1000);
    if (!pres.error && pres.data) setPresence(pres.data as { user_id: string; updated_at: string }[]);
    const sp = await supabase.from("spaces").select("id, name, owner_id, created_at").order("created_at", { ascending: true }).limit(200);
    if (!sp.error && sp.data) setSpaces(sp.data as SpaceRow[]);
    const sm = await supabase.from("space_members").select("space_id").limit(5000);
    if (!sm.error && sm.data) {
      const counts = new Map<string, number>();
      for (const row of sm.data as { space_id: string }[]) counts.set(row.space_id, (counts.get(row.space_id) ?? 0) + 1);
      setSpaceCounts(counts);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const shown = useMemo(() => (users ? filterDirectory(users, filter) : []), [users, filter]);
  const online = useMemo(() => onlineIds(presence), [presence]);
  const seen = useMemo(() => lastSeenMap(presence), [presence]);
  const selected = users?.find((u) => u.id === selectedId) ?? null;
  const nameOf = (id: string) => profiles[id]?.username ?? users?.find((u) => u.id === id)?.username ?? `${id.slice(0, 8)}…`;
  const signupBars = useMemo(() => chartSeries(days, "signups", chartDays), [days, chartDays]);
  const messageBars = useMemo(() => chartSeries(days, "messages", chartDays), [days, chartDays]);
  const openReports = useMemo(
    () => reports.filter((r) => r.status === "open").sort((a, b) => a.created_at.localeCompare(b.created_at)),
    [reports],
  );

  const saveNotes = (next: StaffNote[]) => {
    setNotes(next);
    try { localStorage.setItem(NOTES_LS, JSON.stringify(next)); } catch { /* ignore */ }
  };

  if (rank < 2) return <p className="text-sub">Staff only.</p>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-sm text-sub">
          User management and staff utilities. Authority rule: you can only manage members ranked below you — the founder is untouchable, and the
          server re-checks every action.
        </p>
        <button onClick={() => void load()} className={btn}>↻ Refresh</button>
      </div>

      {/* 11 — live online users */}
      <section className={section}>
        <h3 className="font-semibold">🟢 Online now · {online.length}</h3>
        <p className="mt-0.5 text-sm text-sub">Heartbeat in the last 5 minutes (user_presence).</p>
        {online.length === 0 ? (
          <p className="mt-2 text-sm text-sub">Nobody has heartbeat in the last 5 minutes.</p>
        ) : (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {online.slice(0, 40).map((id) => (
              <button key={id} onClick={() => setSelectedId(id)} className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25">
                @{nameOf(id)}
              </button>
            ))}
            {online.length > 40 && <span className="text-xs text-sub">+{online.length - 40} more</span>}
          </div>
        )}
      </section>

      {/* 12 + 13 — signups & message volume charts */}
      <div className="grid gap-4 lg:grid-cols-2">
        {([
          { title: "📈 Signups", bars: signupBars },
          { title: "💬 Messages", bars: messageBars },
        ] as const).map(({ title, bars }) => (
          <section key={title} className={section}>
            <div className="flex items-center gap-2">
              <h3 className="flex-1 font-semibold">{title} · {seriesTotal(bars)} in {chartDays}d</h3>
              {([7, 30] as const).map((n) => (
                <button key={n} onClick={() => setChartDays(n)} className={`${btn} ${chartDays === n ? "ring-1 ring-accent" : ""}`}>{n}d</button>
              ))}
            </div>
            {bars.length === 0 ? (
              <p className="mt-2 text-sm text-sub">No activity data yet.</p>
            ) : (
              <div className="mt-3 flex h-24 items-end gap-[3px]" role="img" aria-label={`${title} per day`}>
                {bars.map((b) => (
                  <div key={b.day} className="group relative flex-1 rounded-t bg-accent/70" style={{ height: `${Math.max(3, b.pct)}%` }} title={`${b.day}: ${b.value}`}>
                    <span className="pointer-events-none absolute -top-5 left-1/2 hidden -translate-x-1/2 rounded bg-black/80 px-1.5 py-0.5 text-[10px] whitespace-nowrap text-white group-hover:block">
                      {b.day.slice(5)} · {b.value}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        ))}
      </div>

      {/* 1 — user directory */}
      <section className={section}>
        <h3 className="flex items-center gap-2 font-semibold"><Users className="size-4 shrink-0" /> User directory · {shown.length}{users ? ` of ${users.length}` : ""}</h3>
        <div className="mt-3 flex flex-wrap gap-2">
          <input
            value={filter.query}
            onChange={(e) => setFilter({ ...filter, query: e.target.value })}
            placeholder="Search name, username or email…"
            className={`${input} min-w-44 flex-1`}
            aria-label="Search users"
          />
          <select value={filter.role} onChange={(e) => setFilter({ ...filter, role: e.target.value })} className={select} aria-label="Role filter">
            {["all", "founder", "owner", "admin", "moderator", "vip", "member"].map((r) => (
              <option key={r} value={r}>{r === "all" ? "All roles" : r}</option>
            ))}
          </select>
          <select value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value as DirFilter["status"] })} className={select} aria-label="Status filter">
            <option value="all">Any status</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
            <option value="muted">Muted</option>
          </select>
          <select value={filter.joined} onChange={(e) => setFilter({ ...filter, joined: e.target.value as DirFilter["joined"] })} className={select} aria-label="Joined filter">
            <option value="all">Joined anytime</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="90d">Last 90 days</option>
          </select>
          <select value={filter.sort} onChange={(e) => setFilter({ ...filter, sort: e.target.value as DirFilter["sort"] })} className={select} aria-label="Sort">
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="messages">Most messages</option>
            <option value="name">Name A–Z</option>
          </select>
        </div>
        {users === null ? (
          <p className="mt-3 text-sm text-sub">Loading users…</p>
        ) : shown.length === 0 ? (
          <p className="mt-3 text-sm text-sub">No users match those filters.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line/60">
            {shown.slice(0, 100).map((u) => (
              <li key={u.id}>
                <button onClick={() => setSelectedId(u.id)} className="flex w-full flex-wrap items-center gap-2 py-2 text-left hover:bg-hover/50">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full text-xs font-black text-white" style={{ background: u.avatar_color }}>
                    {u.username.slice(0, 2).toUpperCase()}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">@{u.username}</span>
                    <span className="block truncate text-xs text-sub">{u.display_name} · #{u.member_no ?? "—"} · joined {new Date(u.created_at).toLocaleDateString()}</span>
                  </span>
                  <span className="ml-auto flex shrink-0 flex-wrap items-center gap-1.5 text-[11px] font-bold">
                    {online.includes(u.id) && <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-emerald-300">online</span>}
                    <span className="rounded-full bg-hover px-2 py-0.5">{u.site_role}</span>
                    <span className="rounded-full bg-hover px-2 py-0.5">{u.message_count} msgs</span>
                    {isSuspended(u) && <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-red-300">suspended</span>}
                    {isMutedRow(u) && <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-amber-300">muted</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {shown.length > 100 && <p className="mt-2 text-xs text-sub">Showing the first 100 — narrow the filters to find someone specific.</p>}
      </section>

      {/* 14 — reports SLA (oldest open first; full SLA board lives in Ops) */}
      <section className={section}>
        <h3 className="font-semibold">🚨 Reports needing action · {openReports.length} open</h3>
        <p className="mt-0.5 text-sm text-sub">
          Oldest open reports first (24h target — the full SLA board with breach states is in the Ops tab). Resolve from the Reports tab.
        </p>
        {openReports.length === 0 ? (
          <p className="mt-2 text-sm text-sub">Queue is clear. 🎉</p>
        ) : (
          <ul className="mt-2 space-y-1.5 text-sm">
            {openReports.slice(0, 8).map((r) => {
              const ageH = Math.max(0, Math.round((Date.now() - Date.parse(r.created_at)) / 3_600_000));
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${ageH >= 24 ? "bg-red-500/15 text-red-300" : "bg-hover"}`}>
                    {ageH >= 24 ? `⚠ ${Math.round(ageH / 24)}d` : `${ageH}h`} old
                  </span>
                  <span className="font-semibold">{r.reason}</span>
                  <span className="min-w-0 flex-1 truncate text-sub">{r.excerpt || r.details || r.content_kind || "—"}</span>
                  {r.target_user && (
                    <button onClick={() => setSelectedId(r.target_user)} className="text-xs font-bold text-accent hover:underline">
                      @{nameOf(r.target_user)}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <ManageUtilities rank={rank} settings={settings} setSettings={setSettings} notice={notice} noticeDraft={noticeDraft} setNoticeDraft={setNoticeDraft} setNotice={setNotice} spaces={spaces} spaceCounts={spaceCounts} reload={load} />

      {selected && (
        <UserDrawer
          key={selected.id}
          user={selected}
          me={me}
          rank={rank}
          profile={profiles[selected.id]}
          reports={reports}
          audit={audit}
          notes={notesFor(notes, selected.id)}
          lastSeen={seen.get(selected.id)}
          onClose={() => setSelectedId(null)}
          onChanged={() => void load()}
          saveNote={(note) => saveNotes(addStaffNote(notes, note))}
        />
      )}
    </div>
  );
}


/** 15 broadcast · 16 word filter · 19 registration · 17 release helper · 18 servers. */
function ManageUtilities({
  rank,
  settings,
  setSettings,
  notice,
  noticeDraft,
  setNoticeDraft,
  setNotice,
  spaces,
  spaceCounts,
  reload,
}: {
  rank: number;
  settings: SiteSettings | null;
  setSettings: (s: SiteSettings | null) => void;
  notice: string;
  noticeDraft: string;
  setNoticeDraft: (v: string) => void;
  setNotice: (v: string) => void;
  spaces: SpaceRow[];
  spaceCounts: Map<string, number>;
  reload: () => Promise<void>;
}) {
  const [wordDraft, setWordDraft] = useState("");
  const [rel, setRel] = useState({ version: "", title: "", body: "" });
  const [snippet, setSnippet] = useState("");
  const [recordMsg, setRecordMsg] = useState("");

  const saveSettings = async (next: SiteSettings) => {
    const ok = await saveSiteSettings({
      signups_open: next.signups_open,
      read_only: next.read_only,
      new_account_minutes: next.new_account_minutes,
      blocked_words: next.blocked_words,
    });
    if (ok) {
      setSettings(next);
      toast("Site settings saved", "success");
    } else toast("Couldn't save site settings (the server refused)", "error");
  };

  const postNotice = async (body: string) => {
    const ok = await setSiteNotice(body, body.length > 0);
    if (ok) {
      setNotice(body);
      toast(body ? "Announcement is live for everyone" : "Announcement cleared", "success");
    } else toast("Couldn't update the announcement", "error");
  };

  const deleteSpace = async (s: SpaceRow) => {
    if (!confirm(`Delete the server “${s.name}” and all its channels/messages? This cannot be undone.`)) return;
    const typed = prompt(`Type the server name to confirm deletion:`);
    if (typed !== s.name) {
      toast("Name didn't match — nothing deleted", "error");
      return;
    }
    const { error } = await supabase.from("spaces").delete().eq("id", s.id);
    if (error) toast(`Delete refused by the database: ${error.message}`, "error");
    else {
      toast(`Server “${s.name}” deleted`, "success");
      void reload();
    }
  };

  const recordBuild = async () => {
    const build = prompt("Build hash to record (e.g. the short commit sha):");
    if (!build?.trim()) return;
    const { error } = await supabase.rpc("announce_release", { p_build: build.trim(), p_source: "client" });
    setRecordMsg(error ? `Recording failed: ${error.message}` : `Build ${build.trim()} recorded — the Updates tab picks it up from the release row.`);
  };

  return (
    <>
      {/* 15 — broadcast announcement composer */}
      <section className={section}>
        <h3 className="font-semibold">📣 Broadcast announcement</h3>
        <p className="mt-0.5 text-sm text-sub">
          The site-wide notice banner every signed-in user sees (separate from the Admin Power incident banner).
          {rank < 3 ? " Needs rank 3+." : ""}
        </p>
        <p className="mt-2 rounded-xl bg-rail px-3 py-2 text-sm">
          <span className="text-sub">Currently live: </span>
          {notice ? notice : <span className="text-sub">nothing</span>}
        </p>
        <textarea
          value={noticeDraft}
          onChange={(e) => setNoticeDraft(e.target.value.slice(0, 300))}
          rows={2}
          disabled={rank < 3}
          placeholder="e.g. Nexus is back up — thanks for your patience 💜"
          className={`${input} mt-2`}
        />
        <div className="mt-2 flex flex-wrap gap-2">
          <button disabled={rank < 3 || !noticeDraft.trim()} onClick={() => void postNotice(noticeDraft.trim())} className={btn}>
            Post announcement
          </button>
          <button disabled={rank < 3 || !notice} onClick={() => void postNotice("")} className={btnDanger}>
            Clear current
          </button>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* 16 — word-filter manager + 19 — registration toggle */}
        <section className={section}>
          <h3 className="font-semibold">🧹 Word filter &amp; sign-ups</h3>
          {!settings ? (
            <p className="mt-2 text-sm text-sub">Loading site settings…</p>
          ) : (
            <>
              <label className="mt-2 flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={settings.signups_open}
                  onChange={(e) => void saveSettings({ ...settings, signups_open: e.target.checked })}
                  className="size-4"
                />
                <span>
                  <b>Registrations open</b>
                  <span className="block text-xs text-sub">
                    {settings.signups_open ? "Anyone can create an account." : "Sign-ups are closed server-side (admin_update_site_settings)."}
                  </span>
                </span>
              </label>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {settings.blocked_words.length === 0 && <span className="text-sm text-sub">No blocked words.</span>}
                {settings.blocked_words.map((w) => (
                  <button
                    key={w}
                    onClick={() => void saveSettings({ ...settings, blocked_words: toggleWord(settings.blocked_words, w) })}
                    className="rounded-full bg-red-500/10 px-2.5 py-1 text-xs font-bold text-red-300 hover:bg-red-500/20"
                    title="Remove this word"
                  >
                    {w} ✕
                  </button>
                ))}
              </div>
              <div className="mt-2 flex gap-2">
                <input
                  value={wordDraft}
                  onChange={(e) => setWordDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && wordDraft.trim()) {
                      void saveSettings({ ...settings, blocked_words: cleanWordList([...settings.blocked_words, wordDraft]) });
                      setWordDraft("");
                    }
                  }}
                  placeholder="Add a blocked word…"
                  className={input}
                />
                <button
                  disabled={!wordDraft.trim()}
                  onClick={() => {
                    void saveSettings({ ...settings, blocked_words: cleanWordList([...settings.blocked_words, wordDraft]) });
                    setWordDraft("");
                  }}
                  className={btn}
                >
                  Add
                </button>
              </div>
              <p className="mt-2 text-xs text-sub">
                Whole-word matching, enforced by the server trigger on messages, names, bios and usernames; staff rank 2+ are exempt in chat.
              </p>
            </>
          )}
        </section>

        {/* 17 — release publisher helper */}
        <section className={section}>
          <h3 className="font-semibold">🚀 Release publisher helper</h3>
          <p className="mt-0.5 text-sm text-sub">
            Draft a What&apos;s New entry and copy a ready-to-paste releaseNotes snippet — the notes themselves ship in code with the batch (there is
            no server-side notes store). “Record build” writes the build hash via the announce_release RPC.
          </p>
          <div className="mt-2 grid gap-2 sm:grid-cols-[7rem_1fr]">
            <input value={rel.version} onChange={(e) => setRel({ ...rel, version: e.target.value })} placeholder="1.57.0" className={input} aria-label="Version" />
            <input value={rel.title} onChange={(e) => setRel({ ...rel, title: e.target.value })} placeholder="Release title" className={input} aria-label="Release title" />
          </div>
          <textarea value={rel.body} onChange={(e) => setRel({ ...rel, body: e.target.value })} rows={2} placeholder="What changed, in one or two sentences…" className={`${input} mt-2`} aria-label="Release body" />
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              disabled={!rel.title.trim()}
              onClick={() => {
                const s = releaseSnippet(rel);
                setSnippet(s);
                void navigator.clipboard?.writeText(s).catch(() => undefined);
                toast("Snippet generated and copied", "success");
              }}
              className={btn}
            >
              Generate + copy snippet
            </button>
            <button onClick={() => void recordBuild()} className={btn}>
              Record build…
            </button>
          </div>
          {snippet && <pre className="mt-2 max-h-40 overflow-auto rounded-xl bg-rail p-3 text-xs whitespace-pre-wrap">{snippet}</pre>}
          {recordMsg && <p className="mt-2 text-xs text-sub">{recordMsg}</p>}
        </section>
      </div>

      {/* 18 — server list manager */}
      <section className={section}>
        <h3 className="font-semibold">🗄️ Servers · {spaces.length}</h3>
        <p className="mt-0.5 text-sm text-sub">Every server on Nexus. Deleting needs rank 4+ and typing the server name — the database has the final say.</p>
        {spaces.length === 0 ? (
          <p className="mt-2 text-sm text-sub">No servers visible (or the list failed to load).</p>
        ) : (
          <ul className="mt-2 divide-y divide-line/60">
            {spaces.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <span className="grid size-8 shrink-0 place-items-center rounded-xl font-black text-white" style={{ background: "#5865f2" }}>
                  {s.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{s.name}</span>
                  <span className="block text-xs text-sub">created {new Date(s.created_at).toLocaleDateString()}</span>
                </span>
                <span className="ml-auto text-xs text-sub">{spaceCounts.get(s.id) ?? 0} members</span>
                {rank >= 4 && (
                  <button onClick={() => void deleteSpace(s)} className={btnDanger}>
                    Delete
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}


type MsgHit = { id: string; conversation_id: string; content: string; created_at: string };

/** 2 detail · 3 rank · 4/5 suspend · 6 username reset · 7 profile reset ·
 *  8 staff note · 9 warn · 10 content view · 20 data export. */
function UserDrawer({
  user,
  me,
  rank,
  profile,
  reports,
  audit,
  notes,
  lastSeen,
  onClose,
  onChanged,
  saveNote,
}: {
  user: AdminUserRow;
  me: string;
  rank: number;
  profile: Profile | undefined;
  reports: Report[];
  audit: AdminAction[];
  notes: StaffNote[];
  lastSeen: number | undefined;
  onClose: () => void;
  onChanged: () => void;
  saveNote: (n: StaffNote) => void;
}) {
  const isSelf = user.id === me;
  const manageable = canManageUser(rank, user, isSelf);
  const suspended = isSuspended(user);
  const [rolePick, setRolePick] = useState<string>(user.site_role);
  const [presetId, setPresetId] = useState("24h");
  const [reason, setReason] = useState("");
  const [noteText, setNoteText] = useState("");
  const [warnText, setWarnText] = useState("");
  const [handsets, setHandsets] = useState<Handset[] | null>(null);
  const [msgs, setMsgs] = useState<MsgHit[] | null>(null);
  const [busy, setBusy] = useState(false);

  const about = useMemo(() => reports.filter((r) => r.target_user === user.id), [reports, user.id]);
  const filed = useMemo(() => reports.filter((r) => r.reporter_id === user.id).length, [reports, user.id]);
  const auditRows = useMemo(() => audit.filter((a) => a.target_id === user.id), [audit, user.id]);

  useEffect(() => {
    let live = true;
    void (async () => {
      const { data, error } = await supabase.from("nexus_handsets").select("id, label, model, platform, battery, last_seen").eq("user_id", user.id).limit(10);
      if (live) setHandsets(error || !data ? [] : (data as Handset[]));
    })();
    return () => {
      live = false;
    };
  }, [user.id]);

  const run = async (fn: () => Promise<boolean>, okMsg: string) => {
    setBusy(true);
    const ok = await fn();
    setBusy(false);
    if (ok) {
      toast(okMsg, "success");
      onChanged();
    } else toast("The server refused that action (check your rank vs theirs)", "error");
    return ok;
  };

  const doSuspend = () => {
    const preset = SUSPEND_PRESETS.find((p) => p.id === presetId) ?? SUSPEND_PRESETS[1]!;
    const label = preset.minutes === null ? "permanently suspend" : `suspend for ${preset.label.toLowerCase()}`;
    if (!confirm(`${label} @${user.username}${reason.trim() ? ` — reason: ${reason.trim()}` : ""}?`)) return;
    const until = suspendUntil(preset);
    void run(
      () => (until ? banUntil(user.id, until, reason.trim()) : banUser(user.id, null, reason.trim())),
      `@${user.username} suspended (${preset.label})`,
    );
  };

  const doRename = () => {
    const suggestion = `user_${user.member_no ?? Math.floor(Math.random() * 90000 + 10000)}`;
    const next = prompt(`Force a new username for @${user.username} (their display name stays theirs):`, suggestion);
    if (!next?.trim()) return;
    if (!confirm(`Rename @${user.username} → @${next.trim()}? They keep their account and messages.`)) return;
    void run(() => renameUser(user.id, next.trim()), `Renamed to @${next.trim()}`);
  };

  const doResetProfile = () => {
    if (!confirm(`Clear @${user.username}'s avatar, banner, status, bio and decoration (reset to defaults)?`)) return;
    void run(async () => {
      await resetProfile(user.id);
      return true;
    }, "Profile reset to defaults");
  };

  const doNote = async () => {
    const text = noteText.trim();
    if (!text) return;
    const synced = await tryLog(user.id, "staff_note", text);
    saveNote({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, userId: user.id, author: me, text, at: Date.now(), synced });
    setNoteText("");
    toast(synced ? "Note saved — also written to the server audit log" : "Note saved on this device only (audit RPC refused)", synced ? "success" : "info");
  };

  const doWarn = async () => {
    const text = warnText.trim() || "You have received an official warning from the Nexus staff team. Please review the community guidelines.";
    if (!confirm(`Warn @${user.username}? The warning is delivered to their Staff Notices inbox and recorded in the audit log.`)) return;
    // Slate 2026-12-23: warnings are DELIVERED via the staff-notice inbox
    // (send_staff_notice also writes the audit row server-side); the legacy
    // audit log call stays as a fallback when the inbox RPC is unavailable.
    const sent = await sendStaffNotice(user.id, "warn", "Official warning", text);
    const logged = sent ? true : await tryLog(user.id, "warn_user", text);
    setWarnText("");
    toast(
      sent
        ? "Warning delivered to the member's Staff Notices inbox"
        : logged
          ? "Notice inbox unavailable — warning recorded in the audit log only"
          : "Audit RPC refused — warning not recorded anywhere",
      sent || logged ? "success" : "error",
    );
  };

  const loadMsgs = async () => {
    setMsgs([]);
    const rows = await searchMessages("", user.id, false);
    setMsgs(rows.slice(0, 10).map((m) => ({ id: m.id, conversation_id: m.conversation_id, content: m.content ?? "", created_at: m.created_at })));
  };

  const doExport = async () => {
    const logged = await tryLog(user.id, "export_user_data", `Data export for @${user.username} from the Manage tab`);
    const payload = buildUserExport({
      exportedBy: me,
      exportedAt: new Date().toISOString(),
      user,
      profile: profile ? (JSON.parse(JSON.stringify(profile)) as Record<string, unknown>) : null,
      reportsAbout: about,
      reportsFiled: filed,
      recentMessages: msgs ?? [],
      auditActions: auditRows,
      devices: handsets ?? [],
      auditLogged: logged,
    });
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = exportFilename(user.username);
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast(logged ? "Export downloaded — the export itself was audit-logged" : "Export downloaded — WARNING: the audit-log write was refused", logged ? "success" : "error");
  };

  const row = (label: string, value: React.ReactNode) => (
    <div className="flex gap-2 text-sm">
      <span className="w-28 shrink-0 text-sub">{label}</span>
      <span className="min-w-0 flex-1 break-words">{value}</span>
    </div>
  );

  return (
    <div className="fixed inset-0 z-[75] flex justify-end bg-black/60" onClick={onClose}>
      <aside
        className="h-full w-full max-w-md space-y-4 overflow-y-auto bg-chat p-4"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={`User ${user.username}`}
      >
        <div className="flex items-center gap-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-full text-sm font-black text-white" style={{ background: user.avatar_color }}>
            {user.username.slice(0, 2).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-lg font-black">@{user.username}</div>
            <div className="truncate text-sm text-sub">{user.display_name} · member #{user.member_no ?? "—"}</div>
          </div>
          <button onClick={onClose} className={btn} aria-label="Close">✕</button>
        </div>

        {/* 2 — profile & stats */}
        <section className={`${section} space-y-1.5`}>
          {row("Role", user.site_role)}
          {row("Email", user.email ?? "—")}
          {row("Joined", new Date(user.created_at).toLocaleString())}
          {row("Messages", user.message_count)}
          {row("Last seen", lastSeen ? new Date(lastSeen).toLocaleString() : "no heartbeat on record")}
          {row("Status", profile?.custom_status || "—")}
          {row("Bio", profile?.bio || "—")}
          {row("Premium", profile?.premium_tier ? `${profile.premium_tier}${profile.premium_until ? ` until ${new Date(profile.premium_until).toLocaleDateString()}` : ""}` : "—")}
          {row("Suspension", suspended ? `${user.banned_until === "infinity" ? "permanent" : `until ${new Date(user.banned_until!).toLocaleString()}`}${user.ban_reason ? ` — ${user.ban_reason}` : ""}` : "—")}
          {row("Reports", `${about.length} about them · ${filed} filed by them`)}
          {row("Devices", handsets === null ? "loading…" : handsets.length === 0 ? "none visible (owner-only or none registered)" : handsets.map((h) => `${h.label || h.model || h.platform || "device"}${h.battery != null ? ` · ${h.battery}%` : ""}`).join("; "))}
        </section>

        {about.length > 0 && (
          <section className={section}>
            <h4 className="font-semibold">Reports about them</h4>
            <ul className="mt-2 space-y-1 text-sm">
              {about.slice(0, 5).map((r) => (
                <li key={r.id} className="flex gap-2">
                  <span className="shrink-0 rounded-full bg-hover px-2 py-0.5 text-[11px] font-bold">{r.status}</span>
                  <span className="min-w-0 flex-1 truncate text-sub">{r.reason} — {r.excerpt || r.details || "—"}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {!manageable && (
          <p className="rounded-2xl border border-line bg-side p-3 text-sm text-sub">
            {isSelf ? "This is you — moderation actions are disabled on your own account." : `Read-only: @${user.username} is ranked ${rankOf(user.site_role)}, you are ${rank}. You can only manage members ranked below you.`}
          </p>
        )}

        {manageable && (
          <>
            {/* 3 — rank change */}
            <section className={`${section} space-y-2`}>
              <h4 className="font-semibold">Rank</h4>
              <div className="flex gap-2">
                <select value={rolePick} onChange={(e) => setRolePick(e.target.value)} className={`${select} flex-1`} aria-label="New rank">
                  {roleOptionsFor(rank).map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
                <button
                  disabled={busy || rolePick === user.site_role}
                  onClick={() => {
                    if (confirm(`Change @${user.username}'s rank from ${user.site_role} to ${rolePick}?`))
                      void run(() => setRole(user.id, rolePick as Parameters<typeof setRole>[1]), `Rank set to ${rolePick}`);
                  }}
                  className={btn}
                >
                  Apply
                </button>
              </div>
              <p className="text-xs text-sub">Only ranks below yours can be granted; founder is never assignable here.</p>
            </section>

            {/* 4/5 — suspend / unsuspend */}
            <section className={`${section} space-y-2`}>
              <h4 className="font-semibold">Suspension</h4>
              {suspended ? (
                <button disabled={busy} onClick={() => void run(() => unbanUser(user.id), `@${user.username} unsuspended`)} className={btn}>
                  Unsuspend now
                </button>
              ) : (
                <>
                  <div className="flex gap-2">
                    <select value={presetId} onChange={(e) => setPresetId(e.target.value)} className={`${select} flex-1`} aria-label="Suspend duration">
                      {SUSPEND_PRESETS.map((p) => (
                        <option key={p.id} value={p.id}>{p.label}</option>
                      ))}
                    </select>
                    <button disabled={busy} onClick={doSuspend} className={btnDanger}>
                      Suspend
                    </button>
                  </div>
                  <input value={reason} onChange={(e) => setReason(e.target.value.slice(0, 200))} placeholder="Reason (stored with the ban)" className={input} />
                </>
              )}
            </section>

            {/* 6/7 — identity resets */}
            <section className={`${section} space-y-2`}>
              <h4 className="font-semibold">Identity</h4>
              <div className="flex flex-wrap gap-2">
                <button disabled={busy} onClick={doRename} className={btn}>Force username reset…</button>
                <button disabled={busy} onClick={doResetProfile} className={btn}>Clear avatar / banner / status</button>
              </div>
              <p className="text-xs text-sub">Profile reset also clears bio and decoration (that&apos;s what the reset RPC does). Display-name forcing isn&apos;t a separate RPC — use the username reset.</p>
            </section>

            {/* 9 — warn */}
            <section className={`${section} space-y-2`}>
              <h4 className="font-semibold">Warn user</h4>
              <input value={warnText} onChange={(e) => setWarnText(e.target.value.slice(0, 300))} placeholder="Warning message the member will read…" className={input} />
              <button onClick={() => void doWarn()} className={btn}>Send warning</button>
              <p className="text-xs text-sub">Delivered to the member's Staff Notices inbox (user menu) and written to the audit log.</p>
            </section>

            {/* 10 — content quick view */}
            {rank >= 3 && (
              <section className={section}>
                <h4 className="font-semibold">Recent messages</h4>
                {msgs === null ? (
                  <button onClick={() => void loadMsgs()} className={`${btn} mt-2`}>Load their recent messages</button>
                ) : msgs.length === 0 ? (
                  <p className="mt-2 text-sm text-sub">No messages found.</p>
                ) : (
                  <ul className="mt-2 space-y-1.5 text-sm">
                    {msgs.map((m) => (
                      <li key={m.id} className="flex gap-2">
                        <span className="min-w-0 flex-1 truncate text-sub">{m.content || "(attachment)"}</span>
                        <a href={`/?c=${m.conversation_id}&msg=${m.id}`} className="shrink-0 text-xs font-bold text-accent hover:underline">Open</a>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
          </>
        )}

        {/* 8 — staff notes (always available to staff) */}
        <section className={`${section} space-y-2`}>
          <h4 className="font-semibold">Staff notes</h4>
          {notes.length === 0 ? (
            <p className="text-sm text-sub">No notes yet.</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {notes.map((n) => (
                <li key={n.id} className="rounded-xl bg-rail px-3 py-2">
                  <div>{n.text}</div>
                  <div className="mt-0.5 text-[11px] text-faint">
                    {new Date(n.at).toLocaleString()} · {n.synced ? "in the server audit log" : "on this device only"}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-1.5">
            {MOD_NOTE_TEMPLATES.map((t) => (
              <button key={t.id} type="button" onClick={() => setNoteText(t.text.slice(0, 500))} className="rounded-full bg-rail px-2.5 py-1 text-[11px] font-semibold text-sub hover:text-txt" title={t.text}>
                {t.label}
              </button>
            ))}
          </div>
          <textarea value={noteText} onChange={(e) => setNoteText(e.target.value.slice(0, 500))} rows={2} placeholder="Add a staff-only note…" className={input} />
          <button disabled={!noteText.trim()} onClick={() => void doNote()} className={btn}>Add note</button>
          <p className="text-xs text-sub">Notes are kept on this device and mirrored to the server audit log when the log_admin RPC accepts them (marked on each note).</p>
        </section>

        {/* 20 — per-user data export */}
        {rank >= 4 && (
          <section className={section}>
            <h4 className="font-semibold">Data export</h4>
            <p className="mt-0.5 text-sm text-sub">Download everything staff can see about this account as JSON. The export itself is audit-logged first.</p>
            <button onClick={() => void doExport()} className={`${btn} mt-2`}>⬇️ Export user data (JSON)</button>
          </section>
        )}
      </aside>
    </div>
  );
}
