"use client";

import { useEffect, useState } from "react";
import { sectionReport } from "@/lib/linkSections";

const KEY = "nx.link.sections";

export default function SectionCard({ links }: { links: { url: string; label?: string | null; start?: string | null; end?: string | null }[] }) {
  const [sections, setSections] = useState<Record<string, string>>({});
  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") as unknown;
      if (raw && typeof raw === "object") setSections(raw as Record<string, string>);
    } catch { /* ignore */ }
  }, []);
  const save = (next: Record<string, string>) => {
    setSections(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode */ }
  };
  const report = sectionReport(links.map((link) => ({ ...link, section: sections[link.url] ?? "" })));
  if (!links.length) return null;
  return (
    <section className="mb-3 rounded-xl bg-black/25 px-3 py-2 text-sm">
      <h3 className="font-semibold text-white/80">Sections</h3>
      <p className="mt-1 text-xs text-white/50">Group buttons on this device. The public page is unchanged.</p>
      <ul className="mt-2 space-y-1 text-xs text-white/70">
        {report.sections.map((row) => <li key={row.name}>{row.name}: {row.count}</li>)}
        <li>{report.windows.filter((row) => row.state === "later").length} scheduled ahead, {report.windows.filter((row) => row.state === "ended").length} ended, {report.windows.filter((row) => row.state === "bad").length} with a broken window.</li>
      </ul>
      <ul className="mt-2 space-y-1">
        {links.slice(0, 8).map((link) => (
          <li key={link.url} className="flex gap-2 text-xs">
            <span className="min-w-0 flex-1 truncate text-white/70">{link.label || link.url}</span>
            <input
              value={sections[link.url] ?? ""}
              onChange={(event) => save({ ...sections, [link.url]: event.target.value })}
              placeholder="Section"
              className="w-24 rounded bg-black/40 px-1"
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
