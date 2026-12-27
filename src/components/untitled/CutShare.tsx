"use client";

// Cutroom — share links and who listened (reworked in 1.109.0).

import { useMemo, useState } from "react";
import { Copy, Download, ExternalLink, Eye, EyeOff, FileDown, Headphones, Link2, Lock, MessageSquareText, Pencil, RefreshCw, Share2, Trash2, WandSparkles } from "lucide-react";
import { useApp, toast } from "@/store/app";
import { cn } from "@/lib/utils";
import Avatar from "@/components/ui/Avatar";
import { createShare, renameShare, revokeShare, shareUrl, updateSharePermission, type SharePermission, type UntitledListen, type UntitledProject, type UntitledShare, type UntitledTrack } from "@/lib/untitled";
import { EXPIRY_PRESETS, cleanHours, expiryText, isExpired, listenSummary, listensByDay, listensCsv, makePassword, plural, shareMessage, timeAgo } from "@/lib/cutroomKit";
import { Btn, Chip, ConfirmSheet, Empty, IconBtn, PromptSheet, Segmented, Stat, copyOut, copyText, focusRing, inputClass, selectClass, shareOut, useCanShare, useNow } from "./CutUi";

type Perm = "listen" | "download";
const PERM_LABEL: Record<Perm, string> = { listen: "Listen only", download: "Listen and download" };
const permOf = (p: SharePermission): Perm => (p === "listen" ? "listen" : "download");

