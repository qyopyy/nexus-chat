"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Copy, Crown, LogOut, Megaphone, RefreshCw, Shield, Trash2, Trophy, UserPlus, Users, X } from "lucide-react";
import { useApp, toast } from "@/store/app";
import { friendIds } from "@/lib/data";
import { cn } from "@/lib/utils";
import {
  INVITE_BATCH_LIMIT,
  INVITE_BATCHES_PER_HOUR,
  canTeam,
  isTeamCode,
  normalizeTeamCode,
  teamInviteUrl,
  teamRoleOf,
  type Team,
} from "@/lib/teams";
import {
  buildInviteCandidates,
  createTeam,
  deleteTeam,
  joinTeamByCode,
  kickTeamMember,
  leaveTeam,
  loadMyTeams,
  previewTeamByCode,
  regenerateTeamCode,
  sendTeamInvites,
  setTeamAnnouncement,
  setTeamDetails,
  setTeamRole,
  takePendingTeamCode,
  useTeams,
  type TeamPreview,
} from "@/lib/teamsClient";
import Avatar from "@/components/ui/Avatar";
import NameTag from "@/components/ui/NameTag";
import AppFrame from "./AppFrame";

const COLORS = ["#5865F2", "#3BA55D", "#FAA61A", "#ED4245", "#EB459E", "#2AABEE", "#9B59B6", "#1ABC9C", "#F47B67", "#23272A"];
const EMOJIS = ["🏆", "🎮", "🎵", "⚡", "🔥", "🌙", "🚀", "🎧", "💎", "🦉"];
const SEND_LOG_KEY = "nexus.teamInviteSends.v1";

function recentSendCount(): number {
  try {
    const arr = (JSON.parse(localStorage.getItem(SEND_LOG_KEY) ?? "[]") as number[]).filter((t) => Date.now() - t < 3600_000);
    return arr.length;
  } catch {
    return 0;
  }
}
function logSend() {
  try {
    const arr = (JSON.parse(localStorage.getItem(SEND_LOG_KEY) ?? "[]") as number[]).filter((t) => Date.now() - t < 3600_000);
    arr.push(Date.now());
    localStorage.setItem(SEND_LOG_KEY, JSON.stringify(arr));
  } catch {
    /* ignore */
  }
}

