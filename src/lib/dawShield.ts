"use client";

// 999 Studio (1.111.0) — a finished song into Nexus Shield 360: its
// fingerprint is registered, the master is kept in the private vault, and
// the entry is sealed with the server's date. The song's project file goes
// with it as proof: whoever made a song has its tracks. From then on Nexus
// recognises the song and blocks it for everyone else (lib/shield.ts).

import { type DawProject, encodeWav } from "@/lib/daw";
import { encodeAudio, safeFileName } from "@/lib/dawExport";
import { PROJECT_FILE_MIME } from "@/lib/dawProjectFile";
import { type ShieldEntry, planLine, readEntries, withEntry } from "@/lib/dawShieldRules";
import { getMeta, setMeta } from "@/lib/dawStore";
import { errorText, supabase } from "@/lib/supabase";

const KEY = (userId: string) => `shield:${userId}`;

/** What this device knows it put into Shield 360 for a song, newest first, without what has been removed there since. */
export async function shieldEntries(userId: string, songId: string): Promise<ShieldEntry[]> {
  const all = readEntries(await getMeta<unknown>(KEY(userId)));
  const mine = all.filter((e) => e.song === songId);
  if (!mine.length) return [];
  const { data, error } = await supabase
    .from("shield_works")
    .select("id")
    .in(
      "id",
      mine.map((e) => e.work),
    );
  if (error) return mine; // it can't be asked: what is known here stands
  const there = new Set((data ?? []).map((r) => (r as { id: string }).id));
  const gone = mine.filter((e) => !there.has(e.work));
  if (gone.length) await setMeta(KEY(userId), all.filter((e) => !gone.includes(e)));
  return mine.filter((e) => there.has(e.work));
}

/** May this account protect another song? Null when it may, otherwise what to say. */
export async function shieldRoom(userId: string, inApp: boolean): Promise<string | null> {
  const [tier, works] = await Promise.all([supabase.rpc("my_tier"), supabase.from("shield_works").select("id", { count: "exact", head: true }).eq("owner_id", userId)]);
  if (tier.error || works.error) throw new Error("Shield 360 didn’t answer. Check your connection and try again.");
  return planLine(Number(tier.data) || 0, works.count ?? 0, inApp);
}

export interface Protected {
  entry: ShieldEntry;
  /** the project file went with it */
  proof: boolean;
}

/** Register a mix. `projectFile` is made by the caller, because a locked song has to be sealed for it. */
export async function protectSong(o: { userId: string; project: DawProject; artist: string; mix: AudioBuffer; projectFile: Blob | null; onStep: (text: string, share: number | null) => void }): Promise<Protected> {
  const { DOC_MAX, registerWork, sealWork } = await import("@/lib/shield");
  const { decodeLimit } = await import("@/lib/audio");
  const base = safeFileName(o.project.name);
  o.onStep("Making the master…", null);
  // The vault gets the best there is. FLAC is that at two thirds of the size; a song too long to be decoded again in
  // one piece goes as a WAV, which Shield 360 can read bit by bit.
  let master: File;
  const flac = await encodeAudio(o.mix, "flac24", { tags: { TITLE: o.project.name, ARTIST: o.artist, ENCODER: "999 Studio" }, onProgress: (f) => o.onStep("Making the master…", f * 0.2) });
  if (flac.size <= decodeLimit()) master = new File([flac], `${base}.flac`, { type: "audio/flac" });
  else {
    const right = o.mix.numberOfChannels > 1 ? o.mix.getChannelData(1) : o.mix.getChannelData(0);
    master = new File([encodeWav([o.mix.getChannelData(0), right], o.mix.sampleRate, 24) as BlobPart], `${base}.wav`, { type: "audio/wav" });
  }
  const proof = o.projectFile && o.projectFile.size <= DOC_MAX ? new File([o.projectFile], `${base}.999studio`, { type: PROJECT_FILE_MIME }) : null;
  const work = await registerWork(master, { title: o.project.name, artist: o.artist, keepFile: true, owner: o.userId, docs: proof ? [{ file: proof, kind: "proof" }] : [] }, (s) => o.onStep(s.step, 0.2 + s.p * 0.78));
  // The seal is the server's own date over title, artist and the file's fingerprint.
  o.onStep("Sealing it with today’s date…", 0.99);
  const sealed = await sealWork(work.id).catch(() => null);
  const entry: ShieldEntry = { song: o.project.id, work: work.id, version: o.project.updatedAt, at: sealed ? Date.parse(sealed.sealed_at) || Date.now() : Date.now(), sealed: !!sealed };
  await setMeta(KEY(o.userId), withEntry(readEntries(await getMeta<unknown>(KEY(o.userId))), entry));
  return { entry, proof: !!proof };
}

export const shieldError = (e: unknown): string => {
  const text = e instanceof Error && e.message ? e.message : errorText(e);
  if (/enough music/i.test(text)) return "There isn’t enough sound in this song yet for Shield 360 to recognise it later. It needs a few seconds of music.";
  return text || "Shield 360 didn’t take the song. Try again.";
};
