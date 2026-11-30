/** "New cut", then "New cut 2", so a second tap does not create another identical title. */
export function uniqueCutTitle(titles: string[], base = "New cut") {
  const used = new Set(titles.map((title) => title.trim().toLowerCase()).filter(Boolean));
  if (!used.has(base.toLowerCase())) return base;
  for (let n = 2; n < 100; n++) {
    const name = `${base} ${n}`;
    if (!used.has(name.toLowerCase())) return name;
  }
  return `${base} ${titles.length + 1}`;
}

export function cutListText(rows: { title: string; track_count: number; listen_count: number }[]) {
  if (!rows.length) return "No cuts";
  return rows.map((row) => `${row.title} — ${row.track_count} tracks, ${row.listen_count} listens`).join("\n");
}
