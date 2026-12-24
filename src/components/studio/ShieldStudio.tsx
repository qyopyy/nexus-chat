"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bell, Cloud, CloudUpload, Dna, Download, FileText, Gem, Lock, LockOpen, MessageCircle, Music2, Package, Paperclip, Radio, RefreshCw, ScanSearch, ShieldCheck, SlidersHorizontal, Trash2, Truck, Upload, UserPlus, X } from "lucide-react";
import { useApp, toast, openModal } from "@/store/app";
import { friendIds } from "@/lib/data";
import { myRank } from "@/lib/admin";
import {
  DOC_ACCEPT,
  DOC_KINDS,
  docUrl,
  isLive,
  listDocs,
  listEvents,
  listSeals,
  listWorks,
  addShieldPro,
  registerWork,
  removeDoc,
  removeWork,
  shieldCheck,
  SWITCHES,
  toggleWhere,
  whereOn,
  ALL_WHERE,
  TIKTOK_WHERE,
  syncAcr,
  syncAllAcr,
  updateWork,
  uploadDoc,
  vaultUrl,
  type DocKind,
  type RegisterStep,
  type ShieldDoc,
  type ShieldEvent,
  type ShieldWork,
} from "@/lib/shield";
import { checkStatus, clipFromFile, copyrightCheck } from "@/lib/audio";
import { cn } from "@/lib/utils";
import { ProPanel, ShieldCommand } from "./ShieldPro";
import Button from "@/components/ui/Button";
import { cleanWhitelist, creditsFromArtist, releaseDetails, shieldProAllowed } from "@/lib/shieldPro";
import { buildCertificate, buildOwnershipPack } from "@/lib/certificate";
import Avatar from "@/components/ui/Avatar";
import NameTag from "@/components/ui/NameTag";
import { Card, H } from "./Studio";
import { NEED, gate, needPlan, useMyTier } from "@/lib/premium";
import { SHIELD_FILE_MAX, SHIELD_FILE_MAX_LABEL } from "@/lib/shieldLimit";

type Draft = { id: string; file: File; title: string; artist: string; isrc: string; upc: string; docs: { file: File; kind: DocKind }[]; lockUntil: string; keep: boolean; tiktok: boolean; allow: string[]; step?: RegisterStep; error?: string; done?: boolean };

const WHERE: Record<string, string> = { chat: "in a chat", video: "as a video", release: "as a release", space: "in a space", send: "to stores", tool: "in a test", sound: "as a sound", short: "in a short" };

