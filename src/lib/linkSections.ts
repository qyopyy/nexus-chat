/** Sections and schedules for buttons that are already on the page. */

export type SectionLink = {
  label?: string | null;
  url: string;
  section?: string | null;
  start?: string | null;
  end?: string | null;
};

export function sectionReport(links: SectionLink[], now = Date.now()) {
  const groups = new Map<string, SectionLink[]>();
  const windows: { label: string; start: string | null; end: string | null; state: "live" | "later" | "ended" | "open" | "bad" }[] = [];
  for (const link of links) {
    const section = link.section?.trim() || "Ungrouped";
    groups.set(section, [...(groups.get(section) ?? []), link]);
    const start = link.start ? Date.parse(link.start) : NaN;
    const end = link.end ? Date.parse(link.end) : NaN;
    const label = link.label?.trim() || link.url || "Button";
    if ((link.start && !Number.isFinite(start)) || (link.end && !Number.isFinite(end)) || (Number.isFinite(start) && Number.isFinite(end) && end < start)) {
      windows.push({ label, start: link.start ?? null, end: link.end ?? null, state: "bad" });
    } else if (!link.start && !link.end) windows.push({ label, start: null, end: null, state: "open" });
    else if (Number.isFinite(end) && end < now) windows.push({ label, start: link.start ?? null, end: link.end ?? null, state: "ended" });
    else if (Number.isFinite(start) && start > now) windows.push({ label, start: link.start ?? null, end: link.end ?? null, state: "later" });
    else windows.push({ label, start: link.start ?? null, end: link.end ?? null, state: "live" });
  }
  return {
    sections: [...groups.entries()].map(([name, rows]) => ({ name, count: rows.length })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    windows,
  };
}
