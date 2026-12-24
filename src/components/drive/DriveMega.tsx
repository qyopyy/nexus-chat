"use client";

// Drive ×50 (v1.72.0) surfaces: folder styling, organize rules, project
// templates, smart collections, bulk rename, lyrics + metadata editors,
// text/CSV/zip viewers, the image editor, version history, file-details
// extras, Drive Home shelves, the folder tree, and the "More" tab
// (Wrapped, storage timeline, backup helper, duplicate merge, share
// analytics). All state that has no server home (folder styles, rules,
// pins) is device-local and labelled as such in the UI.

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Archive, BarChart3, Clock3, Copy, FileAudio, FileText, Folder, History,
  Image as ImageIcon, Sparkles, Trash2,
} from "lucide-react";
import { toast } from "@/store/app";
import { cn } from "@/lib/utils";
import {
  fmtBytes, removeVault, updateVault, uploadVault, vaultUrl, type VaultFile, type VaultShare,
} from "@/lib/protect";
import { cleanFolder, joinPath, playableKind } from "@/lib/driveFolders";
import { duplicateGroups } from "@/lib/driveRound2";
import { parseId3v2 } from "@/lib/mp3Cover";
import { id3TextFrames } from "@/lib/driveLyrics";
import {
  FOLDER_COLORS, FOLDER_ICONS, FOLDER_TEMPLATES, NO_RENAME, SMART_COLLECTIONS,
  applyRenamePattern, countPdfPages, driveWrapped, imageSizeFromBytes, jpegExifBasics,
  loadFolderStyles, loadOrganizeRules, organizeFolderFor, parseCsv, parseZipEntries,
  loadUsageSnaps, recordUsageSnap, renameFromTags, replaceId3Text, resumeShelf, saveFolderStyle,
  saveOrganizeRules, shareTotals, templatePaths, versionsOf, versionsToPrune,
  versionFolderFor, type FolderStyle, type OrganizeRule, type RenamePattern, type SmartId,
} from "@/lib/driveMega";
import { Round2Sheet } from "./DriveRound2";
import { csvColumnTotals, mdTransform, sortCsvRows, type MdKind } from "@/lib/driveTrio";
import { DriveThumb } from "./DrivePieces";

export const inputCls = "w-full rounded-xl border border-line bg-black/25 px-3 py-2 text-sm outline-none placeholder:text-faint focus:border-accent";
export const primaryBtn = "rounded-full bg-accent px-4 py-2 text-xs font-bold text-white disabled:opacity-50";
export const quietBtn = "rounded-full bg-hover px-4 py-2 text-xs font-bold hover:bg-active disabled:opacity-50";

