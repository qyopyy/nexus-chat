"use client";

// Nexus Drive Trio UI (1.84.0): the Drive Lab tab — storage forecast, folder
// breakdown, transfer history, pinned searches, offline eviction planner and
// the Wrapped share card — plus the file-tags sheet and the vault passphrase
// strength meter. Vibely tokens only (bg-panel / bg-menu / text-sub…).
import { useMemo, useState } from "react";
import { Download, Pin, PinOff, Search, Sparkles, Trash2, TrendingUp, X } from "lucide-react";
import { fmtBytes, type VaultFile } from "@/lib/protect";
import { offlineList, removeOffline } from "@/lib/driveOffline";
import { loadUsageSnaps } from "@/lib/driveMega";
import { toast } from "@/store/app";
import { cn } from "@/lib/utils";
import {
  evictPlan,
  folderBreakdown,
  loadDriveTrioSettings,
  loadPinnedSearches,
  loadTransferLog,
  passphraseStrength,
  saveDriveTrioSettings,
  savePinnedSearches,
  saveTransferLog,
  tagCounts,
  togglePinnedSearch,
  usageForecast,
  wrappedCardLines,
  type FileTags,
} from "@/lib/driveTrio";

const card = "rounded-3xl bg-panel p-4";
const h3 = "text-xs font-bold tracking-widest text-sub uppercase";

/** Item 11 — passphrase strength meter for the Private Vault sheets. */
export function PassStrengthMeter({ pw }: { pw: string }) {
  if (!pw) return null;
  const s = passphraseStrength(pw);
  const colors = ["bg-rose-500", "bg-rose-400", "bg-amber-400", "bg-lime-400", "bg-emerald-400"];
  return (
    <div className="space-y-1.5" aria-live="polite">
      <div className="flex gap-1" role="img" aria-label={`Passphrase strength: ${s.label}`}>
        {[0, 1, 2, 3, 4].map((i) => (
          <span key={i} className={cn("h-1.5 flex-1 rounded-full", i <= s.score ? colors[s.score] : "bg-hover")} />
        ))}
      </div>
      <p className="text-xs text-sub">
        <b className="text-txt">{s.label}</b>
        {s.tips.length > 0 && <> · {s.tips[0]}</>}
      </p>
    </div>
  );
}

