"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { projectExport } from "@/lib/projectExport";

export default function Page() {
  const [text, setText] = useState("");
  useEffect(() => {
    let device = "";
    let steps: string[] = [];
    try { device = localStorage.getItem("nx.project.device") || ""; } catch { device = ""; }
    try { steps = JSON.parse(localStorage.getItem("nx.project.start") || "[]") as string[]; } catch { steps = []; }
    setText(projectExport({ device, steps, accent: "teal" }));
  }, []);
  const download = () => {
    const blob = new Blob([text], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "nexus-project.json";
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <main className="min-h-screen bg-[#070b14] px-5 py-10 text-white">
      <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
        <Link href="/project" className="text-xs font-bold tracking-wide text-white/50 uppercase">Nexus Project</Link>
        <h1 className="text-3xl font-black">Export</h1>
        <pre className="overflow-auto rounded-2xl bg-black/40 p-3 text-xs">{text}</pre>
        <button type="button" onClick={download} className="w-fit rounded-full bg-white px-4 py-2 text-sm font-bold text-black">Download JSON</button>
      </div>
    </main>
  );
}