// ---------------------------------------------------------------- folder style
export function FolderStyleSheet({ path, files, onClose, onChanged }: { path: string; files: VaultFile[]; onClose: () => void; onChanged: () => void }) {
  const [style, setStyle] = useState<FolderStyle>(() => loadFolderStyles()[cleanFolder(path)] ?? {});
  const images = useMemo(
    () => files.filter((f) => playableKind(f.name, f.mime) === "image" && (cleanFolder(f.folder) === cleanFolder(path) || cleanFolder(f.folder).startsWith(`${cleanFolder(path)}/`))),
    [files, path],
  );
  const save = (next: FolderStyle) => {
    setStyle(next);
    saveFolderStyle(path, Object.keys(next).length ? next : null);
    onChanged();
  };
  return (
    <Round2Sheet title={`Folder style — ${path.split("/").pop() || path}`} onClose={onClose}>
      <p className="text-xs text-sub">Style lives on this device — it shapes how the folder card looks here, not the files inside.</p>
      <div>
        <p className="mb-1.5 text-xs font-bold text-sub">COVER IMAGE</p>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => save({ ...style, coverFileId: undefined })} className={cn("rounded-xl px-3 py-2 text-xs font-bold", !style.coverFileId ? "bg-accent text-white" : "bg-hover")}>
            Automatic
          </button>
          {images.slice(0, 12).map((f) => (
            <button key={f.id} onClick={() => save({ ...style, coverFileId: f.id })} className={cn("relative size-12 overflow-hidden rounded-xl ring-2", style.coverFileId === f.id ? "ring-accent" : "ring-transparent")} aria-label={`Use ${f.name} as cover`}>
              <DriveThumb f={f} className="size-full rounded-none" fallback={<span className="grid size-full place-items-center bg-panel"><ImageIcon className="size-4" /></span>} />
            </button>
          ))}
          {!images.length && <span className="text-xs text-faint">No images inside this folder yet.</span>}
        </div>
      </div>
      <div>
        <p className="mb-1.5 text-xs font-bold text-sub">COLOR</p>
        <div className="flex flex-wrap gap-2">
          {FOLDER_COLORS.map((c) => (
            <button key={c.id} onClick={() => save({ ...style, color: c.id })} className={cn("flex items-center gap-1.5 rounded-full py-1.5 pr-3 pl-1.5 text-xs font-bold ring-2", (style.color ?? "violet") === c.id ? "ring-accent bg-hover" : "ring-transparent bg-hover/60")}>
              <span className="size-4 rounded-full" style={{ background: `linear-gradient(135deg, ${c.from}, ${c.to})` }} />
              {c.label}
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-1.5 text-xs font-bold text-sub">ICON</p>
        <div className="flex flex-wrap gap-2">
          {FOLDER_ICONS.map((i) => (
            <button key={i.id} onClick={() => save({ ...style, icon: i.id })} className={cn("rounded-full px-3 py-1.5 text-xs font-bold", (style.icon ?? "folder") === i.id ? "bg-accent text-white" : "bg-hover")}>
              {i.label}
            </button>
          ))}
        </div>
      </div>
      <button className={quietBtn} onClick={() => save({})}>
        Reset style
      </button>
    </Round2Sheet>
  );
}

// ---------------------------------------------------------------- organize rules
export function OrganizeRulesSheet({ onClose }: { onClose: () => void }) {
  const [rules, setRules] = useState<OrganizeRule[]>(() => loadOrganizeRules());
  const [kind, setKind] = useState<"ext" | "keyword">("ext");
  const [value, setValue] = useState("");
  const [folder, setFolder] = useState("");
  const save = (next: OrganizeRule[]) => {
    setRules(next);
    saveOrganizeRules(next);
  };
  return (
    <Round2Sheet title="Auto-organize rules" onClose={onClose}>
      <p className="text-xs text-sub">
        Rules run on every upload, before the built-in auto-sort: the first matching rule sends the file to its folder. Rules live on this device.
      </p>
      {rules.length > 0 && (
        <ul className="space-y-1.5">
          {rules.map((r) => (
            <li key={r.id} className="flex items-center gap-2 rounded-xl bg-black/20 px-3 py-2 text-sm">
              <button onClick={() => save(rules.map((x) => (x.id === r.id ? { ...x, enabled: !x.enabled } : x)))} className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", r.enabled ? "bg-emerald-500/20 text-emerald-300" : "bg-hover text-faint")} aria-label={r.enabled ? "Disable rule" : "Enable rule"}>
                {r.enabled ? "ON" : "OFF"}
              </button>
              <span className="min-w-0 flex-1 truncate">
                {r.kind === "ext" ? `.${r.value}` : `name contains “${r.value}”`} → <b>{r.folder}</b>
              </span>
              <button onClick={() => save(rules.filter((x) => x.id !== r.id))} className="text-faint hover:text-dnd" aria-label="Delete rule">
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid grid-cols-[auto_1fr] items-center gap-2">
        <select value={kind} onChange={(e) => setKind(e.target.value as "ext" | "keyword")} className="rounded-xl border border-line bg-black/25 px-2 py-2 text-sm" aria-label="Rule type">
          <option value="ext">Extension</option>
          <option value="keyword">Keyword</option>
        </select>
        <input className={inputCls} value={value} onChange={(e) => setValue(e.target.value)} placeholder={kind === "ext" ? "wav" : "invoice"} aria-label="Match value" />
      </div>
      <input className={inputCls} value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="Target folder, e.g. Stems" aria-label="Target folder" />
      <button
        className={primaryBtn}
        disabled={!value.trim() || !cleanFolder(folder)}
        onClick={() => {
          save([...rules, { id: crypto.randomUUID(), kind, value: value.trim().toLowerCase().replace(/^\./, ""), folder: cleanFolder(folder), enabled: true }]);
          setValue("");
          setFolder("");
        }}
      >
        Add rule
      </button>
      <p className="text-[11px] text-faint">Preview: a file named “kick.wav” would go to {organizeFolderFor("kick.wav", rules) ?? "its normal folder"}.</p>
    </Round2Sheet>
  );
}

// ---------------------------------------------------------------- templates
export function TemplatesSheet({ base, onCreate, onClose }: { base: string; onCreate: (paths: string[]) => void; onClose: () => void }) {
  const [name, setName] = useState("");
  return (
    <Round2Sheet title="New folder from template" onClose={onClose}>
      <input className={inputCls} autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Project name, e.g. Midnight EP" aria-label="Project name" maxLength={60} />
      <div className="space-y-2">
        {FOLDER_TEMPLATES.map((t) => (
          <button
            key={t.id}
            disabled={!cleanFolder(name)}
            onClick={() => onCreate(templatePaths(joinPath(base, name), t))}
            className="flex w-full items-center gap-3 rounded-2xl bg-black/20 px-3.5 py-3 text-left disabled:opacity-50"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent/20 text-accent">
              <Folder className="size-4" />
            </span>
            <span className="min-w-0 flex-1">
              <b className="block text-sm">{t.label}</b>
              <span className="block truncate text-xs text-sub">{t.blurb} · {t.folders.join(" / ")}</span>
            </span>
          </button>
        ))}
      </div>
      <p className="text-[11px] text-faint">Folders appear right away and fill as you upload into them.</p>
    </Round2Sheet>
  );
}

// ---------------------------------------------------------------- bulk rename
export function BulkRenameSheet({ files, onClose, onChanged }: { files: VaultFile[]; onClose: () => void; onChanged: () => void }) {
  const [mode, setMode] = useState<"pattern" | "id3">("pattern");
  const [p, setP] = useState<RenamePattern>(NO_RENAME);
  const [busy, setBusy] = useState(false);
  const [id3Names, setId3Names] = useState<Record<string, string> | null>(null);

  useEffect(() => {
    if (mode !== "id3" || id3Names) return;
    let live = true;
    void (async () => {
      const out: Record<string, string> = {};
      for (const f of files) {
        if (!/\.mp3$/i.test(f.name)) {
          out[f.id] = f.name;
          continue;
        }
        try {
          const url = await vaultUrl(f);
          if (!url) throw new Error("no url");
          const buf = new Uint8Array(await (await fetch(url)).arrayBuffer());
          out[f.id] = renameFromTags(id3TextFrames(parseId3v2(buf)), f.name);
        } catch {
          out[f.id] = f.name;
        }
      }
      if (live) setId3Names(out);
    })();
    return () => {
      live = false;
    };
  }, [mode, files, id3Names]);

  const preview = files.map((f, i) => ({ f, next: mode === "id3" ? (id3Names?.[f.id] ?? f.name) : applyRenamePattern(f.name, p, i) }));
  const changed = preview.filter((x) => x.next !== x.f.name);

  const apply = async () => {
    setBusy(true);
    let ok = 0;
    for (const { f, next } of changed) if (await updateVault(f.id, { name: next })) ok++;
    setBusy(false);
    toast(ok ? `Renamed ${ok} file${ok === 1 ? "" : "s"}` : "Nothing renamed", ok ? "success" : "info");
    if (ok) {
      onChanged();
      onClose();
    }
  };

  return (
    <Round2Sheet title={`Bulk rename · ${files.length} files`} onClose={onClose}>
      <div className="flex gap-2">
        {(["pattern", "id3"] as const).map((m) => (
          <button key={m} onClick={() => setMode(m)} className={cn("rounded-full px-3 py-1.5 text-xs font-bold", mode === m ? "bg-accent text-white" : "bg-hover")}>
            {m === "pattern" ? "Pattern" : "From ID3 tags"}
          </button>
        ))}
      </div>
      {mode === "pattern" && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <input className={inputCls} value={p.prefix} onChange={(e) => setP({ ...p, prefix: e.target.value })} placeholder="Prefix" aria-label="Prefix" />
            <input className={inputCls} value={p.suffix} onChange={(e) => setP({ ...p, suffix: e.target.value })} placeholder="Suffix" aria-label="Suffix" />
            <input className={inputCls} value={p.find} onChange={(e) => setP({ ...p, find: e.target.value })} placeholder="Find" aria-label="Find text" />
            <input className={inputCls} value={p.replace} onChange={(e) => setP({ ...p, replace: e.target.value })} placeholder="Replace with" aria-label="Replace with" />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={p.seq} onChange={(e) => setP({ ...p, seq: e.target.checked })} className="accent-[#7c5cff]" />
            Add sequence numbers
            <input type="number" value={p.seqStart} onChange={(e) => setP({ ...p, seqStart: Number(e.target.value) || 1 })} className="w-16 rounded-lg border border-line bg-black/25 px-2 py-1 text-sm" aria-label="Start number" />
          </label>
        </div>
      )}
      {mode === "id3" && <p className="text-xs text-sub">Reads each MP3’s tags and renames it “Artist - Title”. Files without tags keep their name. Non-MP3 files are skipped.</p>}
      <div>
        <p className="mb-1.5 text-xs font-bold text-sub">PREVIEW {mode === "id3" && !id3Names ? "· reading tags…" : `· ${changed.length} to change`}</p>
        <ul className="max-h-56 space-y-1 overflow-y-auto">
          {preview.map(({ f, next }) => (
            <li key={f.id} className={cn("rounded-lg px-2.5 py-1.5 text-xs", next !== f.name ? "bg-accent/10" : "bg-black/20 text-faint")}>
              <span className="block truncate line-through opacity-60">{f.name}</span>
              <span className="block truncate font-bold">{next}</span>
            </li>
          ))}
        </ul>
      </div>
      <button className={primaryBtn} disabled={busy || !changed.length} onClick={() => void apply()}>
        {busy ? "Renaming…" : `Rename ${changed.length} file${changed.length === 1 ? "" : "s"}`}
      </button>
    </Round2Sheet>
  );
}

// ---------------------------------------------------------------- lyrics editor
export function LyricsEditSheet({ f, files, onClose, onChanged }: { f: VaultFile; files: VaultFile[]; onClose: () => void; onChanged: () => void }) {
  const base = f.name.replace(/\.[^.]+$/, "");
  const sidecar = files.find((x) => /\.lrc$/i.test(x.name) && cleanFolder(x.folder) === cleanFolder(f.folder) && x.name.replace(/\.lrc$/i, "").toLowerCase() === base.toLowerCase());
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    void (async () => {
      if (sidecar) {
        try {
          const url = await vaultUrl(sidecar);
          if (url && live) {
            setText(await (await fetch(url)).text());
            return;
          }
        } catch {
          /* fall through to empty */
        }
      }
      if (live) setText("");
    })();
    return () => {
      live = false;
    };
  }, [sidecar]);
  const save = async () => {
    if (text === null) return;
    setBusy(true);
    try {
      if (sidecar) await removeVault(sidecar);
      await uploadVault(new File([text], `${base}.lrc`, { type: "text/plain" }), cleanFolder(f.folder));
      toast("Lyrics saved — the player picks them up from the .lrc sidecar", "success");
      onChanged();
      onClose();
    } catch (e) {
      toast((e as Error).message || "Could not save lyrics", "error");
    }
    setBusy(false);
  };
  return (
    <Round2Sheet title={`Lyrics — ${f.title || f.name}`} onClose={onClose}>
      <p className="text-xs text-sub">
        Paste timed LRC lines like <code className="text-txt">[00:12.00] first line</code> for karaoke sync, or plain lyrics. Saved next to the track as <b>{base}.lrc</b> — the same sidecar the lyrics engine already reads.
      </p>
      <textarea className={cn(inputCls, "min-h-56 font-mono text-xs")} value={text ?? ""} onChange={(e) => setText(e.target.value)} placeholder={"[00:00.00] First line…"} aria-label="Lyrics text" disabled={text === null} />
      <button className={primaryBtn} disabled={busy || text === null || !text.trim()} onClick={() => void save()}>
        {busy ? "Saving…" : "Save lyrics"}
      </button>
    </Round2Sheet>
  );
}

// ---------------------------------------------------------------- metadata editor
export function MetadataEditSheet({ f, onClose, onChanged }: { f: VaultFile; onClose: () => void; onChanged: () => void }) {
  const isMp3 = /\.mp3$/i.test(f.name);
  const [fields, setFields] = useState({ title: f.title ?? "", artist: f.artist ?? "", album: "", year: "" });
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(!isMp3);
  useEffect(() => {
    if (!isMp3) return;
    let live = true;
    void (async () => {
      try {
        const url = await vaultUrl(f);
        if (!url) return;
        const buf = new Uint8Array(await (await fetch(url)).arrayBuffer());
        const tag = parseId3v2(buf);
        if (live && tag) {
          const t = id3TextFrames(tag);
          const album = tag.frames.find((x) => x.id === "TALB");
          const year = tag.frames.find((x) => x.id === "TYER" || x.id === "TDRC");
          const dec = (b?: Uint8Array) => (b && b.length > 1 ? new TextDecoder(b[0] === 3 ? "utf-8" : "latin1").decode(b.subarray(1)).replace(/\0+$/g, "").trim() : "");
          setFields({ title: t.title || f.title || "", artist: t.artist || f.artist || "", album: dec(album?.body), year: dec(year?.body).slice(0, 4) });
        }
      } catch {
        /* keep the row values */
      }
      if (live) setLoaded(true);
    })();
    return () => {
      live = false;
    };
  }, [f, isMp3]);

  const save = async () => {
    setBusy(true);
    try {
      // The Drive row's own title/artist always update (that's what lists show).
      await updateVault(f.id, { title: fields.title || null, artist: fields.artist || null } as never);
      if (isMp3) {
        const url = await vaultUrl(f);
        if (!url) throw new Error("Could not read the file");
        const buf = new Uint8Array(await (await fetch(url)).arrayBuffer());
        const out = replaceId3Text(buf, fields);
        if (out !== buf) {
          await uploadVault(new File([out as BlobPart], f.name, { type: "audio/mpeg" }), cleanFolder(f.folder), undefined, { kind: f.kind ?? undefined, artist: fields.artist || undefined, title: fields.title || undefined });
          await removeVault(f);
        }
        toast("Tags written into the MP3", "success");
      } else {
        toast("Saved — embedded tag editing is MP3-only; other formats keep their file tags untouched", "info");
      }
      onChanged();
      onClose();
    } catch (e) {
      toast((e as Error).message || "Could not save metadata", "error");
    }
    setBusy(false);
  };

  return (
    <Round2Sheet title={`Metadata — ${f.name}`} onClose={onClose}>
      {!isMp3 && <p className="text-xs text-amber-300">This format’s embedded tags can’t be rewritten safely in the browser — title and artist below update the Drive listing only.</p>}
      {(["title", "artist", "album", "year"] as const).map((k) => (
        <label key={k} className="block">
          <span className="mb-1 block text-xs font-bold text-sub uppercase">{k}</span>
          <input className={inputCls} value={fields[k]} onChange={(e) => setFields({ ...fields, [k]: e.target.value })} disabled={!loaded} aria-label={k} maxLength={200} />
        </label>
      ))}
      <button className={primaryBtn} disabled={busy || !loaded} onClick={() => void save()}>
        {busy ? "Saving…" : "Save metadata"}
      </button>
    </Round2Sheet>
  );
}

// ---------------------------------------------------------------- text / markdown editor
function MdPreview({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <div className="space-y-1.5 text-sm">
      {lines.map((ln, i) => {
        const inline = (s: string) =>
          s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, j) =>
            part.startsWith("**") ? (
              <b key={j}>{part.slice(2, -2)}</b>
            ) : part.startsWith("`") ? (
              <code key={j} className="rounded bg-black/40 px-1 font-mono text-xs">{part.slice(1, -1)}</code>
            ) : (
              <span key={j}>{part}</span>
            ),
          );
        if (/^###\s/.test(ln)) return <h4 key={i} className="pt-1 font-bold">{inline(ln.slice(4))}</h4>;
        if (/^##\s/.test(ln)) return <h3 key={i} className="pt-1 text-base font-bold">{inline(ln.slice(3))}</h3>;
        if (/^#\s/.test(ln)) return <h2 key={i} className="pt-1 text-lg font-extrabold">{inline(ln.slice(2))}</h2>;
        if (/^[-*]\s/.test(ln)) return <p key={i} className="pl-4">• {inline(ln.slice(2))}</p>;
        if (!ln.trim()) return <div key={i} className="h-1" />;
        return <p key={i}>{inline(ln)}</p>;
      })}
    </div>
  );
}

export function TextEditSheet({ f, onClose, onChanged }: { f: VaultFile; onClose: () => void; onChanged: () => void }) {
  const isMd = /\.md$/i.test(f.name);
  const [text, setText] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  // Trio (1.84.0): markdown toolbar — wraps/prefixes the current selection.
  const applyMd = (kind: MdKind) => {
    const el = areaRef.current;
    if (text === null || !el) return;
    const r = mdTransform(text, el.selectionStart ?? 0, el.selectionEnd ?? 0, kind);
    setText(r.text);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(r.selStart, r.selEnd);
    });
  };
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const url = await vaultUrl(f);
        if (url && live) setText(await (await fetch(url)).text());
      } catch {
        if (live) setText("");
      }
    })();
    return () => {
      live = false;
    };
  }, [f]);
  const save = async () => {
    if (text === null) return;
    setBusy(true);
    try {
      await uploadVault(new File([text], f.name, { type: f.mime || "text/plain" }), cleanFolder(f.folder), undefined, { kind: f.kind ?? undefined });
      await removeVault(f);
      toast("Saved", "success");
      onChanged();
      onClose();
    } catch (e) {
      toast((e as Error).message || "Could not save", "error");
    }
    setBusy(false);
  };
  return (
    <Round2Sheet title={f.name} onClose={onClose}>
      {isMd && (
        <div className="flex gap-2">
          {(["edit", "preview"] as const).map((m) => (
            <button key={m} onClick={() => setPreview(m === "preview")} className={cn("rounded-full px-3 py-1.5 text-xs font-bold capitalize", (m === "preview") === preview ? "bg-accent text-white" : "bg-hover")}>
              {m}
            </button>
          ))}
        </div>
      )}
      {isMd && !preview && (
        <div className="flex flex-wrap gap-1" role="toolbar" aria-label="Markdown formatting">
          {(
            [
              ["bold", "B"],
              ["italic", "I"],
              ["code", "</>"],
              ["h1", "H1"],
              ["h2", "H2"],
              ["quote", "❝"],
              ["link", "Link"],
              ["list", "• List"],
              ["codeblock", "{ }"],
            ] as [MdKind, string][]
          ).map(([k, label]) => (
            <button key={k} onClick={() => applyMd(k)} className="rounded-full bg-hover px-2.5 py-1 text-xs font-bold hover:bg-menu" aria-label={`Markdown ${k}`}>
              {label}
            </button>
          ))}
        </div>
      )}
      {preview && isMd ? (
        <div className="max-h-[50dvh] overflow-y-auto rounded-xl bg-black/20 p-3">
          <MdPreview text={text ?? ""} />
        </div>
      ) : (
        <textarea ref={areaRef} className={cn(inputCls, "min-h-64 font-mono text-xs")} value={text ?? ""} onChange={(e) => setText(e.target.value)} disabled={text === null} aria-label="File contents" placeholder={text === null ? "Loading…" : ""} />
      )}
      <button className={primaryBtn} disabled={busy || text === null} onClick={() => void save()}>
        {busy ? "Saving…" : "Save"}
      </button>
      <p className="text-[11px] text-faint">Saving replaces the file with the edited copy.</p>
    </Round2Sheet>
  );
}