/** Item 1 — per-file tags editor body (device-local); the host wraps it in a sheet. */
export function TagEditor({ file, all, onSave }: { file: VaultFile; all: FileTags; onSave: (next: FileTags) => void }) {
  const [draft, setDraft] = useState("");
  const mine = all[file.id] ?? [];
  const counts = useMemo(() => tagCounts(all), [all]);
  const popular = counts.filter((c) => !mine.includes(c.tag)).slice(0, 8);
  const set = (tags: string[]) => onSave({ ...all, [file.id]: tags });
  const add = (raw: string) => {
    const t = raw.trim().toLowerCase().replace(/\s+/g, "-").slice(0, 24);
    if (!t || mine.includes(t)) return;
    set([...mine, t].slice(0, 12));
    setDraft("");
  };
  return (
    <>
      <p className="text-sm text-sub">Tags live on this device and power the tag filters in Files. A file can carry up to 12.</p>
      <div className="flex flex-wrap gap-1.5">
        {mine.length === 0 && <span className="text-sm text-sub">No tags yet.</span>}
        {mine.map((t) => (
          <button key={t} onClick={() => set(mine.filter((x) => x !== t))} className="flex items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-xs font-bold text-white" aria-label={`Remove tag ${t}`}>
            {t} <X className="size-3" />
          </button>
        ))}
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add(draft);
        }}
      >
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add a tag…" aria-label="New tag" className="min-w-0 flex-1 rounded-xl bg-menu px-3 py-2.5 text-sm outline-none ring-1 ring-black/20 placeholder:text-sub focus:ring-accent" />
        <button className="rounded-full bg-accent px-4 py-2 text-sm font-semibold text-white">Add</button>
      </form>
      {popular.length > 0 && (
        <div>
          <p className="mb-1.5 text-xs font-bold text-sub">Your tags</p>
          <div className="flex flex-wrap gap-1.5">
            {popular.map((c) => (
              <button key={c.tag} onClick={() => add(c.tag)} className="rounded-full bg-hover px-2.5 py-1 text-xs font-semibold">
                {c.tag} · {c.count}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

/** The Drive Lab tab (items 5, 6, 11, 13, 14, 15 + Wrapped card). */
export function DriveLabTab({
  files,
  usedBytes,
  sharesCount,
  onRunSearch,
  onOpenFile,
}: {
  files: VaultFile[];
  usedBytes: number;
  sharesCount: number;
  onRunSearch: (q: string) => void;
  onOpenFile: (f: VaultFile) => void;
}) {
  const [lockOnHide, setLockOnHide] = useState(() => loadDriveTrioSettings().lockOnHide);
  const forecast = useMemo(() => usageForecast(loadUsageSnaps(), usedBytes), [usedBytes]);
  const slices = useMemo(() => folderBreakdown(files), [files]);
  const [log, setLog] = useState(() => loadTransferLog());
  const [pinned, setPinned] = useState(() => loadPinnedSearches());
  const [offline, setOffline] = useState(() => offlineList());
  const [capMb, setCapMb] = useState(500);
  const plan = useMemo(() => evictPlan(offline, capMb * 1024 * 1024), [offline, capMb]);
  const planBytes = plan.reduce((s, id) => s + (offline.find((e) => e.id === id)?.bytes ?? 0), 0);
  const wrapped = useMemo(() => {
    const year = new Date().getFullYear();
    const artists = new Map<string, number>();
    let audio = 0;
    for (const f of files) {
      if ((f.mime ?? "").startsWith("audio/") || /\.(mp3|flac|wav|m4a|ogg)$/i.test(f.name)) audio++;
      if (f.artist) artists.set(f.artist, (artists.get(f.artist) ?? 0) + 1);
    }
    return wrappedCardLines(
      {
        year,
        addedThisYear: files.filter((f) => new Date(f.created_at).getFullYear() === year).length,
        totalBytes: files.reduce((s, f) => s + f.bytes, 0),
        totalFiles: files.length,
        audioCount: audio,
        topArtists: [...artists.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 3),
        mostShared: null,
      },
      fmtBytes,
    );
  }, [files]);

  const shareWrapped = async () => {
    const cv = document.createElement("canvas");
    cv.width = 1080;
    cv.height = 1080;
    const g = cv.getContext("2d");
    if (!g) return;
    const grad = g.createLinearGradient(0, 0, 1080, 1080);
    grad.addColorStop(0, "#1c1c1e");
    grad.addColorStop(1, "#2a1b4d");
    g.fillStyle = grad;
    g.fillRect(0, 0, 1080, 1080);
    g.fillStyle = "#7c5cff";
    g.font = "900 92px system-ui, sans-serif";
    g.fillText("Nexus Drive", 72, 170);
    g.fillStyle = "#ffffff";
    g.font = "800 64px system-ui, sans-serif";
    g.fillText(wrapped.title.replace("Nexus Drive ", ""), 72, 260);
    g.font = "500 44px system-ui, sans-serif";
    g.fillStyle = "#c9c4d6";
    wrapped.lines.forEach((l, i) => g.fillText(l, 72, 400 + i * 76));
    g.font = "600 34px system-ui, sans-serif";
    g.fillStyle = "#8f89a3";
    g.fillText("nexusproject.cc", 72, 990);
    const { saveBlob } = await import("@/lib/saveFile");
    const blob = await new Promise<Blob | null>((res) => cv.toBlob(res, "image/png"));
    if (blob) {
      await saveBlob(blob, "nexus-drive-wrapped.png");
      toast("Wrapped card saved", "success");
    }
  };

  return (
    <div className="space-y-3">
      <section className={card} aria-label="Vault privacy">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className={h3}>Private Vault</h3>
            <p className="mt-1 text-sm font-semibold">Lock the vault when Drive is hidden</p>
            <p className="text-xs text-sub">Switch apps or hide the tab and the vault re-locks, so the passphrase is needed again.</p>
          </div>
          <button
            role="switch"
            aria-checked={lockOnHide}
            aria-label="Lock vault when hidden"
            onClick={() => { const next = !lockOnHide; saveDriveTrioSettings({ ...loadDriveTrioSettings(), lockOnHide: next }); setLockOnHide(next); }}
            className={cn("relative h-7 w-12 shrink-0 rounded-full transition-colors", lockOnHide ? "bg-accent" : "bg-hover")}
          >
            <span className={cn("absolute top-0.5 size-6 rounded-full bg-white transition-all", lockOnHide ? "left-[22px]" : "left-0.5")} />
          </button>
        </div>
      </section>
      <section className={card} aria-label="Storage forecast">
        <h3 className={cn(h3, "flex items-center gap-1.5")}><TrendingUp className="size-4 text-accent" /> Storage forecast</h3>
        {forecast.days < 2 ? (
          <p className="mt-2 text-sm text-sub">Not enough history yet — Drive records a usage snapshot each day you visit, and the forecast appears once there are two.</p>
        ) : (
          <div className="mt-2 space-y-1 text-sm">
            <p>
              Growing <b>{fmtBytes(Math.abs(forecast.dailyGrowth))}/day</b> ({forecast.trend}) over the last {forecast.days} days.
            </p>
            <p className="text-sub">At this pace you&apos;ll be at about <b className="text-txt">{fmtBytes(forecast.projected30)}</b> in 30 days. Your plan is unlimited, so this is purely informational.</p>
          </div>
        )}
        {slices.length > 0 && (
          <div className="mt-3 space-y-1.5">
            <p className={h3}>Where it lives</p>
            {slices.map((s) => (
              <div key={s.folder} className="flex items-center gap-2 text-sm">
                <span className="w-28 shrink-0 truncate font-semibold">{s.folder}</span>
                <span className="h-2 min-w-8 flex-1 overflow-hidden rounded-full bg-hover">
                  <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.max(2, s.pct)}%` }} />
                </span>
                <span className="shrink-0 text-xs text-sub">{fmtBytes(s.bytes)} · {s.count}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className={card} aria-label="Wrapped">
        <h3 className={cn(h3, "flex items-center gap-1.5")}><Sparkles className="size-4 text-accent" /> {wrapped.title}</h3>
        <ul className="mt-2 space-y-1 text-sm">
          {wrapped.lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
          <li className="text-sub">{sharesCount} active share link{sharesCount === 1 ? "" : "s"}</li>
        </ul>
        <button onClick={() => void shareWrapped()} className="mt-3 flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-sm font-semibold text-white">
          <Download className="size-4" /> Save share card (PNG)
        </button>
      </section>

      <section className={card} aria-label="Pinned searches">
        <h3 className={cn(h3, "flex items-center gap-1.5")}><Pin className="size-4 text-accent" /> Pinned searches</h3>
        {pinned.length === 0 ? (
          <p className="mt-2 text-sm text-sub">Pin a search from the Files search box (try <button className="font-bold text-accent" onClick={() => onRunSearch("type:audio")}>type:audio</button> or <button className="font-bold text-accent" onClick={() => onRunSearch(">100mb")}>larger than 100 MB</button>) and it stays here, one tap away.</p>
        ) : (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {pinned.map((p) => (
              <span key={p} className="flex items-center overflow-hidden rounded-full bg-hover">
                <button onClick={() => onRunSearch(p)} className="flex items-center gap-1 px-3 py-1.5 text-xs font-bold">
                  <Search className="size-3" /> {p}
                </button>
                <button
                  aria-label={`Unpin ${p}`}
                  onClick={() => { const next = togglePinnedSearch(pinned, p); savePinnedSearches(next); setPinned(next); }}
                  className="px-2 py-1.5 hover:bg-menu"
                >
                  <PinOff className="size-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </section>

      <section className={card} aria-label="Transfer history">
        <div className="flex items-center justify-between gap-2">
          <h3 className={h3}>Transfer history</h3>
          {log.length > 0 && (
            <button onClick={() => { saveTransferLog([]); setLog([]); }} className="text-xs font-bold text-sub hover:text-txt">Clear</button>
          )}
        </div>
        {log.length === 0 ? (
          <p className="mt-2 text-sm text-sub">Uploads and downloads on this device will be listed here.</p>
        ) : (
          <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto">
            {log.slice(0, 30).map((e) => (
              <li key={e.id} className="flex items-center gap-2 text-sm">
                <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10px] font-black", e.kind === "upload" ? "bg-emerald-500/20 text-emerald-300" : "bg-sky-500/20 text-sky-300")}>{e.kind === "upload" ? "UP" : "DOWN"}</span>
                <span className="min-w-0 flex-1 truncate">{e.name}</span>
                <span className="shrink-0 text-xs text-sub">{fmtBytes(e.bytes)} · {new Date(e.at).toLocaleDateString()}</span>
                {!e.ok && <span className="shrink-0 text-xs font-bold text-rose-300">failed</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={card} aria-label="Offline space planner">
        <h3 className={h3}>Offline space planner</h3>
        {offline.length === 0 ? (
          <p className="mt-2 text-sm text-sub">Nothing is saved offline right now. Save files for offline from the Offline tab and this planner helps you trim them to a size budget, oldest first.</p>
        ) : (
          <>
            <p className="mt-2 text-sm text-sub">
              {offline.length} files · {fmtBytes(offline.reduce((s, e) => s + e.bytes, 0))} on this device.
            </p>
            <label className="mt-2 flex items-center gap-2 text-sm">
              Keep at most
              <input type="number" min={0} max={100000} value={capMb} onChange={(e) => setCapMb(Math.max(0, Number(e.target.value) || 0))} className="w-24 rounded-lg bg-menu px-2 py-1.5 text-sm outline-none ring-1 ring-black/20 focus:ring-accent" aria-label="Offline cap in megabytes" />
              MB
            </label>
            {plan.length === 0 ? (
              <p className="mt-2 text-sm text-emerald-300">Already within budget — nothing to remove.</p>
            ) : (
              <>
                <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto">
                  {plan.map((id) => {
                    const e = offline.find((x) => x.id === id);
                    if (!e) return null;
                    const f = files.find((x) => x.id === id);
                    return (
                      <li key={id} className="flex items-center gap-2 text-sm">
                        <button className="min-w-0 flex-1 truncate text-left hover:underline" onClick={() => f && onOpenFile(f)}>{e.name}</button>
                        <span className="shrink-0 text-xs text-sub">{fmtBytes(e.bytes)} · {new Date(e.at).toLocaleDateString()}</span>
                      </li>
                    );
                  })}
                </ul>
                <button
                  onClick={async () => {
                    for (const id of plan) await removeOffline(id);
                    setOffline(offlineList());
                    toast(`Removed ${plan.length} offline cop${plan.length === 1 ? "y" : "ies"} (${fmtBytes(planBytes)})`, "success");
                  }}
                  className="mt-3 flex items-center gap-1.5 rounded-full bg-rose-500 px-4 py-2 text-sm font-semibold text-white"
                >
                  <Trash2 className="size-4" /> Remove {plan.length} oldest ({fmtBytes(planBytes)})
                </button>
              </>
            )}
          </>
        )}
      </section>
    </div>
  );
}
