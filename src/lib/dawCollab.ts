// 999 Studio — working on one song together (2.0). No Supabase and no DOM
// in here: the merge and the session loop are unit tested with a fake cloud
// and fake studios. dawShare.ts plugs Supabase in, DawStudio the editor.
//
// How it works:
//   - A shared song has ONE copy, the owner's row in the cloud. Everyone who
//     has it open asks every couple of seconds what version the cloud holds
//     and who else is there (CollabCloud.beat).
//   - When the cloud moved on, the newer document is merged into what is on
//     screen (merge3): what the other person changed arrives, what I changed
//     since stays. Tracks, regions, notes, automation points and lyric lines
//     merge by identity, so two people working on different parts of a song
//     never collide.
//   - Saving is compare-and-swap: "write this if the cloud is still at the
//     version I merged against". If someone got in first, merge again and
//     retry. No write is ever based on a stale copy, so nothing is lost.
//   - Where both changed the very same thing (the same knob, the same note),
//     the person who is saving wins that one value.
//   - The loop range, the metronome, the count-in and which automation lane
//     is open are each person's own: they are never pushed onto the others.
//
// The same merge runs undo and redo (see undoMerge): taking one of my steps
// back must not take back what somebody else did in the meantime.

import { type AutoPoint, type DawNote, type DawProject, type DawRegion, type DawTrack, AUTO_PARAMS, contentEndStep, fitLength, songSteps } from "./daw.ts";

/** Structural equality. Key order and undefined values don't count: a document that went through the database comes back with its keys reordered. */
export function eq(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  const arr = Array.isArray(a);
  if (arr !== Array.isArray(b)) return false;
  if (arr) {
    const x = a as unknown[];
    const y = b as unknown[];
    if (x.length !== y.length) return false;
    for (let i = 0; i < x.length; i++) if (!eq(x[i], y[i])) return false;
    return true;
  }
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  let n = 0;
  for (const k in x) {
    if (x[k] === undefined) continue;
    n += 1;
    if (!eq(x[k], y[k])) return false;
  }
  for (const k in y) if (y[k] !== undefined) n -= 1;
  return n === 0;
}

/** One value, three versions: my change wins, otherwise whatever they have. */
function pick<T>(base: T | undefined, mine: T, theirs: T): T {
  return eq(mine, base) ? theirs : mine;
}

/** Merge two flat objects key by key. */
function mergeKeys<T extends object>(base: T | undefined, mine: T, theirs: T, skip: readonly string[] = []): T {
  if (mine === theirs) return mine;
  const out: Record<string, unknown> = {};
  const b = (base ?? {}) as Record<string, unknown>;
  const m = mine as Record<string, unknown>;
  const t = theirs as Record<string, unknown>;
  for (const k of new Set([...Object.keys(m), ...Object.keys(t)])) {
    if (skip.includes(k)) continue;
    const v = pick(b[k], m[k], t[k]);
    if (v !== undefined) out[k] = v;
  }
  return out as T;
}

/** Reuse an existing array when the merge came out as exactly that array (keeps React and the engine from redoing work). */
function reuse<T>(out: T[], ...candidates: readonly (readonly T[])[]): T[] {
  for (const c of candidates) {
    if (c.length === out.length && c.every((x, i) => x === out[i])) return c as T[];
  }
  return out;
}

/**
 * Merge two lists of things with ids. Added on either side: kept. Removed on
 * one side: gone, unless the other side changed it since (work beats a
 * delete). In both: merged by `both`. The order follows whoever rearranged.
 */
function mergeById<T extends { id: string }>(
  base: readonly T[],
  mine: readonly T[],
  theirs: readonly T[],
  both: (b: T | undefined, m: T, t: T) => T,
  unchanged: (x: T, b: T) => boolean = eq,
): T[] {
  if (mine === theirs) return mine as T[];
  const B = new Map(base.map((x) => [x.id, x]));
  const M = new Map(mine.map((x) => [x.id, x]));
  const T = new Map(theirs.map((x) => [x.id, x]));
  const common = (list: readonly T[]) => list.filter((x) => M.has(x.id) && T.has(x.id) && B.has(x.id)).map((x) => x.id);
  const baseOrder = common(base);
  const iReordered = !eq(common(mine), baseOrder) && eq(common(theirs), baseOrder);
  const first = iReordered ? mine : theirs;
  const second = iReordered ? theirs : mine;
  const order: string[] = first.map((x) => x.id);
  const inFirst = new Set(order);
  const placed = new Set(order);
  // What only the other side has keeps its place: at the end if it was at the end there,
  // otherwise right after the neighbour it followed.
  second.forEach((x, i) => {
    if (placed.has(x.id)) return;
    let at = order.length;
    if (second.slice(i + 1).some((y) => inFirst.has(y.id))) {
      at = 0;
      for (let j = i - 1; j >= 0; j--) {
        const k = order.indexOf(second[j].id);
        if (k >= 0) {
          at = k + 1;
          break;
        }
      }
    }
    order.splice(at, 0, x.id);
    placed.add(x.id);
  });
  const out: T[] = [];
  for (const id of order) {
    const b = B.get(id);
    const m = M.get(id);
    const t = T.get(id);
    if (m && t) out.push(m === t ? m : both(b, m, t));
    else if (m) {
      if (!b || !unchanged(m, b)) out.push(m); // mine alone: new, or they removed it while I was changing it
    } else if (t) {
      if (!b || !unchanged(t, b)) out.push(t);
    }
  }
  return reuse(out, mine, theirs);
}

