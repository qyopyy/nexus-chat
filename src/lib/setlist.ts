/** Gig Setlist Builder — pure helpers. Songs live on-device via useStored. */
export type SetSong = { id: string; title: string; minutes: number; bpm?: number; musicalKey?: string; energy: 1 | 2 | 3 | 4 | 5 };

export function setlistStats(songs: SetSong[], slotMinutes: number) {
  const total = songs.reduce((s, x) => s + (x.minutes || 0), 0);
  const avgEnergy = songs.length ? Math.round((songs.reduce((s, x) => s + x.energy, 0) / songs.length) * 10) / 10 : 0;
  const warnings: string[] = [];
  if (slotMinutes > 0 && total > slotMinutes) warnings.push(`Over the slot by ${Math.round((total - slotMinutes) * 10) / 10} min — cut or shorten a song.`);
  if (slotMinutes > 0 && total > 0 && total < slotMinutes * 0.7) warnings.push("Set is well under the slot — add songs or plan talk breaks.");
  for (let i = 1; i < songs.length; i++) {
    if (Math.abs(songs[i].energy - songs[i - 1].energy) >= 3)
      warnings.push(`Energy cliff between “${songs[i - 1].title}” and “${songs[i].title}” — consider a bridge song.`);
    const a = songs[i - 1].bpm, b = songs[i].bpm;
    if (a && b && Math.abs(a - b) > 35) warnings.push(`Tempo jump ${a} → ${b} BPM at “${songs[i].title}”.`);
  }
  if (songs.length >= 3 && songs[songs.length - 1].energy < songs[0].energy)
    warnings.push("Closer is lower-energy than the opener — end bigger than you started.");
  return { total: Math.round(total * 10) / 10, count: songs.length, avgEnergy, overBy: Math.max(0, Math.round((total - slotMinutes) * 10) / 10), warnings };
}
export function moveSong(songs: SetSong[], id: string, dir: -1 | 1): SetSong[] {
  const i = songs.findIndex((s) => s.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= songs.length) return songs;
  const next = [...songs];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}
export function setlistText(name: string, songs: SetSong[], slotMinutes: number) {
  const stats = setlistStats(songs, slotMinutes);
  let clock = 0;
  const rows = songs.map((s, i) => {
    const at = `${Math.floor(clock)}:${String(Math.round((clock % 1) * 60)).padStart(2, "0")}`;
    clock += s.minutes || 0;
    return `${i + 1}. ${s.title} (${at})${s.bpm ? ` · ${s.bpm} BPM` : ""}${s.musicalKey ? ` · ${s.musicalKey}` : ""} · energy ${"▮".repeat(s.energy)}`;
  });
  return [`${name || "Setlist"} — ${stats.count} songs, ${stats.total} min${slotMinutes ? ` / ${slotMinutes} min slot` : ""}`, ...rows].join("\n");
}