// ---------------------------------------------------------------- CSV + zip viewers
export function CsvSheet({ f, onClose }: { f: VaultFile; onClose: () => void }) {
  const [rows, setRows] = useState<string[][] | null>(null);
  const [sort, setSort] = useState<{ col: number; dir: 1 | -1 } | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const url = await vaultUrl(f);
        if (url && live) setRows(parseCsv(await (await fetch(url)).text()));
      } catch {
        if (live) setRows([]);
      }
    })();
    return () => {
      live = false;
    };
  }, [f]);
  return (
    <Round2Sheet title={f.name} onClose={onClose}>
      {rows === null ? (
        <p className="text-sm text-sub">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-sub">Nothing readable in this file.</p>
      ) : (
        <div className="max-h-[55dvh] overflow-auto rounded-xl bg-black/20">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 font-bold text-txt">
                {rows[0].map((c, j) => (
                  <th key={j} className="max-w-44 px-2.5 py-1.5">
                    <button
                      className="flex max-w-full items-center gap-1 truncate hover:text-accent"
                      aria-label={`Sort by ${c || `column ${j + 1}`}`}
                      onClick={() => setSort((s) => (s?.col === j ? { col: j, dir: s.dir === 1 ? -1 : 1 } : { col: j, dir: 1 }))}
                    >
                      <span className="truncate">{c}</span>
                      {sort?.col === j && <span aria-hidden>{sort.dir === 1 ? "↑" : "↓"}</span>}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(sort ? sortCsvRows(rows.slice(1), sort.col, sort.dir) : rows.slice(1)).map((r, i) => (
                <tr key={i} className="border-b border-white/5 text-sub">
                  {r.map((c, j) => (
                    <td key={j} className="max-w-44 truncate px-2.5 py-1.5">{c}</td>
                  ))}
                </tr>
              ))}
              {(() => {
                const totals = csvColumnTotals(rows.slice(1));
                if (!totals.some((t) => t !== null)) return null;
                return (
                  <tr className="font-bold text-txt">
                    {totals.map((t, j) => (
                      <td key={j} className="max-w-44 truncate px-2.5 py-1.5">{j === 0 && t === null ? "Total" : t !== null ? (Math.round(t * 100) / 100).toLocaleString() : ""}</td>
                    ))}
                  </tr>
                );
              })()}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-[11px] text-faint">First 200 rows. Tap a column header to sort; totals sum the mostly-numeric columns.</p>
    </Round2Sheet>
  );
}

export function ZipSheet({ f, onClose }: { f: VaultFile; onClose: () => void }) {
  const [entries, setEntries] = useState<ReturnType<typeof parseZipEntries> | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const url = await vaultUrl(f);
        if (url && live) setEntries(parseZipEntries(new Uint8Array(await (await fetch(url)).arrayBuffer())));
      } catch {
        if (live) setEntries([]);
      }
    })();
    return () => {
      live = false;
    };
  }, [f]);
  return (
    <Round2Sheet title={`Inside ${f.name}`} onClose={onClose}>
      {entries === null ? (
        <p className="text-sm text-sub">Reading the archive…</p>
      ) : entries.length === 0 ? (
        <p className="text-sm text-sub">Couldn’t read this archive’s listing (it may be encrypted or not a standard zip).</p>
      ) : (
        <>
          <p className="text-xs text-sub">{entries.length} entries · {fmtBytes(entries.reduce((n, e) => n + e.size, 0))} uncompressed</p>
          <ul className="max-h-[50dvh] space-y-1 overflow-y-auto">
            {entries.map((e, i) => (
              <li key={i} className="flex items-center gap-2 rounded-lg bg-black/20 px-2.5 py-1.5 text-xs">
                <FileText className="size-3.5 shrink-0 text-faint" />
                <span className="min-w-0 flex-1 truncate">{e.name}</span>
                <span className="shrink-0 text-faint">{e.name.endsWith("/") ? "folder" : fmtBytes(e.size)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Round2Sheet>
  );
}

// ---------------------------------------------------------------- image editor
export function ImageEditorSheet({ f, onClose, onChanged }: { f: VaultFile; onClose: () => void; onChanged: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [ready, setReady] = useState(false);
  const [rot, setRot] = useState(0);
  const [flip, setFlip] = useState(false);
  const [bright, setBright] = useState(100);
  const [sat, setSat] = useState(100);
  const [scalePct, setScalePct] = useState(100);
  const [format, setFormat] = useState<"image/png" | "image/jpeg" | "image/webp">("image/jpeg");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void (async () => {
      const url = await vaultUrl(f);
      if (!url) return;
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        if (!live) return;
        imgRef.current = img;
        setReady(true);
      };
      img.src = url;
    })();
    return () => {
      live = false;
    };
  }, [f]);

  useEffect(() => {
    const img = imgRef.current;
    const cv = canvasRef.current;
    if (!img || !cv || !ready) return;
    const swap = rot % 180 !== 0;
    const w = Math.max(1, Math.round((swap ? img.naturalHeight : img.naturalWidth) * (scalePct / 100)));
    const h = Math.max(1, Math.round((swap ? img.naturalWidth : img.naturalHeight) * (scalePct / 100)));
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.filter = `brightness(${bright}%) saturate(${sat}%)`;
    ctx.translate(w / 2, h / 2);
    ctx.rotate((rot * Math.PI) / 180);
    if (flip) ctx.scale(-1, 1);
    const dw = img.naturalWidth * (scalePct / 100);
    const dh = img.naturalHeight * (scalePct / 100);
    ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
  }, [ready, rot, flip, bright, sat, scalePct]);

  const save = async () => {
    const cv = canvasRef.current;
    if (!cv) return;
    setBusy(true);
    try {
      const blob = await new Promise<Blob | null>((res) => cv.toBlob(res, format, 0.92));
      if (!blob) throw new Error("Could not render the image");
      const ext = format === "image/png" ? "png" : format === "image/webp" ? "webp" : "jpg";
      const name = `${f.name.replace(/\.[^.]+$/, "")} (edited).${ext}`;
      await uploadVault(new File([blob], name, { type: format }), cleanFolder(f.folder), undefined, { kind: "artwork" });
      toast("Edited copy saved to Drive", "success");
      onChanged();
      onClose();
    } catch (e) {
      toast((e as Error).message || "Could not save the edited copy", "error");
    }
    setBusy(false);
  };

  return (
    <Round2Sheet title={`Edit image — ${f.name}`} onClose={onClose}>
      <div className="overflow-hidden rounded-2xl bg-black/30">
        <canvas ref={canvasRef} className="max-h-[38dvh] w-full object-contain" aria-label="Edited image preview" />
        {!ready && <p className="p-6 text-center text-sm text-sub">Loading image…</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={quietBtn} onClick={() => setRot((r) => (r + 90) % 360)}>Rotate 90°</button>
        <button className={quietBtn} onClick={() => setFlip((x) => !x)}>Flip horizontal</button>
        {[100, 75, 50, 25].map((s) => (
          <button key={s} onClick={() => setScalePct(s)} className={cn(quietBtn, scalePct === s && "bg-accent text-white")}>{s}%</button>
        ))}
      </div>
      <label className="block text-xs font-bold text-sub">
        BRIGHTNESS {bright}%
        <input type="range" min={40} max={160} value={bright} onChange={(e) => setBright(Number(e.target.value))} className="w-full accent-[#7c5cff]" />
      </label>
      <label className="block text-xs font-bold text-sub">
        SATURATION {sat}%
        <input type="range" min={0} max={200} value={sat} onChange={(e) => setSat(Number(e.target.value))} className="w-full accent-[#7c5cff]" />
      </label>
      <div className="flex items-center gap-2">
        <select value={format} onChange={(e) => setFormat(e.target.value as typeof format)} className="rounded-xl border border-line bg-black/25 px-2 py-2 text-sm" aria-label="Save format">
          <option value="image/jpeg">JPG</option>
          <option value="image/png">PNG</option>
          <option value="image/webp">WebP</option>
        </select>
        <button className={primaryBtn} disabled={busy || !ready} onClick={() => void save()}>
          {busy ? "Saving…" : "Save as copy"}
        </button>
      </div>
      <p className="text-[11px] text-faint">The original is never touched — edits save as a new file. This doubles as the PNG ↔ JPG ↔ WebP converter: pick a format and save.</p>
    </Round2Sheet>
  );
}

// ---------------------------------------------------------------- versions
export function VersionsPanel({ f, files, onChanged }: { f: VaultFile; files: VaultFile[]; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const versions = versionsOf(files, f.id);
  const archive = async () => {
    setBusy(true);
    try {
      const url = await vaultUrl(f);
      if (!url) throw new Error("Could not read the current file");
      const blob = await (await fetch(url)).blob();
      // prune first so we never hold more than the keep count after adding
      for (const old of versionsToPrune(versions)) await removeVault(old);
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      await uploadVault(new File([blob], `${stamp} — ${f.name}`, { type: f.mime || "application/octet-stream" }), versionFolderFor(f.id));
      toast("Current version archived", "success");
      onChanged();
    } catch (e) {
      toast((e as Error).message || "Could not archive this version", "error");
    }
    setBusy(false);
  };
  const restore = async (v: VaultFile) => {
    if (!window.confirm(`Restore the version from ${new Date(v.created_at).toLocaleString()}? The current file is archived first, so nothing is lost.`)) return;
    setBusy(true);
    try {
      await archive();
      const url = await vaultUrl(v);
      if (!url) throw new Error("Could not read that version");
      const blob = await (await fetch(url)).blob();
      await uploadVault(new File([blob], f.name, { type: f.mime || "application/octet-stream" }), cleanFolder(f.folder), undefined, { kind: f.kind ?? undefined, artist: f.artist ?? undefined, title: f.title ?? undefined });
      await removeVault(f);
      toast("Version restored", "success");
      onChanged();
    } catch (e) {
      toast((e as Error).message || "Could not restore that version", "error");
    }
    setBusy(false);
  };
  return (
    <div className="mt-5">
      <div className="flex items-center justify-between">
        <h4 className="flex items-center gap-1.5 text-sm font-bold">
          <History className="size-4" /> Versions
        </h4>
        <button className={quietBtn} disabled={busy} onClick={() => void archive()}>
          {busy ? "Working…" : "Archive current"}
        </button>
      </div>
      <p className="mt-1 text-[11px] text-faint">“Replace” in the upload dialog archives the old copy automatically. Up to 3 versions are kept per file; versions count toward your storage.</p>
      {versions.length === 0 ? (
        <p className="mt-2 text-xs text-sub">No archived versions yet.</p>
      ) : (
        <ul className="mt-2 space-y-1.5">
          {versions.map((v) => (
            <li key={v.id} className="flex items-center gap-2 rounded-xl bg-black/20 px-3 py-2 text-xs">
              <span className="min-w-0 flex-1">
                <b className="block truncate">{new Date(v.created_at).toLocaleString()}</b>
                <span className="text-faint">{fmtBytes(v.bytes)}</span>
              </span>
              <button className="font-bold text-accent" disabled={busy} onClick={() => void restore(v)}>Restore</button>
              <button className="font-bold text-dnd" disabled={busy} onClick={() => void removeVault(v).then(onChanged)}>Delete</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- details extras
export function FileDetailsExtras({ f, shares }: { f: VaultFile; shares: VaultShare[] }) {
  const [meta, setMeta] = useState<{ label: string; value: string }[] | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      const rows: { label: string; value: string }[] = [];
      const kind = playableKind(f.name, f.mime);
      try {
        if (kind === "audio" || kind === "image" || kind === "pdf") {
          const url = await vaultUrl(f);
          if (url) {
            const buf = new Uint8Array(await (await fetch(url)).arrayBuffer());
            if (kind === "audio") {
              const tag = parseId3v2(buf);
              const t = id3TextFrames(tag);
              const frame = (id: string) => {
                const b = tag?.frames.find((x) => x.id === id)?.body;
                return b && b.length > 1 ? new TextDecoder(b[0] === 3 ? "utf-8" : "latin1").decode(b.subarray(1)).replace(/\0+$/g, "").trim() : "";
              };
              if (t.title) rows.push({ label: "ID3 title", value: t.title });
              if (t.artist) rows.push({ label: "ID3 artist", value: t.artist });
              if (frame("TALB")) rows.push({ label: "Album", value: frame("TALB") });
              if (frame("TYER") || frame("TDRC")) rows.push({ label: "Year", value: (frame("TYER") || frame("TDRC")).slice(0, 4) });
              if (frame("TCON")) rows.push({ label: "Genre", value: frame("TCON") });
            } else if (kind === "image") {
              const size = imageSizeFromBytes(buf);
              if (size) rows.push({ label: "Dimensions", value: `${size.w} × ${size.h}` });
              const exif = jpegExifBasics(buf);
              if (exif?.model) rows.push({ label: "Camera", value: [exif.make, exif.model].filter(Boolean).join(" ") });
              if (exif?.date) rows.push({ label: "Photo date", value: exif.date });
            } else {
              const pages = countPdfPages(buf);
              if (pages) rows.push({ label: "PDF pages", value: String(pages) });
            }
          }
        }
      } catch {
        /* details stay basic */
      }
      if (live) setMeta(rows);
    })();
    return () => {
      live = false;
    };
  }, [f]);

  const mine = shares.filter((s) => s.file_id === f.id);
  const views = mine.reduce((n, s) => n + (s.views ?? 0), 0);
  const downloads = mine.reduce((n, s) => n + (s.downloads ?? 0), 0);
  const lastAt = mine.map((s) => s.last_at).filter(Boolean).sort().pop() as string | undefined;

  return (
    <div className="mt-5 space-y-2.5 text-sm">
      {meta === null ? (
        <p className="text-xs text-faint">Reading file metadata…</p>
      ) : (
        meta.map((r) => (
          <div key={r.label} className="flex gap-3">
            <span className="w-20 shrink-0 text-sub">{r.label}</span>
            <span className="min-w-0 flex-1 font-medium break-words">{r.value}</span>
          </div>
        ))
      )}
      {mine.length > 0 && (
        <div className="flex gap-3">
          <span className="w-20 shrink-0 text-sub">Link access</span>
          <span className="min-w-0 flex-1 font-medium">
            {views} views · {downloads} downloads{lastAt ? ` · last ${new Date(lastAt).toLocaleString()}` : ""}
            <span className="block text-[11px] font-normal text-faint">The share system records counters and the last access time — not a per-visit log.</span>
          </span>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- home shelves
export function HomeShelves({ files, pins, onOpen }: { files: VaultFile[]; pins: string[]; onOpen: (f: VaultFile) => void }) {
  const [positions] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("nexus.drive.pos.v1") ?? "{}") as Record<string, number>;
    } catch {
      return {};
    }
  });
  const byId = useMemo(() => new Map(files.map((f) => [f.id, f])), [files]);
  const cont = resumeShelf(files, positions);
  const pinned = pins.map((id) => byId.get(id)).filter((f): f is VaultFile => !!f);
  const recent = [...files].sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at)).slice(0, 12);
  if (!cont.length && !pinned.length && !recent.length) return null;
  const Shelf = ({ title, children }: { title: string; children: React.ReactNode }) => (
    <div>
      <p className="mb-1.5 text-xs font-bold tracking-wide text-sub uppercase">{title}</p>
      <div className="flex gap-2 overflow-x-auto pb-1">{children}</div>
    </div>
  );
  const Chip = ({ f, sub }: { f: VaultFile; sub: string }) => (
    <button onClick={() => onOpen(f)} className="flex w-40 shrink-0 items-center gap-2 rounded-2xl bg-panel p-2 text-left">
      <DriveThumb f={f} className="size-10 shrink-0 rounded-xl" fallback={<span className="grid size-full place-items-center"><FileAudio className="size-4" /></span>} />
      <span className="min-w-0 flex-1">
        <b className="block truncate text-xs">{f.title || f.name}</b>
        <span className="block truncate text-[11px] text-faint">{sub}</span>
      </span>
    </button>
  );
  return (
    <div className="space-y-3">
      {cont.length > 0 && (
        <Shelf title="Continue listening">
          {cont.map(({ f, pct }) => (
            <Chip key={f.id} f={f} sub={`${pct}% played`} />
          ))}
        </Shelf>
      )}
      {pinned.length > 0 && (
        <Shelf title="Pinned">
          {pinned.map((f) => (
            <Chip key={f.id} f={f} sub={fmtBytes(f.bytes)} />
          ))}
        </Shelf>
      )}
      {recent.length > 0 && (
        <Shelf title="Recent">
          {recent.map((f) => (
            <Chip key={f.id} f={f} sub={new Date(f.created_at).toLocaleDateString()} />
          ))}
        </Shelf>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- smart chips + tree
export function SmartChips({ active, onPick }: { active: SmartId | null; onPick: (id: SmartId | null) => void }) {
  return (
    <div className="flex gap-1.5 overflow-x-auto pb-0.5" role="group" aria-label="Smart collections">
      {SMART_COLLECTIONS.map((c) => (
        <button key={c.id} onClick={() => onPick(active === c.id ? null : c.id)} className={cn("shrink-0 rounded-full border px-3 py-1 text-[11px] font-bold whitespace-nowrap", active === c.id ? "border-accent bg-accent/15 text-accent" : "border-line text-sub")}>
          <Sparkles className="mr-1 inline size-3" />
          {c.label}
        </button>
      ))}
    </div>
  );
}

export function FolderTreeNav({ folders, path, onGo }: { folders: string[]; path: string; onGo: (p: string) => void }) {
  const [open, setOpen] = useState<Set<string>>(new Set([""]));
  const tree = useMemo(() => {
    const root = new Map<string, string[]>();
    for (const p of folders) {
      const parent = p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "";
      root.set(parent, [...(root.get(parent) ?? []), p]);
    }
    return root;
  }, [folders]);
  const renderLevel = (parent: string, depth: number): React.ReactNode[] =>
    (tree.get(parent) ?? []).map((p) => (
      <div key={p}>
        <button
          onClick={() => {
            setOpen((s) => new Set(s).add(p));
            onGo(p);
          }}
          className={cn("flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-[13px]", path === p ? "bg-accent/15 font-bold text-accent" : "hover:bg-hover")}
          style={{ paddingLeft: `${8 + depth * 14}px` }}
        >
          <span
            role="button"
            tabIndex={0}
            aria-label={open.has(p) ? "Collapse" : "Expand"}
            onClick={(e) => {
              e.stopPropagation();
              setOpen((s) => {
                const n = new Set(s);
                if (n.has(p)) n.delete(p);
                else n.add(p);
                return n;
              });
            }}
            className="text-faint"
          >
            {(tree.get(p) ?? []).length ? (open.has(p) ? "▾" : "▸") : "·"}
          </span>
          <Folder className="size-3.5 shrink-0" />
          <span className="truncate">{p.split("/").pop()}</span>
        </button>
        {open.has(p) && renderLevel(p, depth + 1)}
      </div>
    ));
  return (
    <nav aria-label="Folder tree" className="w-52 shrink-0 overflow-y-auto pr-1 max-lg:hidden">
      <button onClick={() => onGo("")} className={cn("mb-1 flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-[13px]", path === "" ? "bg-accent/15 font-bold text-accent" : "hover:bg-hover")}>
        <Folder className="size-3.5" /> Drive (root)
      </button>
      {renderLevel("", 0)}
      {!folders.length && <p className="px-2 py-2 text-xs text-faint">No folders yet.</p>}
    </nav>
  );
}

// ---------------------------------------------------------------- more tab: wrapped, timeline, backup, dup merge, share analytics
export function MoreTab({ files, shares, usedBytes, onOpen, onDelete, onChanged }: { files: VaultFile[]; shares: VaultShare[]; usedBytes: number; onOpen: (f: VaultFile) => void; onDelete: (f: VaultFile) => void; onChanged: () => void }) {
  const [snaps] = useState(() => loadUsageSnaps());
  useEffect(() => {
    recordUsageSnap(usedBytes, files.length);
  }, [usedBytes, files.length]);
  const wrapped = useMemo(() => driveWrapped(files, shares), [files, shares]);
  const totals = useMemo(() => shareTotals(shares), [shares]);
  const dups = useMemo(() => duplicateGroups(files), [files]);
  const [backupBusy, setBackupBusy] = useState(false);
  const [reminder, setReminder] = useState(() => {
    try {
      return localStorage.getItem("nexus.drive.backupReminder.v1") === "1";
    } catch {
      return false;
    }
  });
  const maxSnap = Math.max(1, ...snaps.map((s) => s.used));

  const backupToDrive = async () => {
    setBackupBusy(true);
    try {
      const { buildMyDataBlob } = await import("@/lib/exportMyData");
      const { blob, name } = await buildMyDataBlob();
      await uploadVault(new File([blob], name, { type: "application/json" }), "Backups");
      markBackupDone();
      toast("Backup saved to Drive → Backups", "success");
      onChanged();
    } catch {
      toast("Could not build the backup", "error");
    }
    setBackupBusy(false);
  };
  const downloadData = async () => {
    const { exportMyData } = await import("@/lib/exportMyData");
    const r = await exportMyData();
    toast(r.ok ? "Your data download has started" : "Export failed", r.ok ? "success" : "error");
  };
  const resolveDup = async (group: (typeof dups)[number], keep: "newest" | "oldest") => {
    const sorted = [...group.files].sort((a, b) => +new Date(a.created_at) - +new Date(b.created_at));
    const keepFile = keep === "newest" ? sorted[sorted.length - 1]! : sorted[0]!;
    for (const f of group.files) if (f.id !== keepFile.id) onDelete(f);
    toast(`Kept the ${keep} copy of “${group.name}”`, "success");
  };

  return (
    <div className="space-y-3">
      <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-[#7c5cff]/50 via-[#241447]/80 to-black p-5">
        <p className="flex items-center gap-1.5 text-xs font-bold tracking-widest text-white/70 uppercase">
          <Sparkles className="size-3.5" /> Drive Wrapped {wrapped.year}
        </p>
        <p className="mt-2 text-3xl font-extrabold text-white">{wrapped.addedThisYear} files added</p>
        <p className="mt-1 text-sm text-white/75">
          {fmtBytes(wrapped.totalBytes)} stored across {wrapped.totalFiles} files · {wrapped.audioCount} audio tracks
        </p>
        {wrapped.topArtists.length > 0 && (
          <p className="mt-2 text-sm text-white/85">
            Top artists: {wrapped.topArtists.map((a) => `${a.name} (${a.count})`).join(" · ")}
          </p>
        )}
        {wrapped.mostShared && (
          <p className="mt-1 text-sm text-white/85">Most shared: {wrapped.mostShared.name} — {wrapped.mostShared.downloads} downloads</p>
        )}
        <button
          className="mt-3 rounded-full bg-white px-4 py-2 text-xs font-bold text-black"
          onClick={async () => {
            const text = `My Nexus Drive ${wrapped.year}: ${wrapped.addedThisYear} files added, ${fmtBytes(wrapped.totalBytes)} stored${wrapped.topArtists[0] ? `, top artist ${wrapped.topArtists[0].name}` : ""}.`;
            try {
              await navigator.clipboard.writeText(text);
              toast("Wrapped summary copied — paste it anywhere to share", "success");
            } catch {
              toast(text, "info");
            }
          }}
        >
          Copy shareable summary
        </button>
      </section>

      <section className="rounded-3xl bg-panel p-4">
        <h3 className="flex items-center gap-1.5 text-sm font-bold">
          <BarChart3 className="size-4" /> Storage over time
        </h3>
        {snaps.length < 2 ? (
          <p className="mt-1 text-xs text-sub">Your usage is sampled on this device each day you open Drive — the chart builds up from today. No history exists before this feature, and none is invented.</p>
        ) : (
          <div className="mt-3 flex h-24 items-end gap-1" role="img" aria-label="Storage usage over time">
            {snaps.slice(-30).map((s) => (
              <div key={s.day} className="flex min-w-1 flex-1 flex-col items-center gap-1">
                <div className="w-full rounded-t bg-accent/70" style={{ height: `${Math.max(4, (s.used / maxSnap) * 80)}px` }} title={`${s.day}: ${fmtBytes(s.used)}`} />
                <span className="text-[8px] text-faint">{s.day.slice(5)}</span>
              </div>
            ))}
          </div>
        )}
        <p className="mt-2 text-xs text-sub">Now: {fmtBytes(usedBytes)} · {files.length} files</p>
      </section>

      <section className="rounded-3xl bg-panel p-4">
        <h3 className="flex items-center gap-1.5 text-sm font-bold">
          <Archive className="size-4" /> Backup helper
        </h3>
        <p className="mt-1 text-xs text-sub">Exports the same “my data” bundle Settings offers (profile, prefs, saved items, Wump data) — saved straight into a Backups folder here, or downloaded to this device.</p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          <button className={primaryBtn} disabled={backupBusy} onClick={() => void backupToDrive()}>
            {backupBusy ? "Building…" : "Export my Nexus data into Drive"}
          </button>
          <button className={quietBtn} onClick={() => void downloadData()}>
            Download to device
          </button>
        </div>
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={reminder}
            onChange={(e) => {
              setReminder(e.target.checked);
              try {
                localStorage.setItem("nexus.drive.backupReminder.v1", e.target.checked ? "1" : "0");
              } catch {
                /* ignore */
              }
            }}
            className="accent-[#7c5cff]"
          />
          Weekly backup reminder (on this device)
        </label>
        {reminder && <BackupReminderNote />}
      </section>

      <section className="rounded-3xl bg-panel p-4">
        <h3 className="flex items-center gap-1.5 text-sm font-bold">
          <BarChart3 className="size-4" /> Share analytics
        </h3>
        <div className="mt-2 grid grid-cols-4 gap-2 text-center">
          {[
            ["Links", totals.links],
            ["Active", totals.active],
            ["Views", totals.views],
            ["Downloads", totals.downloads],
          ].map(([label, v]) => (
            <div key={label as string} className="rounded-2xl bg-black/20 px-2 py-3">
              <p className="text-lg font-extrabold">{v}</p>
              <p className="text-[11px] text-faint">{label}</p>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-faint">
          Totals from the share system’s real counters{totals.lastAccess ? ` · last access ${new Date(totals.lastAccess).toLocaleString()}` : ""}. Per-day charts aren’t shown — the system doesn’t record per-visit timestamps, so a series would be invented.
        </p>
      </section>

      <section className="rounded-3xl bg-panel p-4">
        <h3 className="flex items-center gap-1.5 text-sm font-bold">
          <Copy className="size-4" /> Duplicate merge assistant
        </h3>
        {dups.length === 0 ? (
          <p className="mt-1 text-xs text-sub">No same-name, same-size duplicates right now.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {dups.map((g) => (
              <li key={g.key} className="rounded-2xl bg-black/20 px-3 py-2.5">
                <p className="truncate text-sm font-bold">{g.name}</p>
                <p className="text-xs text-sub">{g.files.length} copies · {fmtBytes(g.wasted)} reclaimable</p>
                <div className="mt-2 flex gap-2">
                  <button className={quietBtn} onClick={() => void resolveDup(g, "newest")}>Keep newest</button>
                  <button className={quietBtn} onClick={() => void resolveDup(g, "oldest")}>Keep oldest</button>
                  <button className={quietBtn} onClick={() => g.files.forEach(onOpen)}>Review</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function BackupReminderNote() {
  const [due] = useState(() => {
    try {
      const last = Number(localStorage.getItem("nexus.drive.lastBackup.v1") ?? 0);
      return Date.now() - last > 7 * 86400_000;
    } catch {
      return false;
    }
  });
  if (!due) return null;
  return <p className="mt-2 rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-200">It’s been over a week since the last backup saved from this device.</p>;
}

/** Stamp the backup time whenever a backup lands in Drive (called by DriveApp's load path is overkill — the More tab button does it). */
export function markBackupDone() {
  try {
    localStorage.setItem("nexus.drive.lastBackup.v1", String(Date.now()));
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------- folder share bundle
export function FolderShareSheet({ info, files, onClose }: { info: { name: string; path: string }; files: VaultFile[]; onClose: () => void }) {
  const [links, setLinks] = useState<{ name: string; url: string }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const inside = files.filter((f) => cleanFolder(f.folder) === cleanFolder(info.path));
  const create = async () => {
    setBusy(true);
    const { createShare, shareLink } = await import("@/lib/protect");
    const out: { name: string; url: string }[] = [];
    for (const f of inside) {
      try {
        const s = await createShare(f.id, { expiresInHours: 168, maxDownloads: null, password: "", download: true });
        out.push({ name: f.title || f.name, url: shareLink(s) });
      } catch {
        /* skip failures, list what exists */
      }
    }
    setLinks(out);
    setBusy(false);
    if (!out.length) toast("Could not create share links", "error");
  };
  return (
    <Round2Sheet title={`Share folder — ${info.name}`} onClose={onClose}>
      <p className="text-xs text-sub">
        Drive links are per file, so sharing a folder creates one view/download link per file directly inside it ({inside.length} files, subfolders not included), expiring in 7 days. Anyone with a link can open that file until it expires or you revoke it in the Shares tab.
      </p>
      {!links ? (
        <button className={primaryBtn} disabled={busy || !inside.length} onClick={() => void create()}>
          {busy ? "Creating links…" : `Create ${inside.length} links`}
        </button>
      ) : (
        <>
          <ul className="max-h-56 space-y-1 overflow-y-auto">
            {links.map((l) => (
              <li key={l.url} className="rounded-lg bg-black/20 px-2.5 py-1.5 text-xs">
                <b className="block truncate">{l.name}</b>
                <span className="block truncate text-faint">{l.url}</span>
              </li>
            ))}
          </ul>
          <button
            className={primaryBtn}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(links.map((l) => `${l.name}: ${l.url}`).join("\n"));
                toast("All links copied", "success");
              } catch {
                toast("Copy failed — the links are listed above", "error");
              }
            }}
          >
            Copy all links
          </button>
        </>
      )}
    </Round2Sheet>
  );
}

// ---------------------------------------------------------------- request-files (adapted)
export function RequestFilesSheet({ folders, onClose }: { folders: string[]; onClose: () => void }) {
  const [folder, setFolder] = useState(folders[0] ?? "Inbox");
  const [copied, setCopied] = useState(false);
  const text = `Please send me your files in Nexus Drive: open Drive, upload them into the “${folder}” folder, and share the folder with me from its ⋯ menu. (Nexus Drive links are per-account — there is no public upload page, so uploads need a Nexus account.)`;
  return (
    <Round2Sheet title="Request files" onClose={onClose}>
      <p className="text-xs text-sub">
        Honest version: Nexus has no anonymous public-upload page, so a “send me files” link can’t accept uploads from people without an account. This prepares a request you can send to anyone with Nexus — they upload into the folder and share it back.
      </p>
      <select value={folder} onChange={(e) => setFolder(e.target.value)} className="w-full rounded-xl border border-line bg-black/25 px-3 py-2 text-sm" aria-label="Target folder">
        {[...new Set(["Inbox", ...folders])].map((f) => (
          <option key={f} value={f}>{f || "Drive (root)"}</option>
        ))}
      </select>
      <div className="rounded-xl bg-black/20 p-3 text-sm whitespace-pre-wrap">{text}</div>
      <button
        className={primaryBtn}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
          } catch {
            toast("Copy failed — select the text above", "error");
          }
        }}
      >
        {copied ? "Copied" : "Copy request text"}
      </button>
    </Round2Sheet>
  );
}

// ---------------------------------------------------------------- sessions (settings)
export function SessionsSection({ userId }: { userId: string | null }) {
  const [rows, setRows] = useState<{ device_id: string; label: string; kind: string; last_seen: string; platform?: string | null; model?: string | null }[] | null>(null);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    void (async () => {
      const { supabase } = await import("@/lib/supabase");
      const { data } = await supabase.from("nexus_handsets").select("device_id, label, kind, last_seen, platform, model").eq("user_id", userId).order("last_seen", { ascending: false }).limit(20);
      if (live) setRows((data ?? []) as typeof rows);
      // New-device notice (device-local detection, labelled): ids seen for
      // the first time on this device get an Activity entry.
      try {
        const { newDeviceIds } = await import("@/lib/driveMega");
        const knownKey = "nexus.drive.knownDevices.v1";
        const known = JSON.parse(localStorage.getItem(knownKey) ?? "[]") as string[];
        const current = ((data ?? []) as { device_id: string; label: string }[]).map((d) => d.device_id);
        const fresh = newDeviceIds(known, current);
        if (known.length && fresh.length) {
          const { recordLocalActivity } = await import("@/lib/driveActivity");
          for (const id of fresh) {
            const d = ((data ?? []) as { device_id: string; label: string }[]).find((x) => x.device_id === id);
            recordLocalActivity("upload", `New device on your account: ${d?.label || id.slice(0, 8)}`);
          }
          toast("A new device appeared on your account — see Drive settings → Devices", "info");
        }
        localStorage.setItem(knownKey, JSON.stringify(current));
      } catch {
        /* detection is best-effort */
      }
    })();
    return () => {
      live = false;
    };
  }, [userId]);
  if (!userId) return null;
  return (
    <section>
      <h3 className="mb-1.5 flex items-center gap-1.5 text-xs font-bold tracking-wide text-sub uppercase">
        <Clock3 className="size-3.5" /> Devices on your account
      </h3>
      {rows === null ? (
        <p className="text-xs text-faint">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="text-xs text-faint">No device records yet.</p>
      ) : (
        <ul className="space-y-1.5">
          {rows.map((d) => (
            <li key={d.device_id} className="flex items-center gap-2 rounded-xl bg-black/20 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <b className="block truncate">{d.label || d.model || "Device"}</b>
                <span className="block text-[11px] text-faint">
                  {d.kind} · last active {new Date(d.last_seen).toLocaleString()}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1.5 text-[11px] text-faint">Read-only: these are the account’s device records. There is no remote sign-out for them — remove a device from its own Nexus settings.</p>
    </section>
  );
}

// ---------------------------------------------------------------- media action helpers
/** Burn a subtle “Shared via Nexus Drive” watermark into a COPY of an image (original untouched). */
export async function makeWatermarkedCopy(f: VaultFile): Promise<VaultFile> {
  const url = await vaultUrl(f);
  if (!url) throw new Error("Could not read the image");
  const img = await new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.crossOrigin = "anonymous";
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = url;
  });
  const cv = document.createElement("canvas");
  cv.width = img.naturalWidth;
  cv.height = img.naturalHeight;
  const ctx = cv.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.drawImage(img, 0, 0);
  const size = Math.max(14, Math.round(cv.width / 28));
  ctx.font = `700 ${size}px system-ui, sans-serif`;
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.strokeStyle = "rgba(0,0,0,0.35)";
  const label = "Shared via Nexus Drive";
  const w = ctx.measureText(label).width;
  ctx.save();
  ctx.translate(cv.width - w - size, cv.height - size * 1.4);
  ctx.strokeText(label, 0, 0);
  ctx.fillText(label, 0, 0);
  ctx.restore();
  const blob = await new Promise<Blob | null>((res) => cv.toBlob(res, "image/jpeg", 0.92));
  if (!blob) throw new Error("Could not render the watermarked copy");
  const name = `${f.name.replace(/\.[^.]+$/, "")} (shared copy).jpg`;
  return uploadVault(new File([blob], name, { type: "image/jpeg" }), cleanFolder(f.folder), undefined, { kind: "artwork" });
}

/** Extract a video's audio track as a WAV file saved back to Drive (WebAudio decode; ~25 min cap). */
export async function extractAudioToDrive(f: VaultFile): Promise<VaultFile> {
  const url = await vaultUrl(f);
  if (!url) throw new Error("Could not read the video");
  const buf = await (await fetch(url)).arrayBuffer();
  const AC: typeof AudioContext = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AC();
  try {
    const audio = await ctx.decodeAudioData(buf.slice(0));
    if (audio.duration > 25 * 60) throw new Error("That video is over 25 minutes — audio extraction is capped for browser memory");
    const channels: Float32Array[] = [];
    for (let c = 0; c < audio.numberOfChannels; c++) channels.push(audio.getChannelData(c));
    const { encodeWav } = await import("@/lib/driveMega");
    const wav = encodeWav(channels, audio.sampleRate);
    const name = `${f.name.replace(/\.[^.]+$/, "")} (audio).wav`;
    return uploadVault(new File([wav as BlobPart], name, { type: "audio/wav" }), cleanFolder(f.folder));
  } finally {
    void ctx.close().catch(() => {});
  }
}
