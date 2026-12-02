"use client";

import { useState } from "react";
import Link from "next/link";
import type { DefendReport } from "@/lib/nexusDefend";
import { scanLink, watchAdd, type GuardVerdict } from "@/lib/guard";
import { linkReady, malwareDownloadHint } from "@/lib/trackWatch";
import { useApp, toast } from "@/store/app";

export default function NexusDefendPage() {
  const userId = useApp((s) => s.userId);
  const [report, setReport] = useState<DefendReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const [hint, setHint] = useState<string | null>(null);
  const [verdict, setVerdict] = useState<GuardVerdict | null>(null);

  return (
    <div className="h-full overflow-y-auto bg-[#070709] text-[#f4f1ea]">
      <main className="mx-auto max-w-xl px-5 py-10">
        <p className="text-[11px] font-semibold tracking-[0.28em] text-[#7ee0c6] uppercase">Nexus Defender</p>
        <h1 className="mt-2 font-serif text-4xl">Check a file or an APK</h1>
        <p className="mt-3 text-sm text-[#a39e96]">
          A file check looks at the package structure and is not saved. A pasted link is checked against malware and phishing filters. Sign in on Guard if you want that link rechecked every 3 hours.
        </p>
        <form
          className="mt-6 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const local = malwareDownloadHint(link);
            setHint(local);
            setVerdict(null);
            if (!linkReady(link)) return;
            setBusy(true);
            setError(null);
            void scanLink(link.trim())
              .then(setVerdict)
              .catch(() => setError("The link scan did not finish."))
              .finally(() => setBusy(false));
          }}
        >
          <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" className="min-w-0 flex-1 rounded-xl bg-white/10 px-3 py-2 text-sm outline-none" aria-label="Link to check" />
          <button type="submit" disabled={busy || !link.trim()} className="rounded-xl bg-[#7ee0c6] px-4 text-sm font-bold text-black disabled:opacity-40">Scan link</button>
        </form>
        {hint && <p className="mt-3 text-sm text-[#f0d48a]">{hint}</p>}
        {verdict && (
          <div className="mt-3 rounded-xl bg-white/5 px-3 py-2 text-sm">
            <div className="font-bold">{verdict.verdict} — {verdict.host}</div>
            <ul className="mt-2 space-y-1 text-[#a39e96]">
              {verdict.reasons.slice(0, 4).map((reason, i) => <li key={i}>{reason.text}</li>)}
            </ul>
            {userId && (
              <button
                type="button"
                className="mt-3 rounded-full bg-white/10 px-3 py-1 text-xs font-bold"
                onClick={() => void watchAdd(verdict, userId).then(() => toast("Watching this link. Guard rechecks it every 3 hours.", "success")).catch((err) => toast((err as Error).message, "error"))}
              >
                Watch 24/7
              </button>
            )}
          </div>
        )}
        <label className="mt-6 block rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-6 text-center text-sm">
          Choose a file
          <input
            type="file"
            className="mt-3 block w-full text-sm"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              setBusy(true);
              setError(null);
              const body = new FormData();
              body.set("file", file);
              void fetch("/api/malware/defend", { method: "POST", body })
                .then(async (res) => {
                  const data = (await res.json()) as DefendReport;
                  setReport(data);
                })
                .catch(() => setError("The scan did not finish."))
                .finally(() => setBusy(false));
            }}
          />
        </label>
        {busy && <p className="mt-4 text-sm text-[#a39e96]">Scanning…</p>}
        {error && <p className="mt-4 text-sm text-[#e07a5f]">{error}</p>}
        <p className="mt-4 text-sm text-[#a39e96]"><Link href="/guard" className="font-bold text-[#7ee0c6]">Open Guard</Link> to paste a Spotify track and keep it on the watchlist.</p>
        {report && (
          <ul className="mt-6 space-y-2">
            {report.findings.map((item, i) => (
              <li key={i} className={`rounded-xl px-3 py-2 text-sm ${item.level === "block" ? "bg-[#3a1512] text-[#ffb4a8]" : item.level === "warn" ? "bg-[#2a2412] text-[#f0d48a]" : "bg-[#10241c] text-[#b7f0dc]"}`}>
                {item.level === "ok" ? "Clear" : item.level === "warn" ? "Review" : "Blocked"} — {item.detail}
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
