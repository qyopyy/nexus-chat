"use client";

import { useState } from "react";
import Link from "next/link";
import { linkWarning } from "@/lib/projectSafety";

export default function Page() {
  const [url, setUrl] = useState("");
  const warning = url.trim() ? linkWarning(url) : null;
  return (
    <main className="min-h-screen bg-[#070b14] px-5 py-10 text-white">
      <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
        <Link href="/project" className="text-xs font-bold tracking-wide text-white/50 uppercase">Nexus Project</Link>
        <h1 className="text-3xl font-black">Link check</h1>
        <p className="text-sm text-white/60">This is a hint on this device. It does not decide that a link is safe.</p>
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" className="rounded-xl bg-black/40 px-3 py-2" />
        <p className="text-sm">{url.trim() ? warning || "No warning for that link." : "Paste a link to check it."}</p>
      </div>
    </main>
  );
}
