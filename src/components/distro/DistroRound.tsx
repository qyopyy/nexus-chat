"use client";

import { useEffect, useMemo, useState } from "react";
import { GENRES, addTrack, createRelease, saveRelease, saveTrack, uploadDistFile } from "@/lib/dist";
import { inviteCollaborator, listMyInvites, listReleaseInvites, respondInvite, revokeInvite, type CollabInvite, type CollabRole } from "@/lib/distroCollab";
import {
  WIZARD_STEPS,
  artworkCheck,
  bulkPlan,
  catalogCsv,
  catalogFacts,
  catalogJson,
  catalogNotices,
  daysUntil,
  emptyDraft,
  lintRelease,
  monthGrid,
  presaveTie,
  shareText,
  statusTrail,
  stepBlocked,
  stepIssues,
  trackFacts,
  wizardIssues,
  type BulkPatch,
  type ReleaseRow,
  type WizardDraft,
  type WizardStep,
} from "@/lib/distroStudio";
import { createSmartLink, smartUrl } from "@/lib/distExtras";
import { checkPanelRelease } from "@/lib/panelCheck";
import { supabase } from "@/lib/supabase";
import { saveBlob } from "@/lib/zipStore";
import { toast } from "@/store/app";
import type { DistRelease, DistTrack } from "@/lib/types";
import RightsDesk from "./RightsDesk";

export function toRow(release: DistRelease): ReleaseRow {
  return {
    id: release.id,
    title: release.title,
    artist: release.primary_artist_name,
    status: release.status,
    releaseDate: release.release_date,
    artwork: !!release.artwork_path,
    upc: release.upc,
    genre: release.primary_genre,
    type: release.release_type,
    updatedAt: release.updated_at,
    explicit: release.explicit,
  };
}

function IssueList({ issues }: { issues: { level: string; message: string; track?: number }[] }) {
  if (!issues.length) return <p className="text-[14px] text-[var(--dx-muted)]">Nothing to fix on this step.</p>;
  return (
    <ul className="space-y-2">
      {issues.map((item, index) => (
        <li key={`${item.message}-${index}`} className="text-[14px] text-[var(--dx-sub)]">
          <span className={item.level === "required" ? "text-[#f0b232]" : "text-[var(--dx-muted)]"}>{item.level === "required" ? "Required" : "Suggested"}</span>
          {" · "}
          {item.message}
        </li>
      ))}
    </ul>
  );
}