export function SharePanel({ project, shares, onChange }: { project: UntitledProject; shares: UntitledShare[]; onChange: () => void }) {
  const [permission, setPermission] = useState<Perm>("listen");
  const [label, setLabel] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [hours, setHours] = useState<number | null>(168);
  const [custom, setCustom] = useState("");
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<{ share: UntitledShare; password: string } | null>(null);
  const [turnOff, setTurnOff] = useState<UntitledShare | null>(null);
  const [naming, setNaming] = useState<UntitledShare | null>(null);
  const canShare = useCanShare();
  const now = useNow();

  const expiresIn = custom.trim() ? cleanHours(custom) : hours;
  const live = shares.filter((s) => !isExpired(s.expires_at, now));
  const lapsed = shares.filter((s) => isExpired(s.expires_at, now));

  const create = async () => {
    setBusy(true);
    try {
      const share = await createShare(project.id, { permission, password: password.trim(), expiresInHours: expiresIn, label: label.trim() });
      // The link exists from here on, whether or not this device lets it be copied.
      setMade({ share, password: password.trim() });
      const copied = await copyText(shareUrl(share.token));
      toast(copied ? "Link made and copied" : "Link made. Copy it from the box below.", "success");
      setPassword("");
      setShowPass(false);
      setLabel("");
      onChange();
    } catch (e) {
      toast(String((e as Error)?.message ?? e), "error");
    } finally {
      setBusy(false);
    }
  };

  const send = async (share: UntitledShare) => {
    const url = shareUrl(share.token);
    if (!(await shareOut({ title: project.title, text: `${project.title} (work in progress)`, url }))) void copyOut(url, "Link copied");
  };

  return (
    <div className="space-y-5" data-share-panel>
      <section className="rounded-3xl border border-white/[0.08] bg-white/[0.03] p-4" aria-label="Make a share link">
        <h2 className="text-base font-semibold">Make a link</h2>
        <p className="mt-0.5 text-xs text-[#8a8478]">Whoever has the link can hear this cut in their browser, with no account.</p>

        <div className="mt-4 space-y-4">
          <div>
            <p className="mb-1.5 text-xs text-[#8a8478]">What they can do</p>
            <Segmented label="What people with the link can do" value={permission} onChange={setPermission} options={[{ id: "listen", label: PERM_LABEL.listen, icon: <Headphones className="size-3.5" /> }, { id: "download", label: PERM_LABEL.download, icon: <Download className="size-3.5" /> }]} testId="share-permission" />
          </div>

          <label className="block text-xs text-[#8a8478]">
            Who is it for? Only you see this name.
            <input value={label} onChange={(e) => setLabel(e.target.value.slice(0, 80))} placeholder="Anna, for mix notes" className={cn(inputClass, "mt-1.5 text-sm")} data-share-label />
          </label>

          <div>
            <label className="block text-xs text-[#8a8478]" htmlFor="cut-share-pass">
              Password (optional)
            </label>
            <div className="mt-1.5 flex items-center gap-1.5">
              <div className="relative min-w-0 flex-1">
                <input id="cut-share-pass" type={showPass ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value.slice(0, 72))} placeholder="No password" autoComplete="new-password" className={cn(inputClass, "pr-11 text-sm")} data-share-pass />
                <IconBtn label={showPass ? "Hide the password" : "Show the password"} size="sm" className="absolute top-1/2 right-1 -translate-y-1/2 max-md:size-9" onClick={() => setShowPass((v) => !v)}>
                  {showPass ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </IconBtn>
              </div>
              <Btn
                variant="soft"
                icon={<WandSparkles className="size-3.5" />}
                onClick={() => {
                  setPassword(makePassword(crypto.getRandomValues(new Uint8Array(12))));
                  setShowPass(true);
                }}
                data-share-makepass
              >
                Make one
              </Btn>
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-xs text-[#8a8478]">The link stops working after</p>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="When the link stops working">
              {EXPIRY_PRESETS.map((p) => (
                <Chip key={p.label} active={!custom.trim() && hours === p.hours} onClick={() => (setHours(p.hours), setCustom(""))} data-expiry={p.hours ?? "never"}>
                  {p.label}
                </Chip>
              ))}
              <label className="inline-flex items-center gap-1.5 text-xs text-[#8a8478]">
                <span className="sr-only">Or a number of hours</span>
                <input value={custom} onChange={(e) => setCustom(e.target.value.replace(/[^0-9.]/g, "").slice(0, 5))} inputMode="numeric" placeholder="or hours" className={cn(inputClass, "w-24 rounded-full py-1.5 text-center text-xs max-md:py-2.5")} data-share-hours />
              </label>
            </div>
          </div>
        </div>

        <Btn variant="primary" size="md" className="mt-5" icon={<Link2 className="size-4" />} busy={busy} onClick={() => void create()} data-share-create>
          Make the link
        </Btn>
        <p className="mt-2 text-xs text-[#8a8478]">
          {PERM_LABEL[permission]}
          {password.trim() ? ", with a password" : ", no password"}, {expiresIn ? `stops working in ${expiresIn < 48 ? plural(expiresIn, "hour") : plural(Math.round(expiresIn / 24), "day")}` : "never stops working"}.
        </p>
      </section>

      {made && (
        <section className="rounded-3xl border border-[#c4a574]/40 bg-[#c4a574]/[0.07] p-4" aria-label="The new link" data-share-made>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Your link is ready</h2>
            <Btn variant="ghost" onClick={() => setMade(null)}>
              Done
            </Btn>
          </div>
          <input readOnly value={shareUrl(made.share.token)} onFocus={(e) => e.currentTarget.select()} aria-label="The share link" className={cn(inputClass, "mt-2 font-mono text-xs")} data-share-url />
          {made.password && (
            <p className="mt-2 text-xs text-[#cfc8ba]">
              Password: <span className="font-mono font-semibold text-[#f4f1ea] select-all">{made.password}</span>. Note it now: it is not shown again.
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <Btn variant="primary" icon={<Copy className="size-3.5" />} onClick={() => void copyOut(shareUrl(made.share.token), "Link copied")} data-share-copy>
              Copy the link
            </Btn>
            <Btn variant="soft" icon={<MessageSquareText className="size-3.5" />} onClick={() => void copyOut(shareMessage(project.title, shareUrl(made.share.token), { password: made.password || undefined, expiresAt: made.share.expires_at }), made.password ? "Message copied, password included" : "Message copied")} data-share-copymsg>
              Copy a message{made.password ? " with the password" : ""}
            </Btn>
            {canShare && (
              <Btn variant="soft" icon={<Share2 className="size-3.5" />} onClick={() => void send(made.share)}>
                Send
              </Btn>
            )}
          </div>
        </section>
      )}

      <section aria-label="Links that work">
        <h2 className="mb-2 text-sm font-semibold text-[#cfc8ba]">
          Links that work <span className="font-normal tabular-nums text-[#8a8478]">{live.length}</span>
        </h2>
        {live.length === 0 ? (
          <Empty icon={<Link2 className="size-6" />} title="No links yet" body="Make one above and send it to whoever should hear this cut." testId="share-empty" />
        ) : (
          <ul className="space-y-2">
            {live.map((s) => (
              <ShareRow key={s.id} share={s} now={now} canShare={canShare} onCopy={() => void copyOut(shareUrl(s.token), "Link copied")} onSend={() => void send(s)} onName={() => setNaming(s)} onOff={() => setTurnOff(s)} onPermission={(p) => void updateSharePermission(s.id, p).then((ok) => ok && (toast(`Now: ${PERM_LABEL[p].toLowerCase()}`, "success"), onChange()))} />
            ))}
          </ul>
        )}
      </section>

      {lapsed.length > 0 && (
        <section aria-label="Links that ran out">
          <h2 className="mb-2 text-sm font-semibold text-[#cfc8ba]">
            Ran out <span className="font-normal tabular-nums text-[#8a8478]">{lapsed.length}</span>
          </h2>
          <ul className="space-y-2">
            {lapsed.map((s) => (
              <ShareRow key={s.id} share={s} now={now} canShare={false} lapsed onCopy={() => {}} onSend={() => {}} onName={() => setNaming(s)} onOff={() => setTurnOff(s)} onPermission={() => {}} />
            ))}
          </ul>
        </section>
      )}

      <PromptSheet
        open={!!naming}
        title="Name this link"
        label="Who is it for? Only you see this."
        maxLength={80}
        allowEmpty
        initial={naming?.label ?? ""}
        placeholder="Anna, for mix notes"
        confirmLabel="Save"
        onSubmit={async (value) => {
          if (!naming) return;
          if (!(await renameShare(naming.id, value))) return false;
          onChange();
        }}
        onClose={() => setNaming(null)}
        testId="share-name-sheet"
      />
      <ConfirmSheet
        open={!!turnOff}
        title={turnOff && isExpired(turnOff.expires_at, now) ? "Remove this link?" : "Turn this link off?"}
        danger
        confirmLabel={turnOff && isExpired(turnOff.expires_at, now) ? "Remove" : "Turn it off"}
        body={turnOff && isExpired(turnOff.expires_at, now) ? "It has already run out. Removing it only tidies this list." : "Anyone who has it will no longer get in, and it cannot be turned back on. You can always make a new link."}
        onConfirm={async () => {
          if (!turnOff) return;
          if (await revokeShare(turnOff.id)) {
            toast(isExpired(turnOff.expires_at, now) ? "Link removed" : "Link turned off");
            if (made?.share.id === turnOff.id) setMade(null);
            onChange();
          }
        }}
        onClose={() => setTurnOff(null)}
        testId="share-off-sheet"
      />
    </div>
  );
}

function ShareRow({
  share: s,
  now,
  canShare,
  lapsed,
  onCopy,
  onSend,
  onName,
  onOff,
  onPermission,
}: {
  share: UntitledShare;
  now: number;
  canShare: boolean;
  lapsed?: boolean;
  onCopy: () => void;
  onSend: () => void;
  onName: () => void;
  onOff: () => void;
  onPermission: (p: Perm) => void;
}) {
  const soon = !!s.expires_at && !lapsed && Date.parse(s.expires_at) - now < 24 * 3600_000;
  return (
    <li className={cn("rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3", lapsed && "opacity-70")} data-share={s.id}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="truncate text-sm font-semibold">{s.label || "Link with no name"}</span>
            {s.pass_hash && (
              <span className="inline-flex items-center gap-1 text-[11px] text-[#c4a574]">
                <Lock className="size-3" /> Password
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-[#8a8478]">
            {plural(s.views, "open")}, {plural(s.listens, "listen")}, made {timeAgo(s.created_at, now)}
            {s.last_at ? `, last used ${timeAgo(s.last_at, now)}` : ", not used yet"}
          </p>
          <p className={cn("mt-0.5 text-xs", lapsed ? "text-[#eaa9a9]" : soon ? "text-[#e3c27a]" : "text-[#8a8478]")} data-share-expiry>
            {lapsed ? "Ran out" : `This link ${expiryText(s.expires_at, now)}`}
          </p>
        </div>
        <IconBtn label={s.label ? `Rename the link for ${s.label}` : "Name this link"} size="sm" onClick={onName} data-share-name>
          <Pencil className="size-4" />
        </IconBtn>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {!lapsed && (
          <>
            <Btn variant="soft" icon={<Copy className="size-3.5" />} onClick={onCopy} data-share-rowcopy>
              Copy
            </Btn>
            {canShare && (
              <Btn variant="soft" icon={<Share2 className="size-3.5" />} onClick={onSend}>
                Send
              </Btn>
            )}
            <a href={shareUrl(s.token)} target="_blank" rel="noopener noreferrer" className={cn("inline-flex min-h-9 items-center gap-1.5 rounded-full bg-white/[0.08] px-3.5 text-xs font-semibold text-[#f4f1ea] hover:bg-white/[0.13] max-md:min-h-11 max-md:px-4", focusRing)}>
              <ExternalLink className="size-3.5" /> Open
            </a>
            <label>
              <span className="sr-only">What people with this link can do</span>
              <select value={permOf(s.permission)} onChange={(e) => onPermission(e.target.value as Perm)} className={selectClass} data-share-perm>
                <option value="listen">{PERM_LABEL.listen}</option>
                <option value="download">{PERM_LABEL.download}</option>
              </select>
            </label>
          </>
        )}
        <Btn variant="danger" className="ml-auto" icon={<Trash2 className="size-3.5" />} onClick={onOff} data-share-off>
          {lapsed ? "Remove" : "Turn off"}
        </Btn>
      </div>
    </li>
  );
}

export function ActivityPanel({ listens, tracks, onRefresh, onShare }: { listens: UntitledListen[]; tracks: UntitledTrack[]; onRefresh: () => Promise<void>; onShare: () => void }) {
  const profiles = useApp((s) => s.profiles);
  const [trackFilter, setTrackFilter] = useState("all");
  const [refreshing, setRefreshing] = useState(false);
  const now = useNow();
  const titleOf = (id: string | null) => (id ? (tracks.find((t) => t.id === id)?.title ?? "A removed track") : "The cut");
  const who = (l: UntitledListen) => {
    const p = l.listener_id ? profiles[l.listener_id] : null;
    return p ? `@${p.username}` : l.guest_name || (l.listener_id ? "A Nexus member" : "Someone with a link");
  };
  const shown = useMemo(() => (trackFilter === "all" ? listens : listens.filter((l) => l.track_id === trackFilter)), [listens, trackFilter]);
  const summary = useMemo(() => listenSummary(listens, now), [listens, now]);
  const days = useMemo(() => listensByDay(shown, now), [shown, now]);
  const heard = useMemo(() => tracks.filter((t) => listens.some((l) => l.track_id === t.id)), [tracks, listens]);

  const refresh = async () => {
    setRefreshing(true);
    await onRefresh();
    setRefreshing(false);
  };

  if (!listens.length) {
    return (
      <Empty icon={<Headphones className="size-6" />} title="Nobody has listened yet" body="Send a share link and every play shows up here, with the track and the time." testId="activity-empty">
        <Btn variant="primary" icon={<Link2 className="size-4" />} onClick={onShare}>
          Make a share link
        </Btn>
        <Btn variant="outline" icon={<RefreshCw className="size-3.5" />} busy={refreshing} onClick={() => void refresh()}>
          Check again
        </Btn>
      </Empty>
    );
  }

  return (
    <div data-activity-panel>
      <div className="grid grid-cols-4 gap-2">
        <Stat value={summary.total} label={listens.length >= 100 ? "latest listens" : summary.total === 1 ? "listen" : "listens"} />
        <Stat value={summary.today} label="in the last day" />
        <Stat value={summary.week} label="in the last week" />
        <Stat value={summary.people} label={summary.people === 1 ? "listener" : "listeners"} />
      </div>
      {summary.topTrackId && (
        <p className="mt-3 text-sm text-[#cfc8ba]" data-activity-top>
          Played most: <span className="font-semibold text-[#f4f1ea]">{titleOf(summary.topTrackId)}</span>, {plural(summary.topCount, "time")}.
        </p>
      )}
      {listens.length >= 100 && <p className="mt-1 text-xs text-[#8a8478]">Showing the latest 100 listens.</p>}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <label className="min-w-0">
          <span className="sr-only">Show listens of one track</span>
          <select value={trackFilter} onChange={(e) => setTrackFilter(e.target.value)} className={cn(selectClass, "max-w-56")} data-activity-filter>
            <option value="all">All tracks</option>
            {heard.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
        </label>
        <span className="ml-auto flex gap-2">
          <Btn
            variant="soft"
            icon={<FileDown className="size-3.5" />}
            onClick={() =>
              void import("@/lib/saveFile").then(({ saveBlob }) => saveBlob(new Blob([listensCsv(shown, who, titleOf)], { type: "text/csv" }), "cutroom-listens.csv")).then(
                (result) => result !== "cancelled" && toast("Listens saved", "success"),
                () => toast("The file could not be saved on this device.", "error"),
              )
            }
            data-activity-csv
          >
            Spreadsheet
          </Btn>
          <IconBtn label="Refresh the listens" busy={refreshing} onClick={() => void refresh()} data-activity-refresh>
            <RefreshCw className="size-4.5" />
          </IconBtn>
        </span>
      </div>

      {days.length === 0 ? (
        <p className="mt-6 text-center text-sm text-[#8a8478]">No listens of that track yet.</p>
      ) : (
        days.map((group) => (
          <section key={group.day} className="mt-4" aria-label={group.day}>
            <h3 className="mb-1.5 text-xs font-semibold text-[#8a8478]">
              {group.day} <span className="font-normal tabular-nums">{group.items.length}</span>
            </h3>
            <ul className="space-y-1">
              {group.items.map((l) => (
                <li key={l.id} className="flex items-center gap-3 rounded-2xl px-2 py-1.5 hover:bg-white/[0.04]" data-listen={l.id}>
                  {l.listener_id ? <Avatar userId={l.listener_id} size={32} /> : <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white/[0.07] text-[#8a8478]"><Headphones className="size-4" /></span>}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{who(l)}</span>
                    <span className="block truncate text-xs text-[#8a8478]">{titleOf(l.track_id)}</span>
                  </span>
                  <time dateTime={l.created_at} className="shrink-0 text-xs tabular-nums text-[#8a8478]" title={new Date(l.created_at).toLocaleString()}>
                    {new Date(l.created_at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}
                  </time>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
