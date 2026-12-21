"use client";

import { useMemo, useState } from "react";
import { ClipboardList, Filter, MailPlus } from "lucide-react";
import type { ActivityDay, Report } from "@/lib/adminTools";
import type { AdminAction } from "@/lib/types";
import {
  DEFAULT_FILTER_WORDS, WELCOME_TEMPLATES, moderationDigest, renderWelcome, testWordFilter,
  welcomeCheck, type FilterWord,
} from "@/lib/nightlyAdmin";

/**
 * Nightly Dec 22 admin tools — moderation digest, welcome DM builder and the
 * word-filter sandbox. Rendered inside AdminOps (rank >= 2 there); the digest
 * is read-only and derived from the same data as the rest of Ops.
 */
export default function AdminNightly({ reports, audit }: { rank: number; stats: Record<string, number> | null; days: ActivityDay[]; reports: Report[]; audit: AdminAction[] }) {
  const section = "rounded-2xl border border-line bg-side p-4";
  const head = (icon: React.ReactNode, title: string, sub: string) => (
    <div className="mb-3">
      <div className="flex items-center gap-2">{icon}<h3 className="font-semibold">{title}</h3></div>
      <p className="mt-0.5 text-sm text-sub">{sub}</p>
    </div>
  );

  const digest = useMemo(() => {
    const now = Date.now();
    const oldest = reports.length ? Math.max(...reports.map((r) => (now - new Date(r.created_at).getTime()) / 3_600_000)) : 0;
    const todayKey = new Date().toDateString();
    const todays = audit.filter((a) => new Date(a.created_at).toDateString() === todayKey);
    const byKind: Record<string, number> = {};
    for (const a of todays) byKind[a.action] = (byKind[a.action] ?? 0) + 1;
    const reasons: Record<string, number> = {};
    for (const r of reports) reasons[r.reason] = (reasons[r.reason] ?? 0) + 1;
    return moderationDigest({
      openReports: reports.length,
      oldestReportHours: Math.round(oldest),
      actionsToday: todays.length,
      actionsByKind: byKind,
      topReasons: Object.entries(reasons).map(([reason, count]) => ({ reason, count })),
      slaBreaches: reports.filter((r) => now - new Date(r.created_at).getTime() > 24 * 3_600_000).length,
      activeStaff: new Set(todays.map((a) => a.actor_id)).size,
    }, new Date().toLocaleDateString());
  }, [reports, audit]);

  const [copied, setCopied] = useState(false);
  const copyDigest = async () => {
    try { await navigator.clipboard.writeText(digest.text); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard unavailable */ }
  };

  // Welcome DM builder
  const [tplId, setTplId] = useState(WELCOME_TEMPLATES[0].id);
  const [body, setBody] = useState(WELCOME_TEMPLATES[0].body);
  const [name, setName] = useState("new member");
  const [server, setServer] = useState("Nexus Chat");
  const rendered = renderWelcome(body, { name, server });
  const check = welcomeCheck(rendered);

  // Word-filter sandbox
  const [sample, setSample] = useState("This drop is amazing — no spamword here, grab the freemoney now!");
  const [words, setWords] = useState<FilterWord[]>(DEFAULT_FILTER_WORDS);
  const [newWord, setNewWord] = useState("");
  const result = useMemo(() => testWordFilter(sample, words), [sample, words]);

  return (
    <div className="space-y-5">
      <section className={section}>
        {head(<ClipboardList className="size-4 text-sub" />, "Moderation digest", "A copy-ready summary of the queue right now — headline, reasons, actions today and SLA breaches.")}
        <p className="font-bold">{digest.headline}</p>
        <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap rounded-xl bg-rail px-3 py-2.5 text-sm">{digest.text}</pre>
        <button type="button" onClick={copyDigest} className="mt-3 rounded-lg bg-hover px-3 py-1.5 text-xs font-semibold">{copied ? "Copied ✓" : "Copy digest"}</button>
      </section>

      <section className={section}>
        {head(<MailPlus className="size-4 text-sub" />, "Welcome DM builder", "Draft the DM new members get. Variables: {name} {server} {rules} {channels} — preview renders them live.")}
        <div className="mb-2 flex flex-wrap gap-2">
          {WELCOME_TEMPLATES.map((t) => (
            <button key={t.id} type="button" className="rounded-lg bg-hover px-3 py-1.5 text-xs font-semibold"
              onClick={() => { setTplId(t.id); setBody(t.body); }}>{t.name}{tplId === t.id ? " ✓" : ""}</button>
          ))}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="block"><span className="mb-1 block text-xs font-semibold tracking-wide text-sub uppercase">Member name</span>
            <input className="w-full rounded-xl bg-rail px-3 py-2.5" value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className="block"><span className="mb-1 block text-xs font-semibold tracking-wide text-sub uppercase">Server</span>
            <input className="w-full rounded-xl bg-rail px-3 py-2.5" value={server} onChange={(e) => setServer(e.target.value)} /></label>
        </div>
        <textarea className="mt-2 w-full rounded-xl bg-rail px-3 py-2.5" rows={4} value={body} onChange={(e) => setBody(e.target.value)} aria-label="Welcome DM template" />
        <div className="mt-2 rounded-xl bg-rail px-3 py-2.5 text-sm whitespace-pre-wrap">{rendered}</div>
        {check.warnings.length > 0
          ? <p className="mt-2 text-sm text-amber-400">⚠️ {check.warnings.join(" · ")}</p>
          : <p className="mt-2 text-sm text-emerald-400">✓ Ready to use ({rendered.length}/1000 chars)</p>}
      </section>

      <section className={section}>
        {head(<Filter className="size-4 text-sub" />, "Word-filter sandbox", "Test text against the filter list before it goes live. Sample words are neutral stand-ins — swap in your real list to test it. Nothing here changes the live filter.")}
        <textarea className="w-full rounded-xl bg-rail px-3 py-2.5" rows={3} value={sample} onChange={(e) => setSample(e.target.value)} aria-label="Sample text" />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {words.map((w) => (
            <button key={w.word} type="button" title="Click to remove"
              onClick={() => setWords(words.filter((x) => x.word !== w.word))}
              className={`rounded-full px-2.5 py-1 text-xs font-bold ${w.severity === "high" ? "bg-red-500/20 text-red-300" : "bg-amber-500/20 text-amber-300"}`}>
              {w.word} · {w.severity} ✕
            </button>
          ))}
          <input className="w-36 rounded-lg bg-rail px-2.5 py-1.5 text-sm" value={newWord} placeholder="Add word…" aria-label="Add filter word"
            onChange={(e) => setNewWord(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && newWord.trim()) { setWords([...words, { word: newWord.trim().toLowerCase(), severity: "low" }]); setNewWord(""); } }} />
        </div>
        <p className="mt-3 text-sm">
          Verdict: <b>{result.verdict === "block" ? "🔴 Block" : result.verdict === "review" ? "🟡 Review" : "🟢 Clean"}</b>
          {result.hits.length > 0 && <span className="text-sub"> · {result.hits.length} hit{result.hits.length > 1 ? "s" : ""}</span>}
        </p>
        <p className="mt-1 rounded-xl bg-rail px-3 py-2.5 text-sm break-words">{result.masked}</p>
      </section>
    </div>
  );
}
