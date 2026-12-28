"use client";

/**
 * Admin → Founder (profile powers) — the founder-only (rank 5) surface
 * Martin asked for: from one place, search any member and grant/revoke
 * the verified checkmark, force a new username, suspend or ban the
 * account. Every write goes through the EXISTING sanctioned RPCs —
 * admin_grant_badge / admin_revoke_badge (the checkmark is the seeded
 * "verified" badge, the same state NexusGram's profile RPC reads),
 * admin_set_username (collision-checked, audit-logged), admin_ban /
 * admin_ban_until / admin_unban (suspension IS the timed ban: it lifts
 * itself when banned_until passes) — so the server re-checks rank on
 * every call and writes the audit row itself. Nothing here writes
 * profile columns directly, and protect_profile_columns is untouched.
 *
 * Rank gates, stated plainly: this TAB is founder-only (rank 5), as
 * asked. The underlying RPCs keep their long-standing staff gates
 * (ban: rank 2+, badge grant and rename: rank 3+, target strictly below
 * the caller), so other staff keep the same powers in the Members and
 * Manage tabs — this tab is the founder's consolidated home for them.
 * The one new RPC, admin_set_display_name, ships as an unapplied SQL
 * file and is founder-only server-side too; until Martin applies it,
 * the display-name field says so instead of pretending.
 */
import { useCallback, useEffect, useState } from "react";
import { Crown } from "lucide-react";
import { banUntil, banUser, grantBadge, listUsers, revokeBadge, unbanUser } from "@/lib/admin";
import { SUSPEND_PRESETS, isSuspended, rankOf, suspendUntil } from "@/lib/adminManage";
import {
  canUseFounderPowers,
  isMissingDisplayNameRpc,
  normalizeDisplayNameInput,
  normalizeUsernameInput,
  renameErrorMessage,
  suspensionSummary,
  userHasVerified,
  verifiedBadgeId,
  FOUNDER_RANK,
} from "@/lib/founderPowers";
import { errorText, supabase } from "@/lib/supabase";
import { checklistScore, launchChecklist, type ChecklistStatus } from "@/lib/launchChecklist";
import type { UpstreamFlags } from "@/lib/upstreamHealth";
import { toast, useApp } from "@/store/app";
import Avatar from "@/components/ui/Avatar";
import { VerifiedCheck } from "@/components/ui/NameTag";
import type { AdminUserRow } from "@/lib/types";

const EMPTY: string[] = [];
const section = "rounded-2xl border border-line bg-side p-4";
const btn = "rounded-full bg-hover px-3 py-1.5 text-xs font-bold hover:bg-active disabled:opacity-50";
const btnDanger = "rounded-full bg-red-500/15 px-3 py-1.5 text-xs font-bold text-red-300 hover:bg-red-500/25 disabled:opacity-50";
const input = "w-full rounded-xl border border-line bg-transparent px-3 py-2 text-sm outline-none focus:border-accent";
const select = "rounded-xl bg-menu px-2.5 py-2 text-sm outline-none";

