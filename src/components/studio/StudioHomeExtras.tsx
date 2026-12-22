"use client";

/**
 * Studio home extras (1.56.0) — the block under the dashboard stats:
 * quick actions, a merged recent-activity feed (videos / releases /
 * Drive), storage-by-kind bars, pinnable Acetate projects, on-device
 * session notes, an EQ + headphone quick switch (the same Acetate player
 * store the player uses), and a studio-data JSON export. Everything is
 * wired to real data; pins and notes are labelled on-device because they
 * live in localStorage.
 */
import { useEffect, useMemo, useState } from "react";
import { loadLibrary, type AcetateProject } from "@/lib/acetate";
import { useAcetatePlayer } from "@/lib/acetatePlayer";
import { EQ_PRESETS, HEADPHONE_PROFILES, type HeadphoneProfileId } from "@/lib/audioEq";
import { listReleases } from "@/lib/dist";
import { fmtBytes, listVault, type VaultFile } from "@/lib/protect";
import {
  buildStudioExport,
  orderPinned,
  parsePins,
  parseSessionNote,
  recentActivity,
  storageByKind,
  togglePin,
  NOTES_KEY,
  PINS_KEY,
  type SessionNote,
} from "@/lib/studioHome";
import { myVideos } from "@/lib/videos";
import { toast } from "@/store/app";
import { openRelease, studioGo, useStudio } from "@/store/studio";

const card = "rounded-3xl border border-line/60 bg-panel/60 p-4 space-y-3";
const h3 = "text-sm font-bold tracking-wide text-sub uppercase";