// -- lyrics: a three-way merge of lines -----------------------------------------

/** For each line of `a`, the index of the line of `b` it matches in a longest common subsequence (-1: none). */
function lcsMatch(a: readonly string[], b: readonly string[]): number[] {
  const n = a.length;
  const m = b.length;
  const w = m + 1;
  const table = new Uint16Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i * w + j] = a[i] === b[j] ? table[(i + 1) * w + j + 1] + 1 : Math.max(table[(i + 1) * w + j], table[i * w + j + 1]);
    }
  }
  const match = new Array<number>(n).fill(-1);
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      match[i] = j;
      i += 1;
      j += 1;
    } else if (table[(i + 1) * w + j] >= table[i * w + j + 1]) i += 1;
    else j += 1;
  }
  return match;
}

/**
 * Merge two edits of the same text, line by line. A line survives when both
 * sides kept it; lines either side wrote are all there, in place (mine first
 * where both wrote at the same spot). So two people writing different lines
 * at once lose nothing, and a line both rewrote shows both versions.
 */
export function mergeText(base: string, mine: string, theirs: string): string {
  if (mine === theirs || theirs === base) return mine;
  if (mine === base) return theirs;
  const B = base.split("\n");
  const M = mine.split("\n");
  const T = theirs.split("\n");
  if (B.length > 4000 || M.length > 4000 || T.length > 4000) return mine;
  /** Which base lines a side kept, and the lines it wrote in each gap between them. */
  const side = (S: string[]) => {
    const match = lcsMatch(B, S);
    const written: string[][] = Array.from({ length: B.length + 1 }, () => []);
    let gap = 0;
    let s = 0;
    for (let i = 0; i < B.length; i++) {
      if (match[i] < 0) continue;
      while (s < match[i]) written[gap].push(S[s++]);
      s = match[i] + 1;
      gap = i + 1;
    }
    while (s < S.length) written[gap].push(S[s++]);
    return { match, written };
  };
  const m = side(M);
  const t = side(T);
  const out: string[] = [];
  for (let i = 0; i <= B.length; i++) {
    out.push(...m.written[i]);
    if (!eq(m.written[i], t.written[i])) out.push(...t.written[i]);
    if (i < B.length && m.match[i] >= 0 && t.match[i] >= 0) out.push(B[i]);
  }
  return out.join("\n");
}

// -- the song -----------------------------------------------------------------

/** A track's own settings, without what moves separately (regions) or is personal (the open lane). */
const bare = (t: DawTrack): DawTrack => ({ ...t, regions: [], autoLane: "" });
const sameTrack = (x: DawTrack, y: DawTrack) => eq({ ...x, autoLane: "" }, { ...y, autoLane: "" });

function mergeAuto(b: DawTrack["auto"] | undefined, m: DawTrack["auto"], t: DawTrack["auto"]): DawTrack["auto"] {
  if (m === t || eq(m, t)) return m;
  const out: DawTrack["auto"] = {};
  for (const { id } of AUTO_PARAMS) {
    const points = mergeById<AutoPoint>(b?.[id] ?? [], m?.[id] ?? [], t?.[id] ?? [], (pb, pm, pt) => mergeKeys(pb, pm, pt));
    if (points.length) out[id] = [...points].sort((x, y) => x.step - y.step);
  }
  return out;
}

