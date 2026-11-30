"use client";

import { useRef, useState } from "react";
import { Download, Film } from "lucide-react";
import AppFrame from "./AppFrame";
import { ensureMp4 } from "@/lib/compressMedia";
import { mp4FileName, videoNeedsMp4 } from "@/lib/videoKind";

export default function VideoConvert({ onBack, mobile }: { onBack?: () => void; mobile?: boolean }) {
  const pick = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState("Choose a MOV, HEVC, or MKV video.");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ url: string; name: string } | null>(null);

  const run = async (file: File) => {
    setBusy(true);
    setResult((old) => {
      if (old) URL.revokeObjectURL(old.url);
      return null;
    });
    try {
      const needed = videoNeedsMp4(file.name, file.type);
      setStatus(needed ? "Converting to MP4…" : "Checking whether this file is already MP4…");
      const out = await ensureMp4(file, (label) => setStatus(label));
      if (out === file && needed) {
        setStatus("This browser could not decode that video, so it was not converted.");
        return;
      }
      if (out === file) {
        setStatus("This file is already a normal MP4. Nothing to convert.");
        return;
      }
      const url = URL.createObjectURL(out);
      setResult({ url, name: out.name || mp4FileName(file.name) });
      setStatus(`Ready: ${out.name || mp4FileName(file.name)}`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not convert that video.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppFrame title="Video converter" Icon={Film} onBack={onBack ?? (() => undefined)} mobile={mobile}>
      <div className="mx-auto max-w-lg space-y-4 p-4">
        <p className="text-sm text-sub">Turn MOV and HEVC videos into MP4 on this device. Chat, Drive, Drop, and Cloud do this automatically before an upload. The file stays on this phone until you download it.</p>
        <button type="button" disabled={busy} onClick={() => pick.current?.click()} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-accent py-3 text-sm font-bold text-white disabled:opacity-50">
          <Film className="size-4" /> {busy ? "Working…" : "Choose a video"}
        </button>
        <input ref={pick} type="file" accept="video/*,.mov,.mkv,.m4v,.hevc,.mp4" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void run(file); event.target.value = ""; }} />
        <p className="text-sm text-sub">{status}</p>
        {result && (
          <a href={result.url} download={result.name} className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-bold text-black">
            <Download className="size-4" /> Download {result.name}
          </a>
        )}
      </div>
    </AppFrame>
  );
}