export default function StudioHomeExtras() {
  const [files, setFiles] = useState<VaultFile[] | null>(null);
  const [activity, setActivity] = useState<ReturnType<typeof recentActivity> | null>(null);
  const [projects, setProjects] = useState<AcetateProject[] | null>(null);
  const [pins, setPins] = useState<string[]>(() => parsePins(typeof window !== "undefined" ? localStorage.getItem(PINS_KEY) : null));
  const [note, setNote] = useState<SessionNote>(() => parseSessionNote(typeof window !== "undefined" ? localStorage.getItem(NOTES_KEY) : null));
  const eq = useAcetatePlayer((s) => s.eq);
  const eqOn = useAcetatePlayer((s) => s.eqOn);
  const eqPreset = useAcetatePlayer((s) => s.eqPreset);
  const headphoneProfile = useAcetatePlayer((s) => s.headphoneProfile);
  const applyEqPreset = useAcetatePlayer((s) => s.applyEqPreset);
  const toggleEq = useAcetatePlayer((s) => s.toggleEq);
  const setHeadphoneProfile = useAcetatePlayer((s) => s.setHeadphoneProfile);

  useEffect(() => {
    let live = true;
    void (async () => {
      const [vids, rels, vault] = await Promise.allSettled([myVideos(), listReleases(), listVault()]);
      if (!live) return;
      const filesOk = vault.status === "fulfilled" ? vault.value : [];
      setFiles(filesOk);
      setActivity(
        recentActivity({
          videos: vids.status === "fulfilled" ? vids.value : [],
          releases: rels.status === "fulfilled" ? rels.value : [],
          files: filesOk,
        }),
      );
      try {
        const lib = await loadLibrary();
        if (live) setProjects(lib.projects);
      } catch {
        if (live) setProjects([]);
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  const storage = useMemo(() => (files ? storageByKind(files) : []), [files]);
  const orderedProjects = useMemo(() => (projects ? orderPinned(projects, pins) : []), [projects, pins]);

  const savePins = (next: string[]) => {
    setPins(next);
    try { localStorage.setItem(PINS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  };
  const saveNote = (text: string) => {
    const next = { text, at: Date.now() };
    setNote(next);
    try { localStorage.setItem(NOTES_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  };

  const exportData = () => {
    const payload = buildStudioExport({
      exportedAt: new Date().toISOString(),
      pins,
      note,
      eq: { preset: eqPreset, on: eqOn, gains: eq },
      headphoneProfile,
      activity: activity ?? [],
      storage,
    });
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `nexus-studio-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast("Studio data exported", "success");
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {/* quick actions */}
      <section className={card}>
        <h3 className={h3}>Quick actions</h3>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => useStudio.setState({ uploadOpen: true })} className="rounded-full bg-accent px-4 py-2 text-sm font-bold text-white">
            ⬆️ Upload video
          </button>
          <button onClick={() => openRelease(null)} className="rounded-full bg-hover px-4 py-2 text-sm font-bold hover:bg-active">
            💿 New release
          </button>
          <button onClick={() => studioGo("vault")} className="rounded-full bg-hover px-4 py-2 text-sm font-bold hover:bg-active">
            🗄️ Open Drive
          </button>
          <a href="/acetate" target="_blank" rel="noreferrer" className="rounded-full bg-hover px-4 py-2 text-sm font-bold hover:bg-active">
            🎛️ Open Acetate
          </a>
          <button onClick={exportData} className="rounded-full bg-hover px-4 py-2 text-sm font-bold hover:bg-active">
            ⬇️ Export studio data
          </button>
        </div>
        <p className="text-xs text-faint">Export downloads a JSON of your pins, session note, EQ settings and the activity/storage summary shown here.</p>
      </section>

      {/* EQ + headphone quick switch */}
      <section className={card}>
        <h3 className={h3}>Sound — EQ &amp; headphones</h3>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={eqOn} onChange={() => toggleEq()} className="size-4" />
            EQ on
          </label>
          <select
            value={eqPreset}
            onChange={(e) => applyEqPreset(e.target.value)}
            aria-label="EQ preset"
            className="rounded-xl bg-menu px-3 py-2 text-sm outline-none"
          >
            {EQ_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
            {eqPreset === "custom" && <option value="custom">Custom</option>}
          </select>
          <select
            value={headphoneProfile}
            onChange={(e) => setHeadphoneProfile(e.target.value as HeadphoneProfileId)}
            aria-label="Headphone profile"
            className="rounded-xl bg-menu px-3 py-2 text-sm outline-none"
          >
            {headphoneProfile === "auto" && <option value="auto">Auto (detected)</option>}
            {HEADPHONE_PROFILES.map((p) => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
          </select>
        </div>
        <p className="text-xs text-faint">Same settings as the Acetate player — changes apply to playback everywhere in Nexus.</p>
      </section>

      {/* recent activity */}
      <section className={card}>
        <h3 className={h3}>Recent activity</h3>
        {activity === null ? (
          <p className="text-sm text-sub">Loading…</p>
        ) : activity.length === 0 ? (
          <p className="text-sm text-sub">Nothing yet — upload a video, start a release or drop a file in Drive and it shows up here.</p>
        ) : (
          <ul className="space-y-1.5 text-sm">
            {activity.map((a, i) => (
              <li key={i} className="flex items-center gap-2">
                <span aria-hidden>{a.icon}</span>
                <span className="min-w-0 flex-1 truncate">{a.text}</span>
                <span className="shrink-0 text-xs text-faint">{a.at ? new Date(a.at).toLocaleDateString() : ""}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* storage by kind */}
      <section className={card}>
        <h3 className={h3}>Drive storage by kind</h3>
        {files === null ? (
          <p className="text-sm text-sub">Loading…</p>
        ) : storage.length === 0 ? (
          <p className="text-sm text-sub">No Drive files yet.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {storage.map((r) => (
              <li key={r.id}>
                <div className="flex items-baseline gap-2">
                  <span className="font-semibold">{r.label}</span>
                  <span className="text-xs text-sub">{r.count} file{r.count === 1 ? "" : "s"} · {fmtBytes(r.bytes)}</span>
                  <span className="ml-auto text-xs text-faint">{r.pct}%</span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-hover">
                  <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(2, r.pct)}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Acetate projects + pinning */}
      <section className={card}>
        <h3 className={h3}>Acetate projects</h3>
        {projects === null ? (
          <p className="text-sm text-sub">Loading…</p>
        ) : orderedProjects.length === 0 ? (
          <p className="text-sm text-sub">No Acetate projects yet — open Acetate to start one.</p>
        ) : (
          <ul className="space-y-1.5 text-sm">
            {orderedProjects.slice(0, 6).map((p) => (
              <li key={p.id} className="flex items-center gap-2">
                <a href="/acetate" target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate font-semibold hover:underline">
                  {p.title || "Untitled project"}
                </a>
                <span className="shrink-0 text-xs text-faint">{new Date(p.updated_at).toLocaleDateString()}</span>
                <button
                  onClick={() => savePins(togglePin(pins, p.id))}
                  aria-pressed={pins.includes(p.id)}
                  className="shrink-0 rounded-full bg-hover px-2.5 py-1 text-xs font-bold hover:bg-active"
                >
                  {pins.includes(p.id) ? "📌 Pinned" : "Pin"}
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-faint">Pins are kept on this device and float projects to the top here.</p>
      </section>

      {/* session notes */}
      <section className={card}>
        <h3 className={h3}>Session notes</h3>
        <textarea
          value={note.text}
          onChange={(e) => saveNote(e.target.value)}
          rows={4}
          placeholder="Mix notes, to-dos for the next session, release checklist…"
          className="w-full resize-y rounded-2xl border border-line bg-transparent p-3 text-sm outline-none focus:border-accent"
        />
        <p className="text-xs text-faint">
          Saved on this device{note.at ? ` · last edited ${new Date(note.at).toLocaleString()}` : ""}. Included in the studio-data export.
        </p>
      </section>
    </div>
  );
}