export default function TeamsApp({ onBack, mobile }: { onBack: () => void; mobile?: boolean }) {
  const me = useApp((s) => s.userId);
  const teams = useTeams((s) => s.teams);
  const members = useTeams((s) => s.members);
  const setupPending = useTeams((s) => s.setupPending);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [joinInput, setJoinInput] = useState("");
  const [preview, setPreview] = useState<TeamPreview | null>(null);
  const [joinBusy, setJoinBusy] = useState(false);
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState(COLORS[0]);
  const [newEmoji, setNewEmoji] = useState(EMOJIS[0]);
  const [creating, setCreating] = useState(false);

  const refresh = useCallback(() => void loadMyTeams(true), []);
  useEffect(refresh, [refresh]);

  // Deep link from nexusproject.cc/team/<code> → /?teamjoin=<code>
  useEffect(() => {
    const pending = takePendingTeamCode();
    if (pending) setJoinInput(pending);
  }, []);

  const code = normalizeTeamCode(joinInput);
  useEffect(() => {
    if (!code) return setPreview(null);
    let cancelled = false;
    const t = setTimeout(() => {
      void previewTeamByCode(code).then((p) => {
        if (!cancelled) setPreview(p);
      });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [code]);

  const selected = teams.find((t) => t.id === selectedId) ?? null;
  const alreadyIn = preview ? teams.some((t) => t.id === preview.id) : false;

  async function doJoin() {
    if (!code) return;
    setJoinBusy(true);
    const team = await joinTeamByCode(code);
    setJoinBusy(false);
    if (team) {
      toast(`Welcome to ${team.name}! 🎉`, "success");
      setSelectedId(team.id);
      setJoinInput("");
      setPreview(null);
    }
  }

  async function doCreate() {
    if (!newName.trim()) return toast("Give your team a name", "error");
    setCreating(true);
    const team = await createTeam(newName, newColor, newEmoji);
    setCreating(false);
    if (team) {
      toast(`Team created — your invite code is ${team.code}`, "success");
      setNewName("");
      setSelectedId(team.id);
    }
  }

  return (
    <AppFrame title="Teams" Icon={Trophy} iconClass="text-[#faa61a]" mobile={mobile} onBack={onBack} wide>
      <div className="rounded-2xl border border-line/70 bg-gradient-to-br from-[#faa61a]/15 via-side to-[#5865f2]/10 p-4">
        <div className="text-lg font-black">🏆 Nexus Teams — your crew, one 4-digit code</div>
        <p className="mt-1 text-sm text-sub">
          Create a team, share its code or its vanity link <b className="text-txt">nexusproject.cc/team/CODE</b>, and invite your friends by DM. Owners and admins run the team; everyone gets the team badge on their profile.
        </p>
        {setupPending && (
          <p className="mt-2 rounded-lg bg-[#faa61a]/15 px-3 py-2 text-xs font-semibold text-[#faa61a]">
            Server teams are being set up — teams you create are saved on this device for now and sync once the team tables land. Invite DMs still send for real.
          </p>
        )}
      </div>

      {/* Join by code */}
      <section className="mt-4 rounded-2xl border border-line/70 bg-side p-4">
        <h3 className="flex items-center gap-2 font-black"><Users className="size-4" /> Join a team</h3>
        <div className="mt-2 flex gap-2">
          <input
            value={joinInput}
            onChange={(e) => setJoinInput(e.target.value)}
            placeholder="4-digit code or paste the team link"
            inputMode="numeric"
            className="min-w-0 flex-1 rounded-xl border border-line bg-transparent px-3 py-2.5 text-center font-mono text-lg tracking-[.3em] outline-none focus:border-accent"
          />
          <button disabled={!code || joinBusy || alreadyIn} onClick={() => void doJoin()} className="rounded-xl bg-accent px-5 font-bold text-white disabled:opacity-50">
            {alreadyIn ? "Joined" : joinBusy ? "Joining…" : "Join"}
          </button>
        </div>
        {code && !isTeamCode(code) && <p className="mt-2 text-xs text-dnd">That doesn&apos;t look like a 4-digit team code.</p>}
        {preview && (
          <div className="mt-3 flex items-center gap-3 rounded-xl bg-black/20 p-3">
            <span className="grid size-11 place-items-center rounded-xl text-xl" style={{ background: preview.icon_color }}>{preview.icon_emoji}</span>
            <div className="min-w-0 flex-1">
              <div className="truncate font-bold">{preview.name}</div>
              <div className="text-xs text-sub">{preview.member_count} member{preview.member_count === 1 ? "" : "s"} · code {preview.code}</div>
            </div>
            {alreadyIn && <span className="rounded-full bg-ok/20 px-2.5 py-1 text-xs font-bold text-ok">You&apos;re in</span>}
          </div>
        )}
        {code && !preview && <p className="mt-2 text-xs text-sub">No team found with that code yet — check the digits.</p>}
      </section>

      {/* Create */}
      <section className="mt-4 rounded-2xl border border-line/70 bg-side p-4">
        <h3 className="flex items-center gap-2 font-black"><Trophy className="size-4" /> Create a team</h3>
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          maxLength={60}
          placeholder="Team name — e.g. Night Owls"
          className="mt-2 w-full rounded-xl border border-line bg-transparent px-3 py-2.5 outline-none focus:border-accent"
        />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {COLORS.map((c) => (
            <button key={c} onClick={() => setNewColor(c)} className={cn("size-8 rounded-full ring-2", newColor === c ? "ring-white" : "ring-transparent")} style={{ background: c }} aria-label={`Colour ${c}`} />
          ))}
          <span className="mx-1 h-6 w-px bg-line" />
          {EMOJIS.map((e) => (
            <button key={e} onClick={() => setNewEmoji(e)} className={cn("grid size-9 place-items-center rounded-full text-lg", newEmoji === e ? "bg-accent/25 ring-2 ring-accent" : "bg-black/20")}>
              {e}
            </button>
          ))}
        </div>
        <button disabled={creating || !newName.trim()} onClick={() => void doCreate()} className="mt-3 w-full rounded-full bg-accent py-2.5 font-bold text-white disabled:opacity-50">
          {creating ? "Creating…" : "Create team & get my code"}
        </button>
      </section>

      {/* My teams */}
      <section className="mt-4">
        <h3 className="mb-2 text-xs font-bold tracking-wide text-sub uppercase">My teams — {teams.length}</h3>
        {teams.length === 0 && <p className="rounded-2xl border border-dashed border-line p-4 text-sm text-sub">No teams yet. Create one above or join with a friend&apos;s code.</p>}
        <div className="space-y-2">
          {teams.map((t) => {
            const role = teamRoleOf(members, t.id, me);
            return (
              <button
                key={t.id}
                onClick={() => setSelectedId(selectedId === t.id ? null : t.id)}
                className={cn("flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition", selectedId === t.id ? "border-accent bg-accent/10" : "border-line/70 bg-side hover:bg-hover")}
              >
                <span className="grid size-11 shrink-0 place-items-center rounded-xl text-xl" style={{ background: t.iconColor }}>{t.iconEmoji}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">{t.name}</span>
                  <span className="text-xs text-sub">{t.memberCount} member{t.memberCount === 1 ? "" : "s"} · code <span className="font-mono font-bold text-txt">{t.code}</span></span>
                </span>
                {role && (
                  <span className={cn("flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold", role === "owner" ? "bg-[#faa61a]/20 text-[#faa61a]" : role === "admin" ? "bg-accent/20 text-accent" : "bg-white/10 text-sub")}>
                    {role === "owner" ? <Crown className="size-3" /> : role === "admin" ? <Shield className="size-3" /> : null}
                    {role}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {selected && <TeamDetail key={selected.id} team={selected} onSelect={setSelectedId} />}
    </AppFrame>
  );
}

function TeamDetail({ team, onSelect }: { team: Team; onSelect: (id: string | null) => void }) {
  const me = useApp((s) => s.userId);
  const profiles = useApp((s) => s.profiles);
  // Stable slice + useMemo (1.64.0): filtering inside the selector minted
  // a fresh array per snapshot read, which loops useSyncExternalStore
  // into React error #185 (same family as the 1.58.1 Settings crash).
  const allMembers = useTeams((s) => s.members);
  const members = useMemo(() => allMembers.filter((m) => m.teamId === team.id), [allMembers, team.id]);
  const myRole = teamRoleOf(useTeams.getState().members, team.id, me);
  const staff = canTeam(myRole, "invite");
  const [ann, setAnn] = useState(team.announcement ?? "");
  const [editName, setEditName] = useState(team.name);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [sending, setSending] = useState(false);
  const [lastResult, setLastResult] = useState<string | null>(null);
  const friends = useMemo(() => friendIds(), [members.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const memberIds = useMemo(() => new Set(members.map((m) => m.userId)), [members]);
  const invitable = friends.filter((id) => !memberIds.has(id));

  const copyLink = async () => {
    const url = teamInviteUrl(team.code, window.location.origin);
    try {
      await navigator.clipboard.writeText(url);
      toast("Team link copied", "success");
    } catch {
      toast(url, "info");
    }
  };

  async function sendInvites() {
    if (!picked.size) return;
    if (recentSendCount() >= INVITE_BATCHES_PER_HOUR) {
      return toast("Invite limit reached for this hour — try again soon", "error");
    }
    setSending(true);
    const candidates = await buildInviteCandidates(team.id, [...picked]);
    const { sent, note } = await sendTeamInvites(team, candidates);
    logSend();
    setSending(false);
    setPicked(new Set());
    const msg = sent > 0 ? `Invite DM${sent === 1 ? "" : "s"} sent to ${sent} friend${sent === 1 ? "" : "s"}` : "No invites could be sent";
    setLastResult(note ? `${msg} · skipped: ${note}` : msg);
    toast(msg, sent > 0 ? "success" : "error");
  }

  return (
    <section className="mt-4 rounded-2xl border border-accent/40 bg-side p-4">
      <div className="flex items-start gap-3">
        <span className="grid size-14 shrink-0 place-items-center rounded-2xl text-3xl" style={{ background: team.iconColor }}>{team.iconEmoji}</span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-xl font-black">{team.name}</div>
          <div className="text-sm text-sub">{team.memberCount} member{team.memberCount === 1 ? "" : "s"}</div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <span className="rounded-lg bg-black/30 px-2.5 py-1 font-mono text-lg font-black tracking-[.25em]">{team.code}</span>
            <button onClick={() => void copyLink()} className="flex items-center gap-1 rounded-full bg-hover px-3 py-1.5 text-xs font-bold hover:bg-active">
              <Copy className="size-3.5" /> Copy link
            </button>
            {canTeam(myRole, "regenCode") && (
              <button
                onClick={() => confirm("Mint a new code? The old code and link stop working.") && void regenerateTeamCode(team.id)}
                className="flex items-center gap-1 rounded-full bg-hover px-3 py-1.5 text-xs font-bold hover:bg-active"
              >
                <RefreshCw className="size-3.5" /> New code
              </button>
            )}
          </div>
          <p className="mt-1 truncate font-mono text-[11px] text-faint">{teamInviteUrl(team.code, typeof window !== "undefined" ? window.location.origin : undefined).replace(/^https?:\/\//, "")}</p>
        </div>
      </div>

      {/* Announcement */}
      <div className="mt-4 rounded-xl bg-black/20 p-3">
        <div className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-sub uppercase"><Megaphone className="size-3.5" /> Announcement</div>
        {canTeam(myRole, "announce") ? (
          <div className="mt-1.5 flex gap-2">
            <input value={ann} onChange={(e) => setAnn(e.target.value)} maxLength={500} placeholder="Pin a message for the whole team…" className="min-w-0 flex-1 rounded-lg border border-line bg-transparent px-3 py-2 text-sm outline-none focus:border-accent" />
            <button onClick={() => void setTeamAnnouncement(team.id, ann)} className="rounded-lg bg-accent px-4 text-sm font-bold text-white">Save</button>
          </div>
        ) : (
          <p className="mt-1 text-sm">{team.announcement || "No announcement yet."}</p>
        )}
      </div>

      {/* Invite friends by DM */}
      {staff && (
        <div className="mt-4">
          <div className="flex items-center justify-between">
            <h4 className="flex items-center gap-1.5 font-bold"><UserPlus className="size-4" /> Invite friends by DM</h4>
            {invitable.length > 0 && (
              <button onClick={() => setPicked(new Set(invitable.slice(0, INVITE_BATCH_LIMIT)))} className="text-xs font-bold text-accent hover:underline">
                Select all friends ({Math.min(invitable.length, INVITE_BATCH_LIMIT)})
              </button>
            )}
          </div>
          <p className="mt-0.5 text-xs text-sub">Each picked friend gets a DM with your team card and a Join button. Blocks and DM privacy are always respected, max {INVITE_BATCH_LIMIT} per send — only friends can be picked, never strangers.</p>
          {invitable.length === 0 ? (
            <p className="mt-2 text-sm text-sub">All your friends are already in this team.</p>
          ) : (
            <>
              <div className="mt-2 max-h-52 space-y-1 overflow-y-auto pr-1">
                {invitable.map((id) => (
                  <label key={id} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-hover">
                    <input
                      type="checkbox"
                      checked={picked.has(id)}
                      onChange={(e) => setPicked((prev) => {
                        const next = new Set(prev);
                        if (e.target.checked) next.add(id);
                        else next.delete(id);
                        return next;
                      })}
                      className="size-4 accent-[#5865f2]"
                    />
                    <Avatar userId={id} size={28} />
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold">{profiles[id]?.display_name ?? "…"}</span>
                    <span className="text-xs text-sub">@{profiles[id]?.username}</span>
                  </label>
                ))}
              </div>
              <button disabled={sending || !picked.size} onClick={() => void sendInvites()} className="mt-2 w-full rounded-full bg-accent py-2.5 font-bold text-white disabled:opacity-50">
                {sending ? "Sending…" : `Send invite DM${picked.size === 1 ? "" : "s"} (${picked.size})`}
              </button>
            </>
          )}
          {lastResult && <p className="mt-2 text-xs font-semibold text-sub">{lastResult}</p>}
        </div>
      )}

      {/* Members */}
      <div className="mt-4">
        <h4 className="mb-1.5 flex items-center gap-1.5 font-bold"><Users className="size-4" /> Members</h4>
        <div className="divide-y divide-line/40">
          {members.map((m) => {
            const p = profiles[m.userId];
            const isMe = m.userId === me;
            return (
              <div key={m.userId} className="flex items-center gap-2.5 py-2">
                <Avatar userId={m.userId} size={32} showStatus />
                <div className="min-w-0 flex-1">
                  <NameTag userId={m.userId} className="font-semibold" />
                  <div className="text-xs text-sub">@{p?.username} · {m.role}</div>
                </div>
                {canTeam(myRole, "manageRoles") && !isMe && m.role !== "owner" && (
                  <button
                    onClick={() => void setTeamRole(team.id, m.userId, m.role === "admin" ? "member" : "admin")}
                    className="rounded-full bg-hover px-2.5 py-1 text-[11px] font-bold hover:bg-active"
                  >
                    {m.role === "admin" ? "Make member" : "Make admin"}
                  </button>
                )}
                {canTeam(myRole, "kick") && !isMe && m.role !== "owner" && (
                  <button
                    onClick={() => confirm(`Remove ${p?.display_name ?? "this member"} from ${team.name}?`) && void kickTeamMember(team.id, m.userId)}
                    className="grid size-7 place-items-center rounded-full text-sub hover:bg-dnd/20 hover:text-dnd"
                    aria-label="Remove member"
                  >
                    <X className="size-4" />
                  </button>
                )}
                {isMe && <span className="text-[11px] font-bold text-faint">YOU</span>}
              </div>
            );
          })}
        </div>
      </div>

      {/* Team settings + danger zone */}
      {canTeam(myRole, "editTeam") && (
        <div className="mt-4 rounded-xl bg-black/20 p-3">
          <div className="text-xs font-bold tracking-wide text-sub uppercase">Team settings</div>
          <div className="mt-2 flex gap-2">
            <input value={editName} onChange={(e) => setEditName(e.target.value)} maxLength={60} className="min-w-0 flex-1 rounded-lg border border-line bg-transparent px-3 py-2 text-sm outline-none focus:border-accent" />
            <button onClick={() => void setTeamDetails(team.id, { name: editName })} className="rounded-lg bg-hover px-4 text-sm font-bold hover:bg-active">Rename</button>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {COLORS.map((c) => (
              <button key={c} onClick={() => void setTeamDetails(team.id, { iconColor: c })} className={cn("size-7 rounded-full ring-2", team.iconColor === c ? "ring-white" : "ring-transparent")} style={{ background: c }} aria-label={`Team colour ${c}`} />
            ))}
            <span className="mx-1 h-6 w-px bg-line" />
            {EMOJIS.map((e) => (
              <button key={e} onClick={() => void setTeamDetails(team.id, { iconEmoji: e })} className={cn("grid size-8 place-items-center rounded-full", team.iconEmoji === e ? "bg-accent/25 ring-2 ring-accent" : "bg-black/20")}>
                {e}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {myRole !== "owner" && (
          <button
            onClick={() => confirm(`Leave ${team.name}?`) && void leaveTeam(team.id).then(() => onSelect(null))}
            className="flex items-center gap-1.5 rounded-full bg-hover px-4 py-2 text-sm font-semibold text-dnd hover:bg-dnd/15"
          >
            <LogOut className="size-4" /> Leave team
          </button>
        )}
        {canTeam(myRole, "deleteTeam") && (
          <button
            onClick={() => confirm(`Delete "${team.name}" for everyone? This can't be undone.`) && void deleteTeam(team.id).then(() => onSelect(null))}
            className="flex items-center gap-1.5 rounded-full bg-hover px-4 py-2 text-sm font-semibold text-dnd hover:bg-dnd/15"
          >
            <Trash2 className="size-4" /> Delete team
          </button>
        )}
        <span className="ml-auto flex items-center gap-1 text-[11px] text-faint"><Check className="size-3" /> Code joins are instant — no approval queue</span>
      </div>
    </section>
  );
}
