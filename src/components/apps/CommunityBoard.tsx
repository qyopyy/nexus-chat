"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowBigUp, Bug, ClipboardList, Lightbulb, RefreshCw, Search, Send } from "lucide-react";
import { useApp } from "@/store/app";
import {
  canSubmitCommunity,
  communityStatusLabel,
  fetchBoard,
  fetchBugfixQueue,
  fetchMine,
  filterRequests,
  isCommunityStaff,
  loadOutbox,
  rankFromRole,
  setStatus,
  sortRequests,
  submitRequest,
  submissionsUsedToday,
  loadSubmissionLog,
  toggleVote,
  COMMUNITY_CATEGORIES,
  COMMUNITY_DAILY_LIMIT,
  COMMUNITY_STATUSES,
  type CommunityDraft,
  type CommunityRequest,
  type CommunitySort,
  type CommunityStatus,
} from "@/lib/community";
import { cn } from "@/lib/utils";

type Tab = "board" | "feature" | "bugfix" | "mine";

/**
 * Community Contributions — open to any signed-in user.
 *  · Board: public FEATURE requests with upvotes (bugfixes are private to
 *    their author + staff by design, so they never appear here).
 *  · Report a fix / New feature: proposal forms. Staff review everything;
 *    nothing auto-merges code — the copy says so.
 *  · Mine: my submissions with their real server statuses.
 *  · Staff (rank ≥ 2) additionally get status controls and the bugfix
 *    review queue (in Mine).
 * Until the backend migration lands, everything fails soft: the board
 * shows the "being switched on" state and submissions land in a
 * device-local outbox, labelled as not sent.
 */