export function CatalogWidgets({ releases, onOpen }: { releases: DistRelease[]; onOpen: (id: string) => void }) {
  const now = Date.now();
  const facts = useMemo(() => catalogFacts(releases.map(toRow), now), [releases, now]);
  const notices = useMemo(() => catalogNotices(releases.map((release) => ({
    id: release.id,
    title: release.title,
    status: release.status,
    releaseDate: release.release_date,
    artwork: !!release.artwork_path,
    updatedAt: release.updated_at,
  })), now), [releases, now]);
  const next = facts.upcoming[0];
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <section className="dx-panel p-4">
        <div className="dx-label">Next release</div>
        {next ? (
          <button type="button" className="mt-2 text-left" onClick={() => onOpen(next.id)}>
            <div className="text-[28px] font-medium text-white">{next.days === 0 ? "Today" : `${next.days}d`}</div>
            <div className="truncate text-[14px] text-[var(--dx-sub)]">{next.title}</div>
            <div className="text-[12px] text-[var(--dx-muted)]">{next.date}</div>
          </button>
        ) : (
          <p className="mt-2 text-[14px] text-[var(--dx-muted)]">No upcoming release date in this catalog.</p>
        )}
      </section>
      <section className="dx-panel p-4">
        <div className="dx-label">Cover and UPC</div>
        <p className="mt-2 text-[14px] text-[var(--dx-sub)]">{facts.withArtwork} of {facts.releases} {facts.releases === 1 ? "release has" : "releases have"} a cover ({shareText(facts.artworkShare)}).</p>
        <p className="mt-1 text-[14px] text-[var(--dx-sub)]">{facts.submittedWithUpc} of {facts.submitted} submitted {facts.submitted === 1 ? "release has" : "releases have"} a UPC ({shareText(facts.upcShareOfSubmitted)}).</p>
      </section>
      <section className="dx-panel p-4">
        <div className="dx-label">From your catalog</div>
        {notices.length === 0 ? <p className="mt-2 text-[14px] text-[var(--dx-muted)]">No date, cover, or stale-draft notices.</p> : (
          <ul className="mt-2 space-y-1">
            {notices.slice(0, 3).map((notice) => (
              <li key={notice.id}>
                <button type="button" className="text-left text-[14px] text-white underline underline-offset-2" onClick={() => onOpen(notice.releaseId)}>{notice.text}</button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function DistroBuilder({ onCreated }: { onCreated: (id: string) => void }) {
  const [step, setStep] = useState<WizardStep>("metadata");
  const [draft, setDraft] = useState<WizardDraft>(() => emptyDraft());
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<string | null>(null);
  const issues = useMemo(() => wizardIssues(draft, { genres: GENRES }), [draft]);
  const here = stepIssues(issues, step);
  const index = WIZARD_STEPS.findIndex((item) => item.id === step);

  const setTrack = (index: number, patch: Partial<WizardDraft["tracks"][number]>) => {
    setDraft((current) => ({ ...current, tracks: current.tracks.map((track, i) => (i === index ? { ...track, ...patch } : track)) }));
  };

  const readArt = (next: File) => {
    setFile(next);
    const url = URL.createObjectURL(next);
    const image = new Image();
    image.onload = () => {
      setDraft((current) => ({ ...current, artwork: { width: image.naturalWidth, height: image.naturalHeight, bytes: next.size, mime: next.type || "application/octet-stream" } }));
      URL.revokeObjectURL(url);
    };
    image.onerror = () => {
      setDraft((current) => ({ ...current, artwork: null }));
      URL.revokeObjectURL(url);
      toast("Could not read that image.", "error");
    };
    image.src = url;
  };

  const create = async () => {
    if (stepBlocked(issues, "review")) {
      toast("Fix the required items before creating the draft.", "error");
      return;
    }
    setBusy(true);
    const created = await createRelease({
      title: draft.title.trim(),
      primary_artist_name: draft.artist.trim(),
      release_type: draft.type,
      primary_genre: draft.genre,
      language: draft.language,
      release_date: draft.releaseDate,
      label_name: draft.label.trim(),
      explicit: draft.explicit,
      copyright_year: draft.copyrightYear,
      copyright_holder: draft.copyrightHolder?.trim() || null,
      upc: draft.upc?.trim() || null,
    });
    if (!created) {
      setBusy(false);
      return;
    }
    for (let i = 0; i < draft.tracks.length; i++) {
      const track = draft.tracks[i];
      const row = await addTrack(created.id, i + 1, track.title.trim() || `Track ${i + 1}`);
      if (!row) continue;
      await saveTrack(row.id, {
        explicit: track.explicit,
        isrc: track.isrc?.trim() || null,
        songwriter: track.songwriter?.trim() || null,
        featured_artist_names: track.featured?.trim() || null,
        splits: track.splits.map((split) => ({ name: draft.artist.trim() || "Artist", role: "songwriter", share: split.share })),
      });
    }
    if (file) {
      const path = await uploadDistFile(created.id, file, "artwork");
      if (path) await saveRelease(created.id, { artwork_path: path });
    }
    setMade(created.id);
    setBusy(false);
    toast("Draft created. You can invite someone, or open the full editor.", "success");
  };

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-[28px] font-medium text-white">Release builder</h1>
        <p className="mt-1 max-w-2xl text-[14px] text-[var(--dx-sub)]">Metadata, tracks, a cover check, ISRC and UPC, then credits. This creates a draft. It does not send the release to stores.</p>
      </header>
      <ol className="flex flex-wrap gap-2">
        {WIZARD_STEPS.map((item, itemIndex) => (
          <li key={item.id}>
            <button type="button" onClick={() => setStep(item.id)} className={`dx-btn ${item.id === step ? "dx-btn-primary" : ""}`}>{itemIndex + 1}. {item.label}</button>
          </li>
        ))}
      </ol>
      <section className="dx-panel space-y-3 p-4">
        {step === "metadata" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-[13px] text-[var(--dx-muted)]">Title<input className="dx-input mt-1" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></label>
            <label className="block text-[13px] text-[var(--dx-muted)]">Primary artist<input className="dx-input mt-1" value={draft.artist} onChange={(e) => setDraft({ ...draft, artist: e.target.value })} /></label>
            <label className="block text-[13px] text-[var(--dx-muted)]">Type
              <select className="dx-input mt-1" value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value as WizardDraft["type"] })}>
                <option>Single</option><option>EP</option><option>Album</option>
              </select>
            </label>
            <label className="block text-[13px] text-[var(--dx-muted)]">Genre
              <select className="dx-input mt-1" value={draft.genre} onChange={(e) => setDraft({ ...draft, genre: e.target.value })}>
                <option value="">Choose</option>
                {GENRES.map((genre) => <option key={genre}>{genre}</option>)}
              </select>
            </label>
            <label className="block text-[13px] text-[var(--dx-muted)]">Language<input className="dx-input mt-1" value={draft.language ?? ""} onChange={(e) => setDraft({ ...draft, language: e.target.value })} /></label>
            <label className="block text-[13px] text-[var(--dx-muted)]">Release date<input className="dx-input mt-1" type="date" value={draft.releaseDate} onChange={(e) => setDraft({ ...draft, releaseDate: e.target.value })} /></label>
            <label className="block text-[13px] text-[var(--dx-muted)]">Label<input className="dx-input mt-1" value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} /></label>
            <label className="block text-[13px] text-[var(--dx-muted)]">Copyright holder<input className="dx-input mt-1" value={draft.copyrightHolder ?? ""} onChange={(e) => setDraft({ ...draft, copyrightHolder: e.target.value })} /></label>
            <label className="flex items-center gap-2 text-[14px] text-[var(--dx-sub)]"><input type="checkbox" checked={draft.explicit} onChange={(e) => setDraft({ ...draft, explicit: e.target.checked })} /> Explicit release</label>
          </div>
        )}
        {step === "tracks" && (
          <div className="space-y-3">
            {draft.tracks.map((track, trackIndex) => (
              <div key={trackIndex} className="grid gap-2 border border-[var(--dx-line)] p-3 sm:grid-cols-[1fr_1fr_auto]">
                <input className="dx-input" placeholder={`Track ${trackIndex + 1} title`} value={track.title} onChange={(e) => setTrack(trackIndex, { title: e.target.value })} />
                <input className="dx-input" placeholder="Featured artists" value={track.featured ?? ""} onChange={(e) => setTrack(trackIndex, { featured: e.target.value })} />
                <button type="button" className="dx-btn" onClick={() => setDraft({ ...draft, tracks: draft.tracks.filter((_, i) => i !== trackIndex) })}>Remove</button>
              </div>
            ))}
            <button type="button" className="dx-btn" onClick={() => setDraft({ ...draft, tracks: [...draft.tracks, { title: "", explicit: draft.explicit, isrc: "", songwriter: "", featured: "", splits: [{ share: 100 }] }] })}>Add track</button>
          </div>
        )}
        {step === "artwork" && (
          <div className="space-y-3">
            <input type="file" accept="image/jpeg,image/png" onChange={(e) => { const next = e.target.files?.[0]; if (next) readArt(next); }} />
            {draft.artwork && <p className="text-[14px] text-[var(--dx-sub)]">{draft.artwork.width}×{draft.artwork.height} · {Math.round(draft.artwork.bytes / 1024)} KB · {draft.artwork.mime}</p>}
            <IssueList issues={artworkCheck(draft.artwork)} />
          </div>
        )}
        {step === "codes" && (
          <div className="space-y-3">
            <label className="block text-[13px] text-[var(--dx-muted)]">UPC<input className="dx-input mt-1" value={draft.upc ?? ""} onChange={(e) => setDraft({ ...draft, upc: e.target.value })} placeholder="12 or 13 digits" /></label>
            {draft.tracks.map((track, trackIndex) => (
              <label key={trackIndex} className="block text-[13px] text-[var(--dx-muted)]">{track.title || `Track ${trackIndex + 1}`} ISRC
                <input className="dx-input mt-1" value={track.isrc ?? ""} onChange={(e) => setTrack(trackIndex, { isrc: e.target.value })} />
              </label>
            ))}
          </div>
        )}
        {step === "credits" && (
          <div className="space-y-3">
            {draft.tracks.map((track, trackIndex) => (
              <div key={trackIndex} className="grid gap-2 sm:grid-cols-[1fr_120px]">
                <label className="block text-[13px] text-[var(--dx-muted)]">{track.title || `Track ${trackIndex + 1}`} songwriter
                  <input className="dx-input mt-1" value={track.songwriter ?? ""} onChange={(e) => setTrack(trackIndex, { songwriter: e.target.value })} />
                </label>
                <label className="block text-[13px] text-[var(--dx-muted)]">Share %
                  <input className="dx-input mt-1" type="number" value={track.splits[0]?.share ?? 0} onChange={(e) => setTrack(trackIndex, { splits: [{ share: Number(e.target.value) }] })} />
                </label>
              </div>
            ))}
          </div>
        )}
        {step === "review" && (
          <div className="space-y-4">
            <IssueList issues={here} />
            <button type="button" className="dx-btn dx-btn-primary" disabled={busy || !!made} onClick={() => void create()}>{busy ? "Creating…" : made ? "Draft created" : "Create draft"}</button>
            {made && <InviteBox releaseId={made} />}
            {made && <button type="button" className="dx-btn" onClick={() => onCreated(made)}>Open in the editor</button>}
          </div>
        )}
        {step !== "artwork" && step !== "review" && <IssueList issues={here} />}
      </section>
      <div className="flex gap-2">
        <button type="button" className="dx-btn" disabled={index === 0} onClick={() => setStep(WIZARD_STEPS[index - 1].id)}>Back</button>
        <button type="button" className="dx-btn dx-btn-primary" disabled={index === WIZARD_STEPS.length - 1 || stepBlocked(issues, step)} onClick={() => setStep(WIZARD_STEPS[index + 1].id)}>Continue</button>
      </div>
    </div>
  );
}