/** @param own true: the open lane is personal and stays mine; false (undo): it merges like everything else */
function mergeTrack(b: DawTrack | undefined, m: DawTrack, t: DawTrack, own: boolean): DawTrack {
  const lane = own ? m.autoLane : pick(b?.autoLane, m.autoLane, t.autoLane);
  const withLane = (x: DawTrack) => (x.autoLane === lane ? x : { ...x, autoLane: lane });
  const bm = bare(m);
  const bt = bare(t);
  if (eq(bm, bt)) return withLane(m);
  const bb = b ? bare(b) : undefined;
  if (bb && eq(bm, bb)) return withLane(t);
  if (bb && eq(bt, bb)) return withLane(m);
  const merged = mergeKeys(bb, bm, bt, ["fx", "knobs", "auto", "regions", "autoLane"]);
  return {
    ...merged,
    fx: mergeKeys(b?.fx, m.fx, t.fx),
    knobs: mergeKeys(b?.knobs, m.knobs, t.knobs),
    auto: mergeAuto(b?.auto, m.auto ?? {}, t.auto ?? {}),
    autoLane: lane,
    regions: m.regions,
  };
}

function mergeRegion(b: DawRegion | undefined, m: DawRegion, t: DawRegion): DawRegion {
  if (eq(m, t)) return m;
  if (b && eq(m, b)) return t;
  if (b && eq(t, b)) return m;
  if (m.type !== t.type) return m;
  if (m.type === "midi" && t.type === "midi") {
    const bn = b && b.type === "midi" ? b.notes : [];
    const notes = mergeById<DawNote>(bn, m.notes, t.notes, (nb, nm, nt) => (eq(nm, nt) ? nm : mergeKeys(nb, nm, nt)));
    return { ...mergeKeys(b && b.type === "midi" ? b : undefined, m, t, ["notes"]), notes };
  }
  return mergeKeys(b, m, t);
}

interface Placed {
  id: string;
  trackId: string;
  region: DawRegion;
}

/** Every region with the track it sits on. Regions merge on their own because one can be dragged to another track. */
const placed = (p: DawProject): Placed[] => p.tracks.flatMap((t) => t.regions.map((region) => ({ id: region.id, trackId: t.id, region })));
const fits = (t: DawTrack | undefined, r: DawRegion): t is DawTrack => !!t && (t.kind === "audio") === (r.type === "audio");

/**
 * Three-way merge of a song. `base` is the last version both sides had,
 * `mine` what is on this screen, `theirs` the other version. Parts neither
 * side touched come back as the very same objects.
 * @param own true (working together): my loop, metronome, count-in and open lanes stay mine whatever the other version says;
 *            false (undo): they merge like everything else
 */
export function merge3(base: DawProject, mine: DawProject, theirs: DawProject, own = true): DawProject {
  if (mine === theirs) return mine;
  const B = new Map(base.tracks.map((t) => [t.id, t]));
  const M = new Map(mine.tracks.map((t) => [t.id, t]));
  const T = new Map(theirs.tracks.map((t) => [t.id, t]));
  const tracks = mergeById<DawTrack>(base.tracks, mine.tracks, theirs.tracks, (b, m, t) => mergeTrack(b, m, t, own), sameTrack);

  const flatBase = placed(base);
  const flatMine = placed(mine);
  const flatTheirs = placed(theirs);
  const merged = mergeById<Placed>(flatBase, flatMine, flatTheirs, (b, m, t) => ({
    id: m.id,
    trackId: pick(b?.trackId, m.trackId, t.trackId),
    region: mergeRegion(b?.region, m.region, t.region),
  }));
  // A track one side removed while the other was still working in it stays whole: bring back its untouched regions too.
  const have = new Set(merged.map((r) => r.id));
  const revived: DawTrack[] = [];
  for (const t of tracks) {
    const source = !T.has(t.id) && B.has(t.id) ? M.get(t.id) : !M.has(t.id) && B.has(t.id) ? T.get(t.id) : undefined;
    if (!source) continue;
    revived.push(source);
    for (const region of source.regions) {
      if (have.has(region.id)) continue;
      merged.push({ id: region.id, trackId: t.id, region });
      have.add(region.id);
    }
  }
  const byTrack = new Map<string, DawRegion[]>(tracks.map((t) => [t.id, []]));
  const mineAt = new Map(flatMine.map((x) => [x.id, x.trackId]));
  const theirsAt = new Map(flatTheirs.map((x) => [x.id, x.trackId]));
  const trackOf = new Map(tracks.map((t) => [t.id, t]));
  for (const r of merged) {
    // if the track it was moved to is gone, it stays where the other side still has it
    const home = [r.trackId, mineAt.get(r.id), theirsAt.get(r.id)].map((id) => trackOf.get(id ?? "")).find((t) => fits(t, r.region));
    if (home) byTrack.get(home.id)?.push(r.region);
  }
  for (const source of revived) {
    const pos = new Map(source.regions.map((r, i) => [r.id, i]));
    byTrack.get(source.id)?.sort((x, y) => (pos.get(x.id) ?? 1e9) - (pos.get(y.id) ?? 1e9));
  }
  const outTracks = tracks.map((t) => {
    const regions = reuse(byTrack.get(t.id) ?? [], M.get(t.id)?.regions ?? [], T.get(t.id)?.regions ?? []);
    // a track that is new to me arrives with its lane closed: which lane is open is the other person's own view
    const lane = own && !M.has(t.id) ? "" : t.autoLane;
    return regions === t.regions && lane === t.autoLane ? t : { ...t, regions, autoLane: lane };
  });

  const top = mergeKeys(base, mine, theirs, ["tracks", "master", "lyrics", "loop", "metronome", "countIn", "updatedAt", "createdAt", "id", "version"]);
  const out: DawProject = {
    ...top,
    version: 2,
    id: mine.id,
    loop: own ? mine.loop : pick(base.loop, mine.loop, theirs.loop),
    metronome: own ? mine.metronome : pick(base.metronome, mine.metronome, theirs.metronome),
    countIn: own ? mine.countIn : pick(base.countIn, mine.countIn, theirs.countIn),
    master: mergeKeys(base.master, mine.master, theirs.master),
    lyrics: mergeText(base.lyrics, mine.lyrics, theirs.lyrics),
    sections: mine.sections ?? [],
    tracks: reuse(outTracks, mine.tracks, theirs.tracks),
    createdAt: Math.min(mine.createdAt, theirs.createdAt) || mine.createdAt,
    updatedAt: Math.max(mine.updatedAt, theirs.updatedAt),
  };
  // Two people's parts together can run past the end of the arrangement: make room. (Only then —
  // someone who is just listening must end up with exactly the document the others saved.)
  const over = (p: DawProject) => contentEndStep(p) > songSteps(p) + 0.01;
  return over(out) && !over(theirs) ? fitLength(out) : out;
}