export default function CommunityBoard({ myName: myNameProp, myId: myIdProp }: { myName?: string; myId?: string | null } = {}) {
  const storeId = useApp((s) => s.userId);
  const profile = useApp((s) => (s.userId ? s.profiles[s.userId] : undefined));
  const myId = myIdProp !== undefined ? myIdProp : storeId;
  const myName = myNameProp ?? profile?.display_name ?? profile?.username ?? "";
  const rank = rankFromRole(profile?.site_role);
  const staff = isCommunityStaff(rank);
  void myName;

  const [tab, setTab] = useState<Tab>("board");
  const [backend, setBackend] = useState<boolean | null>(null);
  const [board, setBoard] = useState<CommunityRequest[]>([]);
  const [voted, setVoted] = useState<Set<number>>(new Set());
  const [mine, setMine] = useState<CommunityRequest[]>([]);
  const [queue, setQueue] = useState<CommunityRequest[]>([]);
  const [outbox, setOutbox] = useState<CommunityDraft[]>([]);
  const [sort, setSort] = useState<CommunitySort>("top");
  const [query, setQuery] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // feature form
  const [fTitle, setFTitle] = useState("");
  const [fBody, setFBody] = useState("");
  const [fCategory, setFCategory] = useState<string>("general");
  // bugfix form
  const [bTitle, setBTitle] = useState("");
  const [bWhat, setBWhat] = useState("");
  const [bWhere, setBWhere] = useState("");
  const [bFix, setBFix] = useState("");

  const refresh = useCallback(async () => {
    const [b, m] = await Promise.all([fetchBoard(), fetchMine(myId)]);
    setBoard(b.requests);
    setVoted(new Set(b.votedIds));
    setMine(m.requests);
    setBackend(b.backend && m.backend);
    setOutbox(loadOutbox());
    if (staff) {
      const q = await fetchBugfixQueue();
      setQueue(q.requests);
    }
  }, [myId, staff]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const usedToday = useMemo(
    () => submissionsUsedToday({ mineCreatedAt: mine.map((r) => r.createdAt), outbox, log: loadSubmissionLog(), backendOk: backend === true }),
    [mine, outbox, backend],
  );
  const gate = canSubmitCommunity(usedToday, rank);

  const shown = useMemo(() => sortRequests(filterRequests(board, query), sort), [board, query, sort]);

  const vote = async (r: CommunityRequest) => {
    const on = !voted.has(r.id);
    // Optimistic: flip locally first, reconcile with the RPC's count.
    setVoted((prev) => {
      const next = new Set(prev);
      if (on) next.add(r.id);
      else next.delete(r.id);
      return next;
    });
    setBoard((prev) => prev.map((x) => (x.id === r.id ? { ...x, votes: Math.max(0, x.votes + (on ? 1 : -1)) } : x)));
    const res = await toggleVote(r.id, on);
    if (!res.ok) {
      // Roll the optimistic flip back — never show a vote that didn't land.
      setVoted((prev) => {
        const next = new Set(prev);
        if (on) next.delete(r.id);
        else next.add(r.id);
        return next;
      });
      setBoard((prev) => prev.map((x) => (x.id === r.id ? { ...x, votes: Math.max(0, x.votes + (on ? -1 : 1)) } : x)));
      setNote(res.missing ? "Voting isn't switched on yet — the community board is still being set up on the server." : "That vote didn't go through — try again.");
      if (res.missing) setBackend(false);
      return;
    }
    if (res.votes != null) setBoard((prev) => prev.map((x) => (x.id === r.id ? { ...x, votes: res.votes as number } : x)));
  };

  const changeStatus = async (r: CommunityRequest, status: CommunityStatus) => {
    const res = await setStatus(r.id, status);
    if (!res.ok) {
      setNote(res.missing ? "Status changes aren't switched on yet — the community board is still being set up on the server." : "That status change didn't go through (staff only).");
      if (res.missing) setBackend(false);
      return;
    }
    const apply = (list: CommunityRequest[]) => list.map((x) => (x.id === r.id ? { ...x, status } : x));
    setBoard(apply);
    setMine(apply);
    setQueue(apply);
    setNote(`Status set to “${communityStatusLabel(status)}”.`);
  };

  const submitFeature = async () => {
    setBusy(true);
    setNote(null);
    const res = await submitRequest({ kind: "feature", title: fTitle, body: fBody, category: fCategory }, { userId: myId, rank });
    setBusy(false);
    if (res.outcome === "rejected") {
      setNote(res.message);
      return;
    }
    setFTitle("");
    setFBody("");
    if (res.outcome === "sent") {
      setNote("Sent — thanks! Staff review every request; watch “Mine” for its status. Nothing is built automatically.");
      setTab("mine");
      void refresh();
    } else {
      setNote(res.message);
      setOutbox(loadOutbox());
      setTab("mine");
    }
  };

  const submitBugfix = async () => {
    setBusy(true);
    setNote(null);
    const body = [
      `What happens:\n${bWhat.trim()}`,
      bWhere.trim() ? `Where it happens:\n${bWhere.trim()}` : null,
      bFix.trim() ? `Proposed fix:\n${bFix.trim()}` : null,
    ]
      .filter(Boolean)
      .join("\n\n");
    const res = await submitRequest({ kind: "bugfix", title: bTitle, body, category: "general" }, { userId: myId, rank });
    setBusy(false);
    if (res.outcome === "rejected") {
      setNote(res.message);
      return;
    }
    setBTitle("");
    setBWhat("");
    setBWhere("");
    setBFix("");
    if (res.outcome === "sent") {
      setNote("Sent — thanks! Bug-fix proposals are reviewed by staff; nothing is merged automatically. Watch “Mine” for its status.");
      setTab("mine");
      void refresh();
    } else {
      setNote(res.message);
      setOutbox(loadOutbox());
      setTab("mine");
    }
  };

  const tabBtn = (id: Tab, label: string, icon: React.ReactNode) => (
    <button
      key={id}
      type="button"
      onClick={() => setTab(id)}
      className={cn("flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-bold transition", tab === id ? "bg-accent text-white" : "bg-black/20 text-sub hover:text-txt")}
    >
      {icon}
      {label}
    </button>
  );

  const statusSelect = (r: CommunityRequest) =>
    staff ? (
      <select
        value={r.status}
        onChange={(e) => void changeStatus(r, e.target.value as CommunityStatus)}
        aria-label="Set status (staff)"
        className="rounded-full bg-chat px-2 py-1 text-xs font-bold outline-none"
      >
        {COMMUNITY_STATUSES.map((s) => (
          <option key={s} value={s}>
            {communityStatusLabel(s)}
          </option>
        ))}
      </select>
    ) : (
      <span className="rounded-full bg-black/25 px-2 py-1 text-xs font-bold text-sub">{communityStatusLabel(r.status)}</span>
    );

  const itemRow = (r: CommunityRequest, { votable = false }: { votable?: boolean } = {}) => (
    <li key={r.id} className="flex gap-3 py-3">
      {votable && (
        <button
          type="button"
          onClick={() => void vote(r)}
          aria-pressed={voted.has(r.id)}
          aria-label={voted.has(r.id) ? "Remove my vote" : "Vote for this request"}
          className={cn("flex h-fit shrink-0 flex-col items-center rounded-2xl px-2.5 py-1.5 text-xs font-black transition", voted.has(r.id) ? "bg-accent text-white" : "bg-black/25 text-sub hover:text-txt")}
        >
          <ArrowBigUp className="size-4" />
          {r.votes}
        </button>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">{r.kind === "bugfix" ? "🐛 " : "💡 "}{r.title}</span>
          <span className="rounded-full bg-black/20 px-2 py-0.5 text-[11px] font-bold text-sub">{r.category}</span>
          {statusSelect(r)}
        </div>
        <p className="mt-1 text-sm whitespace-pre-wrap text-sub">{r.body}</p>
        <div className="mt-1 text-xs text-sub">{new Date(r.createdAt).toLocaleDateString()} · {r.votes} vote{r.votes === 1 ? "" : "s"}</div>
      </div>
    </li>
  );

  const inputCls = "rounded-2xl bg-chat px-4 py-3 text-sm outline-none ring-accent/60 placeholder:text-sub focus:ring-2";

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-4">
      <div className="rounded-3xl bg-side p-4 text-sm leading-relaxed">
        <div className="font-bold">Community contributions</div>
        <p className="mt-1 text-sub">
          Anyone signed in can suggest a feature or propose a bug fix. <b className="text-txt">Staff review every submission</b> — a proposal is a suggestion the team
          reads, never code that merges itself. Feature requests are public so people can vote; bug reports are only visible to you and staff.
        </p>
        {!gate.ok && <p className="mt-2 rounded-xl bg-black/25 px-3 py-2 text-xs">You've used today's {COMMUNITY_DAILY_LIMIT} community submissions — the limit resets tomorrow. Staff (moderators and up) aren't limited.</p>}
        {gate.limit != null && gate.ok && <p className="mt-1 text-xs text-sub">Submissions today: {usedToday} of {COMMUNITY_DAILY_LIMIT} (staff are exempt).</p>}
      </div>

      {backend === false && (
        <div className="rounded-3xl bg-side p-4 text-sm">
          <b>Community board is being switched on</b> — the server side isn't live yet, so submissions are saved on this device meanwhile (see “Mine”). They have{" "}
          <b>not</b> reached the team. Votes and statuses will start working when the board goes live.
        </div>
      )}

      <div className="flex gap-1.5 rounded-full bg-side p-1">
        {tabBtn("board", "Board", <ClipboardList className="size-3.5" />)}
        {tabBtn("feature", "New feature", <Lightbulb className="size-3.5" />)}
        {tabBtn("bugfix", "Report a fix", <Bug className="size-3.5" />)}
        {tabBtn("mine", "Mine", <Send className="size-3.5" />)}
      </div>

      {note && <p className="rounded-xl bg-black/25 px-3 py-2 text-xs">{note}</p>}

      {tab === "board" && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className={cn(inputCls, "flex min-w-0 flex-1 items-center gap-2 py-2.5")}>
              <Search className="size-4 shrink-0 text-sub" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search feature requests…" aria-label="Search feature requests" className="min-w-0 flex-1 bg-transparent outline-none" />
            </label>
            {(["top", "newest"] as CommunitySort[]).map((s) => (
              <button key={s} type="button" onClick={() => setSort(s)} className={cn("rounded-full px-3 py-2 text-xs font-bold transition", sort === s ? "bg-accent text-white" : "bg-black/20 text-sub hover:text-txt")}>
                {s === "top" ? "Top" : "Newest"}
              </button>
            ))}
            <button type="button" onClick={() => void refresh()} className="grid size-9 place-items-center rounded-full text-sub hover:bg-hover hover:text-txt" aria-label="Refresh board">
              <RefreshCw className="size-4" />
            </button>
          </div>
          <div className="rounded-3xl bg-side px-4 py-1">
            {backend === null ? (
              <p className="py-3 text-sm text-sub">Loading the board…</p>
            ) : shown.length === 0 ? (
              <p className="py-3 text-sm text-sub">{backend === false ? "The board isn't live yet — be the first to save an idea under “New feature” (it'll wait on this device)." : query ? "Nothing matches that search." : "No feature requests yet — be the first under “New feature”."}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-black/20">{shown.map((r) => itemRow(r, { votable: true }))}</ul>
            )}
          </div>
        </div>
      )}

      {tab === "feature" && (
        <div className="flex flex-col gap-3 rounded-3xl bg-side p-4">
          <input value={fTitle} onChange={(e) => setFTitle(e.target.value)} maxLength={120} placeholder="Title — e.g. Add a dark theme to Drive" aria-label="Feature title" className={inputCls} />
          <select value={fCategory} onChange={(e) => setFCategory(e.target.value)} aria-label="Category" className={inputCls}>
            {COMMUNITY_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                Category: {c}
              </option>
            ))}
          </select>
          <textarea value={fBody} onChange={(e) => setFBody(e.target.value)} maxLength={4000} rows={5} placeholder="What should Nexus do? Who is it for, and how would it work?" aria-label="Feature details" className={cn(inputCls, "resize-none")} />
          <p className="text-xs leading-relaxed text-sub">Public on the board so other members can vote. Staff review every request and set its status — suggesting a feature doesn't guarantee it ships.</p>
          <button type="button" onClick={() => void submitFeature()} disabled={busy || !gate.ok} className="flex items-center justify-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-bold text-white transition hover:bg-accent/85 disabled:opacity-40">
            <Send className="size-4" /> {busy ? "Sending…" : "Send feature request"}
          </button>
        </div>
      )}

      {tab === "bugfix" && (
        <div className="flex flex-col gap-3 rounded-3xl bg-side p-4">
          <input value={bTitle} onChange={(e) => setBTitle(e.target.value)} maxLength={120} placeholder="Short summary — e.g. Calls drop when I switch tabs" aria-label="Bug summary" className={inputCls} />
          <textarea value={bWhat} onChange={(e) => setBWhat(e.target.value)} maxLength={4000} rows={4} placeholder="What happens? Steps to make it happen help a lot…" aria-label="Bug description" className={cn(inputCls, "resize-none")} />
          <input value={bWhere} onChange={(e) => setBWhere(e.target.value)} maxLength={300} placeholder="Where does it happen? (screen / app / device — optional)" aria-label="Where it happens" className={inputCls} />
          <textarea value={bFix} onChange={(e) => setBFix(e.target.value)} maxLength={2000} rows={3} placeholder="Proposed fix — what do you think should change? (optional)" aria-label="Proposed fix" className={cn(inputCls, "resize-none")} />
          <p className="text-xs leading-relaxed text-sub">
            Only you and staff can see bug reports. A proposed fix is a <b>suggestion the team reviews</b> — it is never applied or merged automatically.
          </p>
          <button type="button" onClick={() => void submitBugfix()} disabled={busy || !gate.ok} className="flex items-center justify-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-bold text-white transition hover:bg-accent/85 disabled:opacity-40">
            <Send className="size-4" /> {busy ? "Sending…" : "Send bug-fix proposal"}
          </button>
        </div>
      )}

      {tab === "mine" && (
        <div className="flex flex-col gap-4">
          <div className="rounded-3xl bg-side px-4 py-1">
            <div className="pt-3 text-xs font-bold tracking-wide text-sub uppercase">My submissions</div>
            {mine.length === 0 && outbox.length === 0 ? (
              <p className="py-3 text-sm text-sub">Nothing yet. Feature requests and bug-fix proposals you send will be listed here with their status.</p>
            ) : (
              <>
                {mine.length > 0 && <ul className="flex flex-col divide-y divide-black/20">{mine.map((r) => itemRow(r))}</ul>}
                {outbox.length > 0 && (
                  <>
                    <div className="pt-3 text-xs font-bold tracking-wide text-sub uppercase">Saved on this device (not sent)</div>
                    <ul className="flex flex-col divide-y divide-black/20">
                      {outbox.map((d, i) => (
                        <li key={`${d.createdAt}-${i}`} className="py-3">
                          <div className="text-sm font-semibold">{d.kind === "bugfix" ? "🐛 " : "💡 "}{d.title}</div>
                          <p className="mt-1 text-sm whitespace-pre-wrap text-sub">{d.body}</p>
                          <div className="mt-1 text-xs text-sub">Saved on this device {new Date(d.createdAt).toLocaleDateString()} — the board wasn't reachable, so this hasn't reached the team.</div>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </>
            )}
          </div>

          {staff && (
            <div className="rounded-3xl bg-side px-4 py-1">
              <div className="pt-3 text-xs font-bold tracking-wide text-sub uppercase">Bug-fix review queue (staff)</div>
              {queue.length === 0 ? (
                <p className="py-3 text-sm text-sub">{backend === false ? "The queue needs the live board." : "No bug-fix proposals waiting."}</p>
              ) : (
                <ul className="flex flex-col divide-y divide-black/20">{queue.map((r) => itemRow(r))}</ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
