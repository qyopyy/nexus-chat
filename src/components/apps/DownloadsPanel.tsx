"use client";

/**
 * Downloads panel (1.61.0) — history of files saved through Nexus on this
 * device (the central saveFile helpers record every save), with totals,
 * re-download for URL-backed items, and a clear button. It is NOT the
 * browser's download list — web pages cannot read that; the copy says so.
 */

import { useState } from "react";
import { Download, ExternalLink, Trash2 } from "lucide-react";
import { clearDownloadHistory, downloadTotals, loadDownloadHistory, type DownloadRecord } from "@/lib/downloadHistory";
import { saveUrl } from "@/lib/saveFile";
import { fmtBytes } from "@/lib/quotaCleanup";
import { toast } from "@/store/app";

export default function DownloadsPanel() {
  const [rows, setRows] = useState<DownloadRecord[]>(() => loadDownloadHistory());
  const totals = downloadTotals(rows);

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 p-4">
      <header>
        <h2 className="flex items-center gap-2 text-lg font-bold text-main"><Download className="size-5" /> Downloads</h2>
        <p className="mt-1 text-sm text-sub">
          Files you saved through Nexus on this device. Nexus cannot see your browser's own download list — only saves made inside the app are recorded here.
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-panel p-3 text-sm text-sub">
        <span><b className="text-main">{totals.count}</b> saves</span>
        <span><b className="text-main">{fmtBytes(totals.bytes)}</b> total{totals.unknownSizes > 0 ? ` (+${totals.unknownSizes} with unknown size)` : ""}</span>
        {rows.length > 0 && (
          <button
            type="button"
            className="ml-auto flex items-center gap-1.5 rounded-lg bg-hover px-2.5 py-1.5 text-xs font-semibold text-main"
            onClick={() => {
              clearDownloadHistory();
              setRows([]);
              toast("Download history cleared", "success");
            }}
          >
            <Trash2 className="size-3.5" /> Clear history
          </button>
        )}
      </div>

      {rows.length === 0 && <p className="rounded-2xl bg-panel p-4 text-sm text-sub">Nothing saved yet. When you download a file from a chat, Drive or a player, it will show up here.</p>}
      <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-panel">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-3 px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-main">{r.name}</p>
              <p className="text-xs text-sub">
                {new Date(r.at).toLocaleString()} · {r.bytes != null ? fmtBytes(r.bytes) : "size unknown"} · {r.result}
              </p>
            </div>
            {r.url && (
              <button
                type="button"
                className="flex shrink-0 items-center gap-1.5 rounded-lg bg-accent px-2.5 py-1.5 text-xs font-semibold text-white"
                onClick={() => void saveUrl(r.url!, r.name)}
              >
                <ExternalLink className="size-3.5" /> Save again
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