/** The part of a song that is shared: everything but its timestamp and each person's own transport and view settings. */
function sharedPart(p: DawProject): unknown {
  return { ...p, updatedAt: 0, loop: null, metronome: false, countIn: false, tracks: p.tracks.map((t) => (t.autoLane ? { ...t, autoLane: "" } : t)) };
}

/** Do two songs hold the same shared content? */
export function sameSong(a: DawProject, b: DawProject): boolean {
  return a === b || eq(sharedPart(a), sharedPart(b));
}

/**
 * Take one of my steps back (or redo it) on top of whatever the song is now.
 * `from` is the song right after the step, `to` right before it: what the
 * step changed goes back, what anyone changed since stays. With nobody else
 * in the song this is exactly the classic undo.
 */
export function undoMerge(current: DawProject, from: DawProject, to: DawProject): DawProject {
  return current === from ? to : merge3(from, current, to, false);
}

// ---------------------------------------------------------------------------
// The session: one open shared song on one device

export interface Peer {
  userId: string;
  name: string;
}

export interface Beat {
  exists: boolean;
  updatedMs: number;
  deleted: boolean;
  peers: Peer[];
  /** how many collaborators the project has */
  members: number;
}

export interface CollabCloud<P> {
  /** "I am here" — returns the cloud's version and who else is in the song. Throws when unreachable. */
  beat(leave?: boolean): Promise<Beat>;
  get(): Promise<P | null>;
  /** Write `doc` if the cloud is still at version `expected`. False when someone else saved first. */
  cas(doc: P, expected: number): Promise<boolean>;
}

export type CollabState =
  /** everything on screen is in the cloud */
  | "live"
  /** my changes are on their way */
  | "saving"
  /** no answer from the cloud; changes are kept and merged when it is back */
  | "offline"
  /** the song was deleted, or I was removed from it */
  | "gone";

export interface CollabHost<P> {
  /** what is on screen right now */
  getLocal(): P;
  /** show this document (their changes merged with mine); not an undo step */
  applyRemote(doc: P): void;
  onPeers(peers: Peer[], members: number): void;
  onState(state: CollabState): void;
  /** the cloud's version this device is now level with */
  onSynced?(version: number): void;
  /** changes that could not be saved yet (null: all saved) — keep them somewhere safe */
  onPending?(pending: { base: P; local: P } | null): void;
  merge(base: P, mine: P, theirs: P): P;
  same(a: P, b: P): boolean;
  stamp(doc: P, ms: number): P;
  now(): number;
}