export default function FounderPowers({ me, rank }: { me: string; rank: number }) {
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<AdminUserRow[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);

  const search = useCallback(async (q: string) => {
    setSearching(true);
    setUsers(await listUsers(q));
    setSearching(false);
  }, []);
  useEffect(() => {
    void search("");
  }, [search]);

  if (!canUseFounderPowers(rank)) return <p className="text-sub">Founder only.</p>;

  const selected = users?.find((u) => u.id === selectedId) ?? null;

  return (
    <div className="space-y-4">
      <p className="flex items-start gap-2 text-sm text-sub">
        <Crown className="mt-0.5 size-4 shrink-0 text-amber-300" />
        <span>
          Founder profile powers — checkmark, rename, suspend and ban for any member, in one place. Every action runs through the existing
          server RPCs, which re-check rank and write the audit log; timed suspensions lift themselves when they expire.
        </span>
      </p>

      <LaunchChecklistCard />

      <section className={section}>
        <h3 className="font-semibold">Find a member</h3>
        <div className="mt-3 flex gap-2">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void search(query);
            }}
            placeholder="Search name or username…"
            className={`${input} flex-1`}
            aria-label="Search users"
          />
          <button onClick={() => void search(query)} disabled={searching} className={btn}>
            {searching ? "Searching…" : "Search"}
          </button>
        </div>
        {users === null ? (
          <p className="mt-3 text-sm text-sub">Loading users…</p>
        ) : users.length === 0 ? (
          <p className="mt-3 text-sm text-sub">No users match that search.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line/60">
            {users.slice(0, 50).map((u) => (
              <li key={u.id}>
                <button
                  onClick={() => setSelectedId(u.id)}
                  className={`flex w-full flex-wrap items-center gap-2 py-2 text-left hover:bg-hover/50 ${selectedId === u.id ? "bg-hover/40" : ""}`}
                >
                  <Avatar userId={u.id} size={32} plain />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1 truncate font-semibold">
                      {u.display_name}
                      <VerifiedChip userId={u.id} />
                    </span>
                    <span className="block truncate text-xs text-sub">
                      @{u.username} · {u.site_role} · joined {new Date(u.created_at).toLocaleDateString()}
                    </span>
                  </span>
                  <span className="ml-auto flex shrink-0 flex-wrap items-center gap-1.5 text-[11px] font-bold">
                    {isSuspended(u) && <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-red-300">{u.banned_until === "infinity" ? "banned" : "suspended"}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {(users?.length ?? 0) > 50 && <p className="mt-2 text-xs text-sub">Showing the first 50 — narrow the search to find someone specific.</p>}
      </section>

      {selected && <FounderUserCard key={selected.id} user={selected} me={me} onChanged={() => void search(query)} />}
    </div>
  );
}

const CHECKLIST_TONE: Record<ChecklistStatus, string> = {
  done: "bg-emerald-500/15 text-emerald-300",
  waiting: "bg-amber-500/15 text-amber-300",
  action: "bg-red-500/15 text-red-300",
  info: "bg-white/10 text-sub",
};
const CHECKLIST_LABEL: Record<ChecklistStatus, string> = { done: "Clear", waiting: "Waiting", action: "Action needed", info: "Note" };

/**
 * Founder launch checklist (1.110.0) — what still stands between Nexus
 * and a clean launch, in one card. Live facts (server key presence,
 * TURN minting) come from the staff health route + the credentials
 * probe; Apple/TestFlight facts can't be probed from here, so they
 * carry their last-checked date in the row itself.
 */
function LaunchChecklistCard() {
  const [flags, setFlags] = useState<UpstreamFlags | null>(null);
  const [turnLive, setTurnLive] = useState(false);
  useEffect(() => {
    void (async () => {
      try {
        const { data: session } = await supabase.auth.getSession();
        const token = session.session?.access_token;
        const res = await fetch("/api/admin/health", { headers: token ? { Authorization: `Bearer ${token}` } : undefined }).catch(() => null);
        if (res && res.ok) {
          const j = (await res.json()) as { upstreams?: UpstreamFlags };
          if (j.upstreams) setFlags(j.upstreams);
        }
      } catch {
        /* the card renders with unknowns as not-ready */
      }
      try {
        const r = await fetch("/api/turn-credentials", { headers: { accept: "application/json" } });
        const j = (await r.json().catch(() => null)) as { configured?: unknown } | null;
        setTurnLive(!!r.ok && j?.configured === true);
      } catch {
        setTurnLive(false);
      }
    })();
  }, []);
  const items = launchChecklist({
    appStore: { state: "Waiting for Review", checkedOn: "2026-12-26" },
    testflight: { publicLinkLive: true, buildLabel: "build 17" },
    quota: { restrictionOn: "2027-01-08" },
    upstreams: { anthropic: !!flags?.anthropic, cobalt: !!flags?.cobalt },
    turnEphemeral: turnLive,
    now: Date.now(),
  });
  const score = checklistScore(items);
  return (
    <section className={section}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold">Launch checklist</h3>
        <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-bold text-sub">
          {score.done} of {score.total} clear{score.actions ? ` · ${score.actions} action${score.actions === 1 ? "" : "s"} for you` : ""}
        </span>
      </div>
      <ul className="mt-3 space-y-2.5">
        {items.map((item) => (
          <li key={item.id} className="flex gap-2.5 text-sm">
            <span className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${CHECKLIST_TONE[item.status]}`}>{CHECKLIST_LABEL[item.status]}</span>
            <div className="min-w-0">
              <span className="font-semibold">{item.title}</span>
              <div className="text-sub">{item.detail}</div>
              {item.nextStep && <div className="text-xs text-sub">Next: {item.nextStep}</div>}
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-sub">Server facts refresh from the health route on open. The Apple row is dated — the daily App Store watch keeps it honest.</p>
    </section>
  );
}

function VerifiedChip({ userId }: { userId: string }) {
  const catalog = useApp((s) => s.badges);
  const owned = useApp((s) => s.userBadges[userId] ?? EMPTY);
  return userHasVerified(owned, catalog) ? <VerifiedCheck size={15} /> : null;
}

function FounderUserCard({ user, me, onChanged }: { user: AdminUserRow; me: string; onChanged: () => void }) {
  const catalog = useApp((s) => s.badges);
  const owned = useApp((s) => s.userBadges[user.id] ?? EMPTY);
  const [busy, setBusy] = useState(false);

  const isSelf = user.id === me;
  // The server refuses rank actions on targets at/above the caller; with
  // the founder at rank 5 that only bites for another founder account.
  const rankBlocked = !isSelf && rankOf(user.site_role) >= FOUNDER_RANK;
  const verifiedId = verifiedBadgeId(catalog);
  const verified = userHasVerified(owned, catalog);
  const suspended = isSuspended(user);
  const suspension = suspensionSummary(user);

  const [nameDraft, setNameDraft] = useState("");
  const [nameError, setNameError] = useState("");
  const [displayDraft, setDisplayDraft] = useState("");
  const [displayError, setDisplayError] = useState("");
  const [displayPending, setDisplayPending] = useState(false);
  const [presetId, setPresetId] = useState("24h");
  const [reason, setReason] = useState("");

  const toggleVerified = async () => {
    if (!verifiedId) {
      toast("The verified badge isn't in the badge catalog yet", "error");
      return;
    }
    setBusy(true);
    const ok = verified ? await revokeBadge(user.id, verifiedId) : await grantBadge(user.id, verifiedId);
    setBusy(false);
    if (ok) toast(verified ? `Checkmark removed from @${user.username}` : `@${user.username} now has the verified checkmark`, "success");
  };

  const doRename = async () => {
    const check = normalizeUsernameInput(nameDraft);
    if (!check.ok) {
      setNameError(check.error);
      return;
    }
    if (check.value === user.username) {
      setNameError("That's already their username.");
      return;
    }
    if (!confirm(`Rename @${user.username} → @${check.value}? They keep their account, messages and followers.`)) return;
    setBusy(true);
    setNameError("");
    const { error } = await supabase.rpc("admin_set_username", { p_user: user.id, p_username: check.value });
    setBusy(false);
    if (error) {
      setNameError(renameErrorMessage(errorText(error)));
      return;
    }
    toast(`Username is now @${check.value}`, "success");
    setNameDraft("");
    onChanged();
  };

  const doDisplayName = async () => {
    const check = normalizeDisplayNameInput(displayDraft);
    if (!check.ok) {
      setDisplayError(check.error);
      return;
    }
    if (check.value === user.display_name) {
      setDisplayError("That's already their display name.");
      return;
    }
    if (!confirm(`Set ${user.display_name}'s display name to “${check.value}”?`)) return;
    setBusy(true);
    setDisplayError("");
    const { error } = await supabase.rpc("admin_set_display_name", { p_user: user.id, p_name: check.value });
    setBusy(false);
    if (error) {
      const msg = errorText(error);
      if (isMissingDisplayNameRpc(msg)) {
        setDisplayPending(true);
        return;
      }
      setDisplayError(msg);
      return;
    }
    toast(`Display name is now “${check.value}”`, "success");
    setDisplayDraft("");
    onChanged();
  };

  const doSuspend = () => {
    const preset = SUSPEND_PRESETS.find((p) => p.id === presetId) ?? SUSPEND_PRESETS[1]!;
    const label = preset.minutes === null ? "permanently ban" : `suspend for ${preset.label.toLowerCase()}`;
    if (!confirm(`${label} @${user.username}${reason.trim() ? ` — reason: ${reason.trim()}` : ""}?`)) return;
    const until = suspendUntil(preset);
    setBusy(true);
    void (async () => {
      const ok = until ? await banUntil(user.id, until, reason.trim()) : await banUser(user.id, null, reason.trim());
      setBusy(false);
      if (ok) onChanged();
    })();
  };

  const doUnsuspend = () => {
    if (!confirm(`Lift the suspension on @${user.username} now?`)) return;
    setBusy(true);
    void (async () => {
      const ok = await unbanUser(user.id);
      setBusy(false);
      if (ok) onChanged();
    })();
  };

  return (
    <section className={section}>
      <div className="flex items-center gap-3">
        <Avatar userId={user.id} size={44} plain />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 truncate text-lg font-black">
            {user.display_name}
            {verified && <VerifiedCheck size={18} />}
          </div>
          <div className="truncate text-sm text-sub">
            @{user.username} · {user.site_role} · member #{user.member_no ?? "—"} · {user.message_count} messages
          </div>
        </div>
      </div>

      {suspension && (
        <p className="mt-3 rounded-xl bg-red-500/10 px-3 py-2 text-sm font-semibold text-red-300">{suspension}</p>
      )}
      {rankBlocked && (
        <p className="mt-3 rounded-xl bg-rail px-3 py-2 text-sm text-sub">
          Read-only here: @{user.username} is also founder-ranked, and the server only lets you manage members ranked below you.
        </p>
      )}

      {/* verified checkmark */}
      <div className="mt-4 border-t border-line/60 pt-4">
        <h4 className="flex items-center gap-2 font-semibold">
          Verified checkmark <VerifiedCheck size={16} />
        </h4>
        <p className="mt-1 text-sm text-sub">
          {verified ? `@${user.username} has the checkmark.` : `@${user.username} doesn't have the checkmark.`} It&apos;s the OG blue badge, shown next to
          their name in chat, on their profile and on NexusGram. It is a Nexus badge granted by the founder — not a verification by any outside
          platform.
        </p>
        <button onClick={() => void toggleVerified()} disabled={busy || !verifiedId} className={`${btn} mt-2`}>
          {verified ? "Remove checkmark" : "Give checkmark"}
        </button>
        {!verifiedId && <p className="mt-1 text-xs text-sub">The badge catalog is still loading — try again in a moment.</p>}
      </div>

      {/* rename */}
      <div className="mt-4 border-t border-line/60 pt-4">
        <h4 className="font-semibold">Rename</h4>
        <p className="mt-1 text-sm text-sub">
          Force a new @username (the server checks the name rules and refuses a name that&apos;s taken — it is never stolen from another account)
          or a new display name. Both changes are written to the audit log.
        </p>
        <div className="mt-2 flex gap-2">
          <input
            value={nameDraft}
            onChange={(e) => {
              setNameDraft(e.target.value);
              setNameError("");
            }}
            placeholder={`New username (now @${user.username})`}
            className={input}
            aria-label="New username"
          />
          <button onClick={() => void doRename()} disabled={busy || rankBlocked || !nameDraft.trim()} className={`${btn} shrink-0`}>
            Rename
          </button>
        </div>
        {nameError && <p className="mt-1.5 text-sm font-semibold text-red-300">{nameError}</p>}
        <div className="mt-2 flex gap-2">
          <input
            value={displayDraft}
            onChange={(e) => {
              setDisplayDraft(e.target.value);
              setDisplayError("");
            }}
            placeholder={`New display name (now ${user.display_name})`}
            className={input}
            aria-label="New display name"
          />
          <button onClick={() => void doDisplayName()} disabled={busy || rankBlocked || !displayDraft.trim()} className={`${btn} shrink-0`}>
            Set name
          </button>
        </div>
        {displayError && <p className="mt-1.5 text-sm font-semibold text-red-300">{displayError}</p>}
        {displayPending && (
          <p className="mt-1.5 rounded-xl bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
            Display-name forcing is ready in the app but its database function ships as a migration file
            (20270102000000_admin_set_display_name.sql) that hasn&apos;t been applied yet — it needs Martin&apos;s approval. Username renames above
            already work.
          </p>
        )}
      </div>

      {/* suspend / ban */}
      <div className="mt-4 border-t border-line/60 pt-4">
        <h4 className="font-semibold">Suspend / ban</h4>
        <p className="mt-1 text-sm text-sub">
          The existing account ban, in founder form: a timed suspension blocks sign-in and posting until it expires (it lifts itself), a permanent
          ban has no expiry. {isSelf && "You can't suspend or ban your own account — the server blocks that too."}
        </p>
        {suspended ? (
          <button onClick={doUnsuspend} disabled={busy || isSelf} className={`${btn} mt-2`}>
            Unsuspend now
          </button>
        ) : (
          <>
            <div className="mt-2 flex gap-2">
              <select value={presetId} onChange={(e) => setPresetId(e.target.value)} className={`${select} flex-1`} aria-label="Suspend duration">
                {SUSPEND_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.id === "perm" ? "Permanent (ban)" : p.label}
                  </option>
                ))}
              </select>
              <button onClick={doSuspend} disabled={busy || rankBlocked || isSelf} className={btnDanger}>
                {presetId === "perm" ? "Ban account" : "Suspend"}
              </button>
            </div>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value.slice(0, 200))}
              placeholder="Reason (stored with the ban, shown to staff)"
              className={`${input} mt-2`}
              aria-label="Ban reason"
            />
          </>
        )}
      </div>
    </section>
  );
}