function InviteBox({ releaseId }: { releaseId: string }) {
  const [name, setName] = useState("");
  const [role, setRole] = useState<CollabRole>("editor");
  const [rows, setRows] = useState<CollabInvite[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const load = () => void listReleaseInvites(releaseId).then((result) => {
    setRows(result.rows);
    setNote(result.error);
  });
  useEffect(load, [releaseId]);
  return (
    <div className="border border-[var(--dx-line)] p-3">
      <div className="dx-label">Collaborators</div>
      <p className="mt-1 text-[13px] text-[var(--dx-muted)]">Invite a Nexus username. An editor can change this draft after they accept. A viewer can read it. They never see other releases.</p>
      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
        <input className="dx-input" placeholder="@username" value={name} onChange={(e) => setName(e.target.value)} />
        <select className="dx-input" value={role} onChange={(e) => setRole(e.target.value as CollabRole)}><option value="editor">Editor</option><option value="viewer">Viewer</option></select>
        <button type="button" className="dx-btn" onClick={() => void inviteCollaborator(releaseId, name, role).then((result) => {
          if (!result.ok) setNote(result.error);
          else { setName(""); setNote(`Invited @${result.username}.`); load(); }
        })}>Invite</button>
      </div>
      {note && <p className="mt-2 text-[13px] text-[var(--dx-sub)]">{note}</p>}
      <ul className="mt-2 space-y-1 text-[13px] text-[var(--dx-sub)]">
        {rows.map((row) => (
          <li key={row.id} className="flex items-center justify-between gap-2">
            <span>{row.role} · {row.status}</span>
            {row.status !== "revoked" && <button type="button" className="dx-btn dx-btn-sm" onClick={() => void revokeInvite(row.id).then(load)}>Revoke</button>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function IncomingInvites() {
  const [rows, setRows] = useState<CollabInvite[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const load = () => void listMyInvites().then((result) => {
    setRows(result.rows.filter((row) => row.status === "pending" || row.status === "accepted"));
    setNote(result.missing ? result.error : null);
  });
  useEffect(load, []);
  if (note) return <p className="text-[13px] text-[var(--dx-muted)]">{note}</p>;
  if (!rows?.length) return null;
  return (
    <section className="dx-panel p-4">
      <div className="dx-label">Invites for you</div>
      <ul className="mt-2 space-y-2">
        {rows.map((row) => (
          <li key={row.id} className="flex flex-wrap items-center gap-2 text-[14px]">
            <span className="text-[var(--dx-sub)]">{row.role} on a release · {row.status}</span>
            {row.status === "pending" && (
              <>
                <button type="button" className="dx-btn dx-btn-sm" onClick={() => void respondInvite(row.id, "accepted").then(load)}>Accept</button>
                <button type="button" className="dx-btn dx-btn-sm" onClick={() => void respondInvite(row.id, "declined").then(load)}>Decline</button>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function DistroCalendar({ releases, onOpen }: { releases: DistRelease[]; onOpen: (id: string) => void }) {
  const [cursor, setCursor] = useState(() => {
    const today = new Date();
    return { year: today.getUTCFullYear(), month: today.getUTCMonth() };
  });
  const rows = releases.map(toRow);
  const grid = monthGrid(cursor.year, cursor.month, rows);
  const upcoming = catalogFacts(rows).upcoming.slice(0, 8);
  const label = new Date(Date.UTC(cursor.year, cursor.month, 1)).toLocaleString("en", { month: "long", year: "numeric", timeZone: "UTC" });
  return (
    <div className="space-y-5">
      <header className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-medium text-white">Release calendar</h1>
          <p className="mt-1 text-[14px] text-[var(--dx-sub)]">Dates already stored on your releases. Countdowns use those dates.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" className="dx-btn" onClick={() => setCursor((c) => c.month === 0 ? { year: c.year - 1, month: 11 } : { ...c, month: c.month - 1 })}>Prev</button>
          <button type="button" className="dx-btn" onClick={() => setCursor((c) => c.month === 11 ? { year: c.year + 1, month: 0 } : { ...c, month: c.month + 1 })}>Next</button>
        </div>
      </header>
      <div className="grid gap-5 lg:grid-cols-[1fr_280px]">
        <section className="dx-panel p-4">
          <h2 className="mb-3 text-[16px] font-medium">{label}</h2>
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-[var(--dx-muted)]">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => <div key={day}>{day}</div>)}
          </div>
          <div className="mt-1 grid grid-cols-7 gap-1">
            {Array.from({ length: grid.lead }, (_, i) => <div key={`pad-${i}`} />)}
            {grid.days.map((day) => (
              <div key={day.day} className="min-h-16 border border-[var(--dx-line)] p-1 text-left">
                <div className="text-[12px] text-[var(--dx-muted)]">{day.day}</div>
                {day.releases.slice(0, 2).map((release) => (
                  <button key={release.id} type="button" className="mt-1 block w-full truncate text-left text-[11px] text-white" onClick={() => onOpen(release.id)}>{release.title}</button>
                ))}
              </div>
            ))}
          </div>
        </section>
        <aside className="dx-panel p-4">
          <div className="dx-label">Countdowns</div>
          {upcoming.length === 0 ? <p className="mt-2 text-[14px] text-[var(--dx-muted)]">Nothing scheduled ahead.</p> : (
            <ul className="mt-2 space-y-2">
              {upcoming.map((item) => (
                <li key={item.id}>
                  <button type="button" className="text-left" onClick={() => onOpen(item.id)}>
                    <span className="block text-[18px] text-white">{item.days === 0 ? "Today" : `${item.days} days`}</span>
                    <span className="block truncate text-[13px] text-[var(--dx-sub)]">{item.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}

export function DistroChecks({ releases, onOpen }: { releases: DistRelease[]; onOpen: (id: string) => void }) {
  const [tracks, setTracks] = useState<DistTrack[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [patch, setPatch] = useState<BulkPatch>({});
  const [note, setNote] = useState<string | null>(null);
  const [links, setLinks] = useState<{ release_id: string; slug: string; enabled: boolean }[]>([]);
  const [panelBusy, setPanelBusy] = useState(false);
  const [linkBusy, setLinkBusy] = useState(false);
  useEffect(() => {
    const ids = releases.map((release) => release.id).slice(0, 300);
    if (!ids.length) {
      setTracks([]);
      return;
    }
    void supabase.from("dist_tracks").select("*").in("release_id", ids).then(({ data }) => setTracks((data ?? []) as DistTrack[]));
    void supabase.from("smart_links").select("release_id, slug, enabled").in("release_id", ids).then(({ data }) => setLinks((data ?? []) as { release_id: string; slug: string; enabled: boolean }[]));
  }, [releases]);
  const rows = releases.map(toRow);
  const facts = catalogFacts(rows);
  const audio = trackFacts((tracks ?? []).map((track) => ({ releaseId: track.release_id, isrc: track.isrc, explicit: track.explicit, duration: track.duration })));
  const selected = releases.find((release) => release.id === picked[0]) ?? releases[0] ?? null;
  const selectedTracks = (tracks ?? []).filter((track) => track.release_id === selected?.id);
  const lint = selected ? lintRelease({
    title: selected.title,
    artist: selected.primary_artist_name,
    type: selected.release_type,
    genre: selected.primary_genre,
    language: selected.language,
    releaseDate: selected.release_date,
    label: selected.label_name,
    explicit: selected.explicit,
    copyrightYear: selected.copyright_year,
    copyrightHolder: selected.copyright_holder,
    upc: selected.upc,
    status: selected.status,
    artwork: !!selected.artwork_path,
    tracks: tracks == null ? null : selectedTracks.map((track) => ({
      title: track.title,
      explicit: track.explicit,
      isrc: track.isrc,
      songwriter: track.songwriter,
      featured: track.featured_artist_names,
      splits: (track.splits ?? []).map((split) => ({ share: split.share })),
    })),
  }, { genres: GENRES }) : [];
  const trail = selected ? statusTrail({ status: selected.status, createdAt: selected.created_at, submittedAt: selected.submitted_at, sentAt: selected.sent_at, releaseDate: selected.release_date }) : [];
  const link = selected ? links.find((item) => item.release_id === selected.id) ?? null : null;
  const tie = selected ? presaveTie({ releaseDate: selected.release_date, status: selected.status }, link, null) : null;

  const download = (name: string, body: string, type: string) => {
    saveBlob(new Blob([body], { type }), name);
  };

  const applyBulk = async () => {
    const plan = bulkPlan(rows, picked, patch);
    if (!plan.ok) {
      setNote(plan.reason);
      return;
    }
    const dbPatch: Partial<DistRelease> = {};
    if (plan.patch.genre) dbPatch.primary_genre = plan.patch.genre;
    if (plan.patch.label) dbPatch.label_name = plan.patch.label;
    if (plan.patch.language) dbPatch.language = plan.patch.language;
    if (plan.patch.explicit !== undefined) dbPatch.explicit = plan.patch.explicit;
    if (plan.patch.copyrightHolder) dbPatch.copyright_holder = plan.patch.copyrightHolder;
    if (plan.patch.copyrightYear) dbPatch.copyright_year = plan.patch.copyrightYear;
    let done = 0;
    for (const id of plan.apply) {
      const saved = await saveRelease(id, dbPatch);
      if (saved) done += 1;
    }
    setNote(`Updated ${done} of ${plan.apply.length}. Skipped ${plan.skipped.length} that are not drafts or releases sent back for changes.`);
  };

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-[28px] font-medium text-white">Catalog desk</h1>
        <p className="mt-1 max-w-2xl text-[14px] text-[var(--dx-sub)]">Counts, lint, bulk edits, and export use the releases and tracks already in Distro. Store stream numbers stay on Earnings, where the distributor reports them.</p>
      </header>
      <IncomingInvites />
      <RightsDesk releases={releases} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ["Releases", String(facts.releases)],
          ["With a cover", shareText(facts.artworkShare)],
          ["Submitted with a UPC", shareText(facts.upcShareOfSubmitted)],
          ["Tracks with an ISRC", tracks == null ? "…" : shareText(audio.isrcShare)],
        ].map(([label, value]) => (
          <section key={label} className="dx-panel p-3">
            <div className="text-[22px] text-white">{value}</div>
            <div className="text-[12px] text-[var(--dx-muted)]">{label}</div>
          </section>
        ))}
      </div>
      {tracks != null && audio.tracks > 0 && (
        <p className="text-[13px] text-[var(--dx-muted)]">{audio.explicitTracks} explicit {audio.explicitTracks === 1 ? "track" : "tracks"}. Known audio length {Math.round(audio.knownSeconds / 60)} min across tracks that have a duration. {audio.unknownDuration} {audio.unknownDuration === 1 ? "track has" : "tracks have"} no duration stored.</p>
      )}
      <section className="dx-panel p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[16px] font-medium">Status</h2>
          <div className="flex gap-2">
            <button type="button" className="dx-btn" onClick={() => download(`catalog-${new Date().toISOString().slice(0, 10)}.csv`, catalogCsv(rows, (tracks ?? []).map((track) => ({ releaseId: track.release_id, position: track.position, title: track.title, isrc: track.isrc, explicit: track.explicit }))), "text/csv")}>CSV</button>
            <button type="button" className="dx-btn" onClick={() => download(`catalog-${new Date().toISOString().slice(0, 10)}.json`, catalogJson(rows, (tracks ?? []).map((track) => ({ releaseId: track.release_id, position: track.position, title: track.title, isrc: track.isrc, explicit: track.explicit, duration: track.duration })), new Date().toISOString()), "application/json")}>JSON</button>
          </div>
        </div>
        <ul className="divide-y divide-[var(--dx-line)]">
          {facts.byStatus.map((item) => (
            <li key={item.status} className="flex justify-between py-2 text-[14px]"><span>{item.status.replace(/_/g, " ")}</span><span>{item.count}</span></li>
          ))}
          {facts.releases === 0 && <li className="py-3 text-[14px] text-[var(--dx-muted)]">No releases yet.</li>}
        </ul>
      </section>
      {selected && (
        <section className="dx-panel p-4">
          <h2 className="text-[16px] font-medium">{selected.title}</h2>
          <ul className="mt-2 space-y-1 text-[14px] text-[var(--dx-sub)]">
            {trail.map((event, index) => <li key={`${event.label}-${index}`}>{event.label}{event.at ? ` · ${event.at.slice(0, 10)}` : ""}</li>)}
          </ul>
          <div className="mt-3">
            <IssueList issues={lint} />
          </div>
          {tie && (
            <p className="mt-3 text-[14px] text-[var(--dx-sub)]">
              {tie.state === "no-link" && "No smart link is stored for this release yet, so there is no pre-save campaign to count."}
              {tie.state === "paused" && `Smart link /${tie.slug} is turned off.`}
              {tie.state === "scheduled" && `Pre-save link /${tie.slug} is on. ${tie.days == null ? "" : `${tie.days} days until the release date.`}`}
              {tie.state === "out" && `Smart link /${tie.slug} is still on. Link views are on Analytics, not estimated here.`}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="dx-btn" onClick={() => onOpen(selected.id)}>Open release</button>
            <button
              type="button"
              className="dx-btn"
              disabled={linkBusy}
              onClick={() => {
                if (tie && tie.slug) {
                  const url = smartUrl(tie.slug);
                  void navigator.clipboard?.writeText(url).then(() => toast("Pre-save link copied", "success"), () => toast(url, "info"));
                  return;
                }
                setLinkBusy(true);
                void createSmartLink(selected).then((link) => {
                  if (!link) return;
                  const url = smartUrl(link.slug);
                  setLinks((rows) => [...rows.filter((row) => row.release_id !== selected.id), { release_id: selected.id, slug: link.slug, enabled: link.enabled }]);
                  void navigator.clipboard?.writeText(url).then(() => toast("Pre-save link copied", "success"), () => toast(url, "info"));
                }).finally(() => setLinkBusy(false));
              }}
            >
              {tie?.state === "no-link" ? "Create pre-save link" : "Pre-save link"}
            </button>
            <button
              type="button"
              className="dx-btn"
              disabled={panelBusy}
              onClick={() => {
                setPanelBusy(true);
                const presave = tie && tie.slug && tie.state !== "paused" ? smartUrl(tie.slug) : null;
                void checkPanelRelease({ id: selected.id, title: selected.title, presave }).then((result) => {
                  toast(result.changed ? "Nexus Bot sent the update" : result.message, result.changed ? "success" : "info");
                }).catch((err: unknown) => {
                  toast(err instanceof Error ? err.message : "Could not check the panel", "error");
                }).finally(() => setPanelBusy(false));
              }}
            >
              {panelBusy ? "Checking panel…" : "Check panel"}
            </button>
          </div>
        </section>
      )}
      <section className="dx-panel p-4">
        <h2 className="text-[16px] font-medium">Bulk edit</h2>
        <p className="mt-1 text-[13px] text-[var(--dx-muted)]">Genre, label, language, explicit flag, and copyright fields on drafts and releases that were sent back. Live releases are skipped.</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <select className="dx-input" value={patch.genre ?? ""} onChange={(e) => setPatch({ ...patch, genre: e.target.value || undefined })}>
            <option value="">Genre unchanged</option>
            {GENRES.map((genre) => <option key={genre}>{genre}</option>)}
          </select>
          <input className="dx-input" placeholder="Label, leave blank to skip" value={patch.label ?? ""} onChange={(e) => setPatch({ ...patch, label: e.target.value || undefined })} />
          <input className="dx-input" placeholder="Language, leave blank to skip" value={patch.language ?? ""} onChange={(e) => setPatch({ ...patch, language: e.target.value || undefined })} />
          <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" checked={!!patch.explicit} onChange={(e) => setPatch({ ...patch, explicit: e.target.checked ? true : undefined })} /> Mark explicit</label>
        </div>
        <ul className="mt-3 max-h-64 space-y-1 overflow-y-auto">
          {releases.map((release) => (
            <li key={release.id}>
              <label className="flex items-center gap-2 text-[14px]">
                <input type="checkbox" checked={picked.includes(release.id)} onChange={(e) => setPicked((current) => e.target.checked ? [...current, release.id] : current.filter((id) => id !== release.id))} />
                <span className="truncate">{release.title}</span>
                <span className="text-[12px] text-[var(--dx-muted)]">{release.status}</span>
              </label>
            </li>
          ))}
        </ul>
        <button type="button" className="dx-btn dx-btn-primary mt-3" onClick={() => void applyBulk()}>Apply to selected</button>
        {note && <p className="mt-2 text-[13px] text-[var(--dx-sub)]">{note}</p>}
      </section>
      <p className="text-[12px] text-[var(--dx-dim)]">{selected ? `${daysUntil(selected.release_date, Date.now()) ?? "—"} days from today on the selected release date.` : ""}</p>
    </div>
  );
}