export default function ShieldStudio() {
  const me = useApp((s) => s.userId)!;
  const myName = useApp((s) => s.profiles[s.userId ?? ""]?.display_name ?? "");
  const staff = myRank() >= 3;
  const tier = useMyTier();
  const role = useApp((s) => (s.userId ? s.profiles[s.userId]?.site_role : null));
  const pro = shieldProAllowed({ tier, role });
  const [all, setAll] = useState(false);
  const [works, setWorks] = useState<ShieldWork[] | null>(null);
  const [events, setEvents] = useState<ShieldEvent[]>([]);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [busy, setBusy] = useState(false);
  const [acrBusy, setAcrBusy] = useState(false);
  const [test, setTest] = useState<string | null>(null);
  const [acr, setAcr] = useState<{ configured: boolean; shieldBucket?: boolean; acrcloud?: boolean; audibleMagic?: boolean } | null>(null);
  useEffect(() => void checkStatus().then(setAcr), []);
  const pick = useRef<HTMLInputElement>(null);
  const testPick = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const w = await listWorks(all && staff);
    setWorks(w);
    setEvents(await listEvents(w.map((x) => x.id)));
  }, [all, staff]);
  useEffect(() => void load(), [load]);

  const add = (files: FileList | File[]) => {
    const picked = [...files].filter((f) => f.type.startsWith("audio/") || /\.(wav|flac|mp3|m4a|aac|ogg|aiff?)$/i.test(f.name));
    if (!picked.length) return toast("Pick audio files (WAV, FLAC, MP3, M4A…)", "error");
    const list = picked.filter((f) => f.size <= SHIELD_FILE_MAX);
    if (list.length < picked.length) toast(`Each song can be up to ${SHIELD_FILE_MAX_LABEL}`, "error");
    if (!list.length) return;
    setDrafts((d) => [
      ...d,
      ...list.map((f) => ({ id: crypto.randomUUID(), file: f, title: f.name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").slice(0, 200), artist: myName, isrc: "", upc: "", docs: [], lockUntil: "", keep: true, tiktok: true, allow: [] })),
    ]);
  };
  const patch = (id: string, p: Partial<Draft>) => setDrafts((d) => d.map((x) => (x.id === id ? { ...x, ...p } : x)));

  const protectAll = async () => {
    if (!gate(NEED.shield, "Shield 360 protection")) return;
    setBusy(true);
    for (const d of drafts.filter((x) => !x.done)) {
      try {
        await registerWork(
          d.file,
          { title: d.title.trim() || "Untitled", artist: d.artist.trim(), isrc: /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(d.isrc) ? d.isrc : undefined, upc: /^\d{12,14}$/.test(d.upc) ? d.upc : undefined, docs: d.docs, unlock_at: d.lockUntil ? new Date(`${d.lockUntil}T00:00:00`).toISOString() : null, allow_users: d.allow, keepFile: d.keep, credits: creditsFromArtist(d.artist), block_where: d.tiktok ? [...ALL_WHERE] : ALL_WHERE.filter((x) => !(TIKTOK_WHERE as readonly string[]).includes(x)) },
          (step) => patch(d.id, { step }),
        );
        patch(d.id, { done: true, error: undefined });
      } catch (e) {
        patch(d.id, { error: (e as Error).message, step: undefined });
      }
    }
    setBusy(false);
    setDrafts((d) => d.filter((x) => !x.done));
    void load();
  };

  const stats = useMemo(() => {
    const mine = works ?? [];
    const month = Date.now() - 30 * 86400_000;
    return { locked: mine.filter(isLive).length, total: mine.length, blocked: events.length, recent: events.filter((e) => new Date(e.at).getTime() > month).length };
  }, [works, events]);

  return (
    <>
      <H
        right={
          staff ? (
            <div className="flex rounded-full bg-black/25 p-0.5 text-sm">
              <button onClick={() => setAll(false)} className={cn("rounded-full px-3 py-1.5 font-semibold", !all && "bg-active")}>
                Mine
              </button>
              <button onClick={() => setAll(true)} className={cn("rounded-full px-3 py-1.5 font-semibold", all && "bg-active")}>
                Everyone
              </button>
            </div>
          ) : undefined
        }
      >
        Shield 360
      </H>

      <div className="mb-4 overflow-hidden rounded-3xl p-5 text-white" style={{ background: "linear-gradient(135deg,#17131f,#241547 55%,#3b1d8f)" }}>
        <div className="flex items-center gap-2 text-xs font-bold tracking-widest text-white/70 uppercase">
          <ShieldCheck className="size-4" /> Content protection
        </div>
        <div className="mt-1 text-2xl font-black sm:text-3xl">Lock your unreleased music</div>
        <p className="mt-1 max-w-2xl text-sm text-white/80">
          Upload your songs once. Nexus stores an audio fingerprint and keeps the original in your private vault (only you can download it). Until you unlock a song, nobody else can send it in chats, post
          it as a video, play it in a space or submit it for distribution — even re-encoded, cut or quieter copies are recognised. Open a protected song to change its release title, artist, ISRC and UPC.
        </p>
        {tier < NEED.shield && (
          <button onClick={() => openModal("premium", needPlan(NEED.shield).id)} className="mt-3 flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-black text-black">
            <Gem className="size-4" /> Shield 360 comes with Nexus Lighting Premium — $5.99/mo
          </button>
        )}
        <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold">
          <span className="flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1"><Dna className="size-3.5" /> Nexus fingerprint · on</span>
          <span className="flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1"><SlidersHorizontal className="size-3.5" /> {tier >= 4 ? "Unlimited songs" : tier >= 3 ? "Up to 25 songs" : tier >= 2 ? "Up to 10 songs" : "Premium plan needed"}</span>
          <span className={cn("flex items-center gap-1.5 rounded-full px-3 py-1", acr?.shieldBucket ? "bg-[#00ff9c]/25" : "bg-white/10 text-white/60")}>
            <Cloud className="size-3.5" /> ACRCloud bucket · {acr?.shieldBucket ? "connected" : staffHint(staff)}
          </span>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            ["Locked songs", stats.locked],
            ["Protected total", stats.total],
            ["Blocked uploads", stats.blocked],
            ["Blocked · 30 days", stats.recent],
          ].map(([k, v]) => (
            <div key={k} className="rounded-2xl bg-white/10 p-3 backdrop-blur">
              <div className="text-2xl font-black tabular-nums">{v}</div>
              <div className="text-xs text-white/70">{k}</div>
            </div>
          ))}
        </div>
      </div>

      {works && works.some((x) => x.owner_id === me) && (
        <ShieldCommand
          works={works.filter((x) => x.owner_id === me)}
          onChange={(x) => setWorks((ws) => (ws ?? []).map((y) => (y.id === x.id ? x : y)))}
          blockedByWork={Object.fromEntries(works.map((w) => [w.id, events.filter((e) => e.work_id === w.id).length]))}
        />
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Card title="Protect new songs">
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                add(e.dataTransfer.files);
              }}
              onClick={() => pick.current?.click()}
              className="flex cursor-pointer flex-col items-center gap-1 rounded-2xl border-2 border-dashed border-line p-6 text-center hover:border-accent/60"
            >
              <Upload className="size-7 text-sub" />
              <div className="font-semibold">Drop songs here or tap to choose</div>
              <div className="text-xs text-sub">WAV, FLAC, MP3, M4A · up to {SHIELD_FILE_MAX_LABEL} each · several at once</div>
              <input ref={pick} type="file" multiple accept="audio/*,.wav,.flac,.mp3,.m4a,.aiff" hidden onChange={(e) => (e.target.files && add(e.target.files), (e.target.value = ""))} />
            </div>
            {drafts.length > 0 && (
              <div className="mt-3 space-y-2">
                {drafts.map((d) => (
                  <DraftRow key={d.id} d={d} busy={busy} onPatch={(p) => patch(d.id, p)} onRemove={() => setDrafts((x) => x.filter((y) => y.id !== d.id))} />
                ))}
                <Button size="lg" loading={busy} onClick={() => void protectAll()} className="w-full">
                  <Lock className="size-4" /> {busy ? "Protecting…" : `Protect ${drafts.length} song${drafts.length === 1 ? "" : "s"}`}
                </Button>
              </div>
            )}
          </Card>

          <Card
            title={`Protected songs${works ? ` (${works.length})` : ""}`}
            right={
              works && works.some((w) => w.owner_id === me && w.file_path && w.acr_status !== "ready" && w.acr_status !== "pending") ? (
                <button
                  disabled={acrBusy}
                  onClick={async () => {
                    if (!pro) return toast("Shield 360 Pro is included with Premium, VIP, and admins", "info");
                    setAcrBusy(true);
                    const mine = works.filter((w) => w.owner_id === me);
                    const r = await syncAllAcr(mine);
                    setAcrBusy(false);
                    if (r.ok) toast(`Synced ${r.ok} song${r.ok === 1 ? "" : "s"} to ACRCloud`, "success");
                    else if (r.fail) toast(`ACRCloud sync failed for ${r.fail} song${r.fail === 1 ? "" : "s"}`, "error");
                    else toast("Nothing left to sync — keep originals in the vault when protecting", "info");
                    void load();
                  }}
                  className="flex items-center gap-1.5 rounded-full bg-hover px-3 py-1 text-xs font-semibold hover:bg-active disabled:opacity-50"
                >
                  <CloudUpload className={cn("size-3.5", acrBusy && "animate-pulse")} />
                  {acrBusy ? "Syncing…" : "Sync all to ACRCloud"}
                </button>
              ) : undefined
            }
          >
            {works === null ? (
              <p className="text-sm text-sub">Loading…</p>
            ) : works.length === 0 ? (
              <p className="text-sm text-sub">Nothing protected yet.</p>
            ) : (
              <div className="space-y-2">
                {works.map((w) => (
                  <WorkRow key={w.id} w={w} mine={w.owner_id === me} blocked={events.filter((e) => e.work_id === w.id).length} onChange={(x) => setWorks((ws) => (ws ?? []).map((y) => (y.id === x.id ? x : y)))} onRemoved={() => void load()} />
                ))}
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <Card title="Blocked attempts">
            {events.length === 0 ? (
              <p className="text-sm text-sub">When someone tries to upload one of your locked songs, you&apos;ll see who, where and when.</p>
            ) : (
              <div className="space-y-2">
                {events.slice(0, 30).map((e) => {
                  const w = works?.find((x) => x.id === e.work_id);
                  return (
                    <div key={e.id} className="flex items-center gap-2.5 text-sm">
                      {e.user_id ? <Avatar userId={e.user_id} size={28} plain /> : <span className="size-7 rounded-full bg-white/10" />}
                      <div className="min-w-0 flex-1">
                        <div className="truncate">
                          {e.user_id ? <NameTag userId={e.user_id} badges={false} /> : "Someone"} <span className="text-sub">tried “{w?.title ?? "song"}” {WHERE[e.context] ?? ""}</span>
                        </div>
                        <div className="text-xs text-sub">{new Date(e.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card title="Test a file">
            <p className="mb-2 text-sm text-sub">Check whether a file would be blocked (your own songs show up here too).</p>
            <button onClick={() => testPick.current?.click()} className="rounded-full bg-hover px-4 py-2 text-sm font-semibold hover:bg-active">
              Choose file
            </button>
            <input
              ref={testPick}
              type="file"
              accept="audio/*,video/*"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                setTest("Listening…");
                const hit = await shieldCheck(f, "tool");
                let line = hit ? `Nexus fingerprint: “${hit.title}”${hit.artist ? ` by ${hit.artist}` : ""} (confidence ${Math.min(100, Math.round(hit.score / 3))}%)` : "Nexus fingerprint: no protected song";
                if (acr?.configured) {
                  try {
                    const c = await copyrightCheck(await clipFromFile(f), { kind: "tool" });
                    const sh = c.matches.find((m) => (m as { shield?: boolean }).shield);
                    const label = [acr.acrcloud !== false && "ACRCloud", acr.audibleMagic && "Audible Magic"].filter(Boolean).join(" + ") || "Copyright check";
                    const top = c.matches.find((m) => !m.shield);
                    line += sh
                      ? `\n${label}: protected “${sh.title}”`
                      : c.status === "match" || c.status === "blocked"
                        ? `\n${label}: released song “${top?.title ?? c.matches[0]?.title}” — ${(top ?? c.matches[0])?.artists.join(", ")}${top?.engines?.length ? ` (${top.engines.map((e) => (e === "audible_magic" ? "Audible Magic" : e === "acrcloud" ? "ACRCloud" : e)).join(" + ")})` : ""}`
                        : `\n${label}: no match`;
                  } catch (err) {
                    line += `\nACRCloud: ${(err as Error).message}`;
                  }
                }
                setTest(line);
              }}
            />
            {test && <p className="mt-2 text-sm whitespace-pre-line">{test}</p>}
          </Card>

          <p className="text-xs text-faint">
            Shield 360 fingerprints protect uploads inside Nexus. With ACRCloud connected, vault originals also register in your custom bucket for external recognition. Use Content ID for claim/block
            policy on Nexus uploads, and your distributor&apos;s Content ID for YouTube and other platforms.
          </p>
        </div>
      </div>
    </>
  );
}

function FriendPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const ids = friendIds();
  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5">
        {value.map((id) => (
          <span key={id} className="flex items-center gap-1 rounded-full bg-white/10 py-0.5 pr-1 pl-0.5 text-xs">
            <Avatar userId={id} size={18} plain /> <NameTag userId={id} badges={false} />
            <button onClick={() => onChange(value.filter((x) => x !== id))} aria-label="Remove">
              <X className="size-3" />
            </button>
          </span>
        ))}
        <button type="button" onClick={() => setOpen(!open)} className="flex items-center gap-1 rounded-full bg-hover px-2.5 py-1 text-xs font-semibold">
          <UserPlus className="size-3.5" /> Allow someone
        </button>
      </div>
      {open && (
        <div className="mt-1.5 max-h-40 overflow-y-auto rounded-xl bg-black/30 p-1">
          {ids.length === 0 && <div className="p-2 text-xs text-sub">Add friends first.</div>}
          {ids
            .filter((id) => !value.includes(id))
            .map((id) => (
              <button key={id} type="button" onClick={() => onChange([...value, id].slice(0, 50))} className="flex w-full items-center gap-2 rounded-lg p-1.5 text-left text-sm hover:bg-white/5">
                <Avatar userId={id} size={22} plain /> <NameTag userId={id} badges={false} />
              </button>
            ))}
        </div>
      )}
    </div>
  );
}

function DraftRow({ d, busy, onPatch, onRemove }: { d: Draft; busy: boolean; onPatch: (p: Partial<Draft>) => void; onRemove: () => void }) {
  const inp = "w-full rounded-lg border border-line bg-transparent px-2.5 py-1.5 text-sm outline-none focus:border-accent";
  return (
    <div className="min-w-0 rounded-xl border border-line/70 p-3">
      <div className="mb-2 flex items-center gap-2 text-xs text-sub">
        <span className="min-w-0 flex-1 truncate">
          {d.file.name} · {(d.file.size / 1048576).toFixed(1)} MB
        </span>
        {!busy && (
          <button onClick={onRemove} aria-label="Remove">
            <X className="size-4" />
          </button>
        )}
      </div>
      <fieldset disabled={busy} className="m-0 grid min-w-0 gap-2 border-0 p-0 sm:grid-cols-2 [&>*]:min-w-0">
        <input className={inp} value={d.title} onChange={(e) => onPatch({ title: e.target.value })} placeholder="Song title" />
        <input className={inp} value={d.artist} onChange={(e) => onPatch({ artist: e.target.value })} placeholder="Artist" />
        <div className="grid grid-cols-2 gap-2 sm:col-span-2">
          <input className={cn(inp, "font-mono")} value={d.isrc} onChange={(e) => onPatch({ isrc: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12) })} placeholder="ISRC (optional)" />
          <input className={cn(inp, "font-mono")} inputMode="numeric" value={d.upc} onChange={(e) => onPatch({ upc: e.target.value.replace(/\D/g, "").slice(0, 14) })} placeholder="UPC / EAN (optional)" />
        </div>
        <label className="flex min-w-0 items-center gap-2 text-sm">
          <span className="shrink-0 text-xs text-sub">Auto-unlock</span>
          <input type="date" className={cn(inp, "min-w-0 flex-1 appearance-none [color-scheme:dark]")} value={d.lockUntil} min={new Date().toISOString().slice(0, 10)} onChange={(e) => onPatch({ lockUntil: e.target.value })} />
        </label>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" checked={d.keep} onChange={(e) => onPatch({ keep: e.target.checked })} className="size-4" /> Keep the original in my private vault
        </label>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" checked={d.tiktok} onChange={(e) => onPatch({ tiktok: e.target.checked })} className="size-4" /> <Music2 className="size-4 shrink-0 text-sub" /> TikTok sound block — nobody can use it as a sound or in a short
        </label>
        <div className="sm:col-span-2">
          <FriendPicker value={d.allow} onChange={(allow) => onPatch({ allow })} />
        </div>
        <div className="sm:col-span-2">
          <DocPicker docs={d.docs} onChange={(docs) => onPatch({ docs })} />
        </div>
      </fieldset>
      {d.step && (
        <div className="mt-2">
          <div className="text-xs text-sub">{d.step.step}</div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-black/40">
            <div className="h-full bg-accent transition-all" style={{ width: `${d.step.p * 100}%` }} />
          </div>
        </div>
      )}
      {d.error && <div className="mt-2 text-sm text-dnd">{d.error}</div>}
    </div>
  );
}

function WorkRow({ w, mine, blocked, onChange, onRemoved }: { w: ShieldWork; mine: boolean; blocked: number; onChange: (w: ShieldWork) => void; onRemoved: () => void }) {
  const [open, setOpen] = useState(false);
  const live = isLive(w);
  const autoAt = w.unlock_at ? new Date(w.unlock_at) : null;
  const [flip, setFlip] = useState(false);
  const toggleLock = async () => {
    setFlip(true);
    const x = await updateWork(w.id, live ? { status: "unlocked" } : { status: "locked", unlock_at: autoAt && autoAt < new Date() ? null : w.unlock_at });
    setFlip(false);
    if (x) {
      onChange(x);
      toast(live ? "Unlocked — anyone can upload it now" : "Locked — uploads of this song are blocked again", "success");
    }
  };
  return (
    <div className="rounded-xl border border-line/70">
      <div className="flex items-center gap-2 pr-3">
      <button onClick={() => setOpen(!open)} className="flex min-w-0 flex-1 items-center gap-3 p-3 text-left">
        <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl", live ? "bg-accent/20 text-accent" : "bg-white/10 text-sub")}>{live ? <Lock className="size-5" /> : <LockOpen className="size-5" />}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{w.title}</span>
          <span className="block truncate text-xs text-sub">
            {[w.artist, w.duration ? `${Math.floor(w.duration / 60)}:${String(Math.round(w.duration % 60)).padStart(2, "0")}` : null, `${w.hash_count.toLocaleString()} landmarks`].filter(Boolean).join(" · ")}
            {!mine && (
              <>
                {" · owner "}
                <NameTag userId={w.owner_id} badges={false} />
              </>
            )}
          </span>
        </span>
        <span className="text-right text-xs">
          <span className={cn("block font-bold", live ? "text-accent" : "text-sub")}>{live ? (autoAt ? `Locked until ${autoAt.toLocaleDateString([], { month: "short", day: "numeric" })}` : "Locked") : "Unlocked"}</span>
          {blocked > 0 && <span className="block text-dnd">{blocked} blocked</span>}
        </span>
      </button>
        {mine && (
          <button
            disabled={flip}
            onClick={() => void toggleLock()}
            role="switch"
            aria-checked={live}
            aria-label={live ? "Unlock song" : "Lock song"}
            title={live ? "Tap to unlock" : "Tap to lock"}
            className={cn("relative h-7 w-12 shrink-0 rounded-full transition disabled:opacity-50", live ? "bg-accent" : "bg-white/15")}
          >
            <span className={cn("absolute top-0.5 grid size-6 place-items-center rounded-full bg-white text-black shadow transition-all", live ? "left-[22px]" : "left-0.5")}>
              {live ? <Lock className="size-3.5" /> : <LockOpen className="size-3.5" />}
            </span>
          </button>
        )}
      </div>
      {open && (
        <div className="space-y-3 border-t border-line/60 p-3">
          {mine && (
            <div className="flex flex-wrap gap-2">
              <button
                disabled={flip}
                onClick={() => void toggleLock()}
                className={cn("flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold", live ? "bg-hover hover:bg-active" : "bg-accent text-white")}
              >
                {live ? <LockOpen className="size-4" /> : <Lock className="size-4" />} {live ? "Unlock" : "Lock again"}
              </button>
              <label className="flex items-center gap-2 rounded-full bg-hover px-3 py-1 text-sm">
                Auto-unlock
                <input
                  type="date"
                  className="bg-transparent outline-none [color-scheme:dark]"
                  value={w.unlock_at ? w.unlock_at.slice(0, 10) : ""}
                  onChange={async (e) => {
                    const x = await updateWork(w.id, { unlock_at: e.target.value ? new Date(`${e.target.value}T00:00:00`).toISOString() : null });
                    if (x) onChange(x);
                  }}
                />
              </label>
              {w.file_path && (
                <button
                  onClick={async () => {
                    const u = await vaultUrl(w);
                    if (!u) return;
                    if (u.startsWith("blob:")) {
                      const a = document.createElement("a");
                      a.href = u;
                      a.download = w.file_name ?? "original";
                      a.click();
                      setTimeout(() => URL.revokeObjectURL(u), 60_000);
                    } else window.open(u, "_blank");
                  }}
                  className="flex items-center gap-1.5 rounded-full bg-hover px-4 py-2 text-sm font-semibold hover:bg-active"
                >
                  <Download className="size-4" /> Original
                </button>
              )}
              <button
                onClick={() => {
                  const st = useApp.getState();
                  const p = st.profiles[w.owner_id];
                  const bytes = buildCertificate(w, { name: p?.display_name ?? p?.username ?? "Owner", username: p?.username ?? "user" });
                  const url = URL.createObjectURL(new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" }));
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `Shield 360 Certificate – ${w.title.replace(/[\\/:*?"<>|]+/g, "")}.pdf`;
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(url), 60_000);
                }}
                className="flex items-center gap-1.5 rounded-full bg-hover px-4 py-2 text-sm font-semibold hover:bg-active"
                title="Proof-of-creation certificate (PDF): registration time, file hash, fingerprint"
              >
                <FileText className="size-4" /> Certificate
              </button>
              <button
                onClick={async () => {
                  const st = useApp.getState();
                  const p = st.profiles[w.owner_id];
                  const seals = await listSeals(w.id);
                  const bytes = buildOwnershipPack([{ work: w, seals, blocked }], { name: p?.display_name ?? p?.username ?? "Owner", username: p?.username ?? "user" });
                  const url = URL.createObjectURL(new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" }));
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `Proof of ownership – ${w.title.replace(/[\\/:*?"<>|]+/g, "")}.pdf`;
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(url), 60_000);
                }}
                className="flex items-center gap-1.5 rounded-full bg-hover px-4 py-2 text-sm font-semibold hover:bg-active"
                title="Proof-of-ownership pack (PDF): registration, fingerprint, seal history, credits and blocked uploads — attach it to disputes and counter-notices"
              >
                <Package className="size-4" /> Ownership pack
              </button>
            </div>
          )}
          {mine && <ProTrack w={w} onChange={onChange} />}
          {mine && <WhitelistEditor w={w} onChange={onChange} />}
          {mine && <ReleaseDetails w={w} onChange={onChange} />}
          {mine && <Switches w={w} onChange={onChange} />}
          {mine && <ProPanel w={w} onChange={onChange} />}
          <AcrRow w={w} mine={mine} onChange={onChange} />
          <Docs w={w} mine={mine} />
          {mine && (
            <div>
              <div className="mb-1 text-xs text-sub">People who may upload it while locked (collaborators, your label…)</div>
              <FriendPicker
                value={w.allow_users}
                onChange={async (allow_users) => {
                  const x = await updateWork(w.id, { allow_users });
                  if (x) onChange(x);
                }}
              />
            </div>
          )}
          <button
            onClick={async () => {
              if (!confirm(`Remove protection for “${w.title}”? The fingerprint${w.file_path ? " and the vault copy" : ""} will be deleted.`)) return;
              if (await removeWork(w)) onRemoved();
            }}
            className="flex items-center gap-1.5 text-sm font-semibold text-dnd"
          >
            <Trash2 className="size-4" /> Remove protection
          </button>
        </div>
      )}
    </div>
  );
}

const staffHint = (staff: boolean) => (staff ? "add it in Distribution settings" : "not connected");

function DocPicker({ docs, onChange }: { docs: { file: File; kind: DocKind }[]; onChange: (d: { file: File; kind: DocKind }[]) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5">
        {docs.map((d, i) => (
          <span key={i} className="flex items-center gap-1 rounded-full bg-white/10 py-0.5 pr-1 pl-2 text-xs">
            <FileText className="size-3" /> <span className="max-w-32 truncate">{d.file.name}</span>
            <select value={d.kind} onChange={(e) => onChange(docs.map((x, j) => (j === i ? { ...x, kind: e.target.value as DocKind } : x)))} className="bg-transparent text-[11px] text-sub outline-none">
              {DOC_KINDS.map((k) => (
                <option key={k.id} value={k.id} className="bg-side">
                  {k.label}
                </option>
              ))}
            </select>
            <button type="button" onClick={() => onChange(docs.filter((_, j) => j !== i))} aria-label="Remove">
              <X className="size-3" />
            </button>
          </span>
        ))}
        <button type="button" onClick={() => ref.current?.click()} className="flex items-center gap-1 rounded-full bg-hover px-2.5 py-1 text-xs font-semibold">
          <Paperclip className="size-3.5" /> Attach documents (PDF…)
        </button>
      </div>
      <input
        ref={ref}
        type="file"
        multiple
        accept={DOC_ACCEPT}
        hidden
        onChange={(e) => {
          const f = [...(e.target.files ?? [])].map((file) => ({ file, kind: (/split/i.test(file.name) ? "split_sheet" : /contract|agreement/i.test(file.name) ? "contract" : "proof") as DocKind }));
          e.target.value = "";
          onChange([...docs, ...f].slice(0, 20));
        }}
      />
    </div>
  );
}

function SwitchRow({ icon, label, hint, on, busy, onClick }: { id: string; icon: React.ReactNode; label: string; hint: string; on: boolean; busy: boolean; onClick: () => void }) {
  return (
    <button type="button" disabled={busy} onClick={onClick} role="switch" aria-checked={on} className="flex w-full items-center gap-3 rounded-lg bg-black/20 px-3 py-2 text-left disabled:opacity-60">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/[.07] text-sub">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{label}</span>
        <span className="block text-xs text-sub">{hint}</span>
      </span>
      <span className={cn("relative h-6 w-10 shrink-0 rounded-full transition", on ? "bg-accent" : "bg-white/15")}>
        <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow transition-all", on ? "left-[18px]" : "left-0.5")} />
      </span>
    </button>
  );
}

const SWITCH_ICONS: Record<string, React.ReactNode> = {
  tiktok: <Music2 className="size-4.5" />,
  chat: <MessageCircle className="size-4.5" />,
  space: <Radio className="size-4.5" />,
  dist: <Truck className="size-4.5" />,
};

function Switches({ w, onChange }: { w: ShieldWork; onChange: (w: ShieldWork) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const save = async (id: string, patch: Partial<ShieldWork>) => {
    setBusy(id);
    const x = await updateWork(w.id, patch);
    setBusy(null);
    if (x) onChange(x);
  };
  return (
    <div>
      <div className="mb-1 text-xs text-sub">Protection switches — what is blocked while this song is locked</div>
      <div className="space-y-1.5">
        {SWITCHES.map((sw) => (
          <SwitchRow key={sw.id} busy={busy === sw.id} id={sw.id} icon={SWITCH_ICONS[sw.id] ?? <ShieldCheck className="size-4.5" />} label={sw.label} hint={sw.hint} on={whereOn(w, sw.where)} onClick={() => void save(sw.id, { block_where: toggleWhere(w, sw.where) })} />
        ))}
        <SwitchRow busy={busy === "strict"} id="strict" icon={<ScanSearch className="size-4.5" />} label="Strict matching" hint="Catches shorter cuts and rougher copies (may flag more look-alikes)." on={!!w.strict} onClick={() => void save("strict", { strict: !w.strict })} />
        <SwitchRow busy={busy === "notify"} id="notify" icon={<Bell className="size-4.5" />} label="Alert me" hint="Nexus bot messages you whenever someone is blocked." on={w.notify_owner !== false} onClick={() => void save("notify", { notify_owner: w.notify_owner === false })} />
      </div>
    </div>
  );
}

function WhitelistEditor({ w, onChange }: { w: ShieldWork; onChange: (w: ShieldWork) => void }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const list = w.distributor_whitelist ?? [];
  const save = async (next: string[]) => {
    setBusy(true);
    const x = await updateWork(w.id, { distributor_whitelist: cleanWhitelist(next) });
    setBusy(false);
    if (x) onChange(x);
  };
  return (
    <div className="rounded-lg bg-black/20 px-3 py-2">
      <div className="text-sm font-semibold">Distributor whitelist</div>
      <p className="mt-1 text-xs text-sub">If this label uploads the song, Shield will not block it and will not file a Spotify takedown.</p>
      <div className="mt-2 flex flex-wrap gap-1">
        {list.map((item) => (
          <button key={item} type="button" disabled={busy} onClick={() => void save(list.filter((x) => x !== item))} className="rounded-full bg-white/10 px-2 py-0.5 text-xs font-semibold">
            {item} ×
          </button>
        ))}
      </div>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const next = cleanWhitelist([...list, name]);
          setName("");
          if (next.length === list.length) return;
          void save(next);
        }}
      >
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Label or distributor" className="min-w-0 flex-1 rounded-lg border border-line bg-transparent px-2.5 py-1.5 text-sm outline-none" />
        <button type="submit" disabled={busy || !name.trim()} className="rounded-full bg-hover px-3 text-xs font-bold disabled:opacity-40">Add</button>
      </form>
    </div>
  );
}

function ProTrack({ w, onChange }: { w: ShieldWork; onChange: (w: ShieldWork) => void }) {
  const tier = useMyTier();
  const role = useApp((s) => (s.userId ? s.profiles[s.userId]?.site_role : null));
  const allowed = shieldProAllowed({ tier, role });
  const [busy, setBusy] = useState(false);
  const layers = w.pro_layers ?? [];
  const add = async () => {
    if (!allowed) {
      toast("Shield 360 Pro is included with Premium, VIP, and admins", "info");
      if (tier < 2) openModal("premium", needPlan(NEED.shield).id);
      return;
    }
    setBusy(true);
    const row = await addShieldPro(w.id);
    if (row?.file_path) await syncAcr(row.id);
    setBusy(false);
    if (!row) return;
    onChange(row);
    toast("Added to Shield 360 Pro — ACRCloud, Audible Magic, Instagram video, ISRC, and Spotify", "success");
  };
  if (w.pro) {
    return (
      <div className="rounded-lg bg-black/20 px-3 py-2 text-xs text-sub">
        <div className="font-semibold text-txt">Shield 360 Pro</div>
        <p className="mt-1">This track is registered beyond ACRCloud. A video uploaded with it is blocked, its ISRC is blocked globally, and a Spotify takedown notice is filled when a copy is detected. A whitelisted distributor can still upload it.</p>
        <div className="mt-2 flex flex-wrap gap-1">
          {layers.map((id) => (
            <span key={id} className="rounded-full bg-white/10 px-2 py-0.5 font-bold uppercase">{id === "acr" ? "ACRCloud" : id === "audible" ? "Audible Magic" : id === "instagram" ? "Instagram video" : id === "isrc" ? "ISRC" : "Spotify"}</span>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="rounded-lg bg-black/20 px-3 py-2">
      <div className="text-sm font-semibold">Shield 360 Pro</div>
      <p className="mt-1 text-xs text-sub">Add this track for Premium, VIP, and admins. It keeps the Nexus fingerprint and also turns on ACRCloud, Audible Magic, an Instagram-style video block, a global ISRC block, and a Spotify block.</p>
      <button type="button" disabled={busy} onClick={() => void add()} className="mt-2 rounded-full bg-accent px-4 py-1.5 text-xs font-bold text-white disabled:opacity-50">
        {busy ? "Adding…" : "Add track"}
      </button>
    </div>
  );
}

function ReleaseDetails({ w, onChange }: { w: ShieldWork; onChange: (w: ShieldWork) => void }) {
  const [title, setTitle] = useState(w.title);
  const [artist, setArtist] = useState(w.artist ?? "");
  const [isrc, setIsrc] = useState(w.isrc ?? "");
  const [upc, setUpc] = useState(w.upc ?? "");
  const [busy, setBusy] = useState(false);
  const inp = "w-full rounded-lg border border-line bg-transparent px-2.5 py-1.5 text-sm outline-none focus:border-accent";
  useEffect(() => {
    setTitle(w.title);
    setArtist(w.artist ?? "");
    setIsrc(w.isrc ?? "");
    setUpc(w.upc ?? "");
  }, [w.id, w.updated_at, w.title, w.artist, w.isrc, w.upc]);
  const save = async () => {
    const parsed = releaseDetails({ title, artist, isrc, upc }, w.credits);
    if (!parsed.ok) return toast(parsed.error, "error");
    setBusy(true);
    const x = await updateWork(w.id, parsed.value);
    setBusy(false);
    if (x) {
      onChange(x);
      toast("Release details saved", "success");
    }
  };
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="block sm:col-span-2">
        <span className="mb-0.5 block text-xs text-sub">Release title</span>
        <input className={inp} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label className="block sm:col-span-2">
        <span className="mb-0.5 block text-xs text-sub">Artist</span>
        <input className={inp} value={artist} maxLength={200} placeholder="Artist" onChange={(e) => setArtist(e.target.value)} />
      </label>
      <label className="block">
        <span className="mb-0.5 block text-xs text-sub">ISRC</span>
        <input className={cn(inp, "font-mono")} value={isrc} placeholder="CCXXXYYNNNNN" onChange={(e) => setIsrc(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12))} />
      </label>
      <label className="block">
        <span className="mb-0.5 block text-xs text-sub">UPC / EAN</span>
        <input className={cn(inp, "font-mono")} inputMode="numeric" value={upc} placeholder="12–14 digits" onChange={(e) => setUpc(e.target.value.replace(/\D/g, "").slice(0, 14))} />
      </label>
      <div className="sm:col-span-2">
        <button type="button" disabled={busy} onClick={() => void save()} className="rounded-full bg-white px-4 py-1.5 text-xs font-bold text-black disabled:opacity-50">
          {busy ? "Saving…" : "Save details"}
        </button>
        {w.meta_seal && <p className="mt-1 text-[11px] text-sub">Saving a new title or artist means the old seal no longer matches. Seal the song again after you save.</p>}
      </div>
    </div>
  );
}

function AcrRow({ w, mine, onChange }: { w: ShieldWork; mine: boolean; onChange: (w: ShieldWork) => void }) {
  const [busy, setBusy] = useState(false);
  const tier = useMyTier();
  const role = useApp((s) => (s.userId ? s.profiles[s.userId]?.site_role : null));
  const pro = shieldProAllowed({ tier, role });
  const label =
    w.acr_status === "ready" ? "Registered in your ACRCloud bucket" : w.acr_status === "pending" ? "Uploading to ACRCloud…" : w.acr_status === "error" ? `ACRCloud: ${w.acr_error ?? "failed"}` : w.acr_status === "skipped" ? `ACRCloud: ${w.acr_error ?? "skipped"}` : "Not sent to ACRCloud yet";
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-black/20 px-3 py-2 text-sm">
      <CloudUpload className={cn("size-4", w.acr_status === "ready" ? "text-ok" : w.acr_status === "error" ? "text-dnd" : "text-sub")} />
      <span className="min-w-0 flex-1">{label}</span>
      {mine && w.acr_status !== "pending" && (
        <button
          disabled={busy}
          onClick={async () => {
            if (!pro) {
              toast("Shield 360 Pro is included with Premium, VIP, and admins", "info");
              return;
            }
            setBusy(true);
            const r = await syncAcr(w.id);
            setBusy(false);
            if (r.ok) toast("Registered with ACRCloud", "success");
            else toast(r.error ?? "ACRCloud isn't connected yet", r.skipped ? "info" : "error");
            const [x] = (await listWorks()).filter((y) => y.id === w.id);
            if (x) onChange(x);
          }}
          className="flex items-center gap-1 rounded-full bg-hover px-3 py-1 text-xs font-semibold hover:bg-active disabled:opacity-50"
        >
          <RefreshCw className={cn("size-3.5", busy && "animate-spin")} /> {w.acr_status === "ready" ? "Re-sync" : "Send to ACRCloud"}
        </button>
      )}
    </div>
  );
}

function Docs({ w, mine }: { w: ShieldWork; mine: boolean }) {
  const [docs, setDocs] = useState<ShieldDoc[] | null>(null);
  const [kind, setKind] = useState<DocKind>("proof");
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => void listDocs(w.id).then(setDocs), [w.id]);
  return (
    <div>
      <div className="mb-1 flex items-center gap-2 text-xs text-sub">
        <FileText className="size-3.5" /> Documents {docs ? `(${docs.length})` : ""}
        <span className="text-faint">· private, only you can open them</span>
      </div>
      <div className="space-y-1">
        {docs?.map((d) => (
          <div key={d.id} className="flex items-center gap-2 rounded-lg bg-black/20 px-2.5 py-1.5 text-sm">
            <FileText className={cn("size-4 shrink-0", d.mime === "application/pdf" ? "text-dnd" : "text-sub")} />
            <button
              onClick={async () => {
                const u = await docUrl(d);
                if (u) window.open(u, "_blank");
              }}
              className="min-w-0 flex-1 truncate text-left hover:underline"
              title="Open"
            >
              {d.name}
            </button>
            <span className="hidden shrink-0 text-xs text-sub sm:inline">{DOC_KINDS.find((k) => k.id === d.kind)?.label}</span>
            {d.bytes ? <span className="shrink-0 text-xs text-sub">{(d.bytes / 1048576).toFixed(1)} MB</span> : null}
            <button
              onClick={async () => {
                const u = await docUrl(d, true);
                if (u) window.open(u, "_blank");
              }}
              className="grid size-7 place-items-center rounded text-sub hover:text-txt"
              aria-label="Download"
            >
              <Download className="size-4" />
            </button>
            {mine && (
              <button onClick={async () => confirm(`Delete ${d.name}?`) && (await removeDoc(d)) && setDocs((x) => (x ?? []).filter((y) => y.id !== d.id))} className="grid size-7 place-items-center rounded text-sub hover:text-dnd" aria-label="Delete">
                <Trash2 className="size-4" />
              </button>
            )}
          </div>
        ))}
        {docs?.length === 0 && <div className="text-xs text-faint">No documents yet — add contracts, split sheets or proof of ownership.</div>}
      </div>
      {mine && (
        <div className="mt-1.5 flex items-center gap-2">
          <select value={kind} onChange={(e) => setKind(e.target.value as DocKind)} className="rounded-lg border border-line bg-transparent px-2 py-1 text-xs outline-none">
            {DOC_KINDS.map((k) => (
              <option key={k.id} value={k.id} className="bg-side">
                {k.label}
              </option>
            ))}
          </select>
          <button disabled={busy} onClick={() => ref.current?.click()} className="flex items-center gap-1 rounded-full bg-hover px-3 py-1 text-xs font-semibold hover:bg-active disabled:opacity-50">
            <Paperclip className="size-3.5" /> {busy ? "Uploading…" : "Attach PDF / file"}
          </button>
          <input
            ref={ref}
            type="file"
            multiple
            accept={DOC_ACCEPT}
            hidden
            onChange={async (e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = "";
              setBusy(true);
              for (const f of files) {
                const d = await uploadDoc(w.id, f, kind);
                if (d) setDocs((x) => [d, ...(x ?? [])]);
              }
              setBusy(false);
            }}
          />
        </div>
      )}
    </div>
  );
}