export class CollabSession<P extends { updatedAt: number }> {
  /** the last document known to be in the cloud */
  private base: P;
  private dirty = false;
  private rev = 0;
  private busy: Promise<void> | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private soon: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;
  private stashed = false;
  private stashRev = -1;
  private cloud: CollabCloud<P>;
  private host: CollabHost<P>;
  private everyMs: number;
  state: CollabState = "live";

  /** @param base the version of the song this device last had from the cloud (what is on screen may already differ) */
  constructor(cloud: CollabCloud<P>, host: CollabHost<P>, base: P, everyMs = 2000) {
    this.cloud = cloud;
    this.host = host;
    this.base = base;
    this.everyMs = everyMs;
  }

  start(): void {
    if (this.timer || this.stopped) return;
    if (!this.host.same(this.host.getLocal(), this.base)) this.dirty = true;
    this.timer = setInterval(() => void this.sync(), this.everyMs);
    void this.sync();
  }

  /** The song on screen already holds work that is kept on the device from an earlier visit: report when it is finally saved. */
  markStashed(): void {
    this.stashed = true;
    this.stashRev = this.rev;
  }

  /** The person changed something: save it shortly. */
  poke(delayMs = 700): void {
    this.dirty = true;
    this.rev += 1;
    if (this.stopped) return;
    if (this.soon) clearTimeout(this.soon);
    this.soon = setTimeout(() => void this.sync(), delayMs);
  }

  /** One round: hear what changed, merge it in, save what is mine. Rounds never overlap. */
  sync(): Promise<void> {
    if (this.busy) return this.busy;
    this.busy = this.round()
      .catch(() => {
        if (this.state !== "gone") this.setState("offline");
        this.stash();
      })
      .finally(() => {
        this.busy = null;
      });
    return this.busy;
  }

  private setState(s: CollabState) {
    if (this.state === s) return;
    this.state = s;
    this.host.onState(s);
  }

  private setBase(doc: P) {
    this.base = doc;
    this.host.onSynced?.(doc.updatedAt);
  }

  /** Could not save: hand what is pending to the host (once per change) so it survives the tab closing. */
  private stash() {
    if (!this.dirty || (this.stashed && this.stashRev === this.rev)) return;
    this.stashed = true;
    this.stashRev = this.rev;
    this.host.onPending?.({ base: this.base, local: this.host.getLocal() });
  }

  private saved() {
    this.dirty = false;
    if (this.stashed) {
      this.stashed = false;
      this.host.onPending?.(null);
    }
  }

  private async round(): Promise<void> {
    if (this.state === "gone") return;
    for (let attempt = 0; attempt < 5; attempt++) {
      const beat = await this.cloud.beat();
      if (!beat.exists || beat.deleted) {
        this.setState("gone");
        return;
      }
      this.host.onPeers(beat.peers, beat.members);
      if (beat.updatedMs !== this.base.updatedAt) {
        const theirs = await this.cloud.get();
        if (!theirs) {
          this.setState("gone");
          return;
        }
        // what they changed comes in, what I changed since stays (as do my own loop, click and open lanes)
        const merged = this.host.merge(this.base, this.host.getLocal(), theirs);
        this.setBase(theirs);
        this.host.applyRemote(merged);
        this.dirty = !this.host.same(merged, theirs);
        if (!this.dirty) this.saved();
      }
      if (!this.dirty) {
        this.setState("live");
        return;
      }
      const local = this.host.getLocal();
      if (this.host.same(local, this.base)) {
        // only my own view settings changed: nothing to send
        this.saved();
        this.setState("live");
        return;
      }
      this.setState("saving");
      const rev = this.rev;
      const next = this.host.stamp(local, Math.max(this.host.now(), this.base.updatedAt + 1));
      if (await this.cloud.cas(next, this.base.updatedAt)) {
        this.setBase(next);
        if (this.rev === rev) {
          this.saved();
          this.host.applyRemote(next); // same content, now carrying the cloud's version
          this.setState("live");
          return;
        }
        continue; // more edits arrived during the save
      }
      // someone saved in between: hear it, merge, try again
    }
  }

  /** Leave the song: save what is pending, then say goodbye. Resolves true when nothing was left unsaved. */
  async stop(): Promise<boolean> {
    if (this.stopped) return !this.dirty;
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    if (this.soon) clearTimeout(this.soon);
    this.timer = null;
    this.soon = null;
    try {
      if (this.busy) await this.busy;
      if (this.state !== "gone" && (this.dirty || !this.host.same(this.host.getLocal(), this.base))) {
        this.dirty = true;
        await this.round();
      }
      if (this.state !== "gone") await this.cloud.beat(true);
    } catch {
      this.stash();
    }
    return !this.dirty;
  }
}
