// Working on one song together: the three-way merge, merge-based undo, and
// the live session loop driven with a fake cloud and fake studios.
import test from "node:test";
import assert from "node:assert/strict";
import {
  type DawProject,
  type DawTrack,
  type MidiRegion,
  addAutoPoint,
  createAudioRegion,
  createMidiRegion,
  createNote,
  createProject,
  createTrack,
  sanitizeProject,
} from "./daw.ts";
import { type Beat, type CollabCloud, type CollabHost, type CollabState, type Peer, CollabSession, eq, merge3, mergeText, sameSong, undoMerge } from "./dawCollab.ts";

// -- a small song to work on ------------------------------------------------

function song(): DawProject {
  const p = createProject("Song", 120);
  const drums = createTrack("drums", 0, "Drums");
  const keys = createTrack("keys", 1, "Keys");
  const vox = createTrack("audio", 2, "Vox");
  drums.regions = [createMidiRegion(0, 16, "Beat", [createNote(36, 0), createNote(38, 4)])];
  keys.regions = [createMidiRegion(0, 16, "Chords", [createNote(60, 0, 4), createNote(64, 0, 4)]), createMidiRegion(16, 16, "Chords 2", [createNote(62, 0, 4)])];
  vox.regions = [createAudioRegion(0, "clp_a", 4, "Take 1")];
  return { ...p, tracks: [drums, keys, vox], lyrics: "line one\nline two\nline three", updatedAt: 1000 };
}

const track = (p: DawProject, name: string) => p.tracks.find((t) => t.name === name) as DawTrack;
const editTrack = (p: DawProject, name: string, fn: (t: DawTrack) => DawTrack): DawProject => ({ ...p, tracks: p.tracks.map((t) => (t.name === name ? fn(t) : t)) });
const editRegion = (p: DawProject, tname: string, rname: string, fn: (r: MidiRegion) => MidiRegion): DawProject =>
  editTrack(p, tname, (t) => ({ ...t, regions: t.regions.map((r) => (r.name === rname && r.type === "midi" ? fn(r) : r)) }));
const regionNames = (p: DawProject, tname: string) => track(p, tname).regions.map((r) => r.name);
/** What a document looks like after a trip through the database: same content, new objects, keys in another order. */
const viaCloud = (p: DawProject): DawProject => {
  const flip = (v: unknown): unknown => (Array.isArray(v) ? v.map(flip) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, flip(x)])) : v);
  return flip(JSON.parse(JSON.stringify(p))) as DawProject;
};

// -- eq ---------------------------------------------------------------------

test("eq: structure counts, key order and undefined values do not", () => {
  assert.ok(eq({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 }));
  assert.ok(eq({ a: 1, b: undefined }, { a: 1 }));
  assert.ok(!eq({ a: 1 }, { a: 1, b: 0 }));
  assert.ok(!eq([1, 2], [2, 1]));
  assert.ok(!eq({ a: [] }, { a: {} }));
  assert.ok(eq(song(), viaCloud(song())) === false, "fresh ids differ between two songs");
  const s = song();
  assert.ok(eq(s, viaCloud(s)));
});

// -- merge3 -----------------------------------------------------------------

test("merge3: nothing changed anywhere gives my document back, object for object", () => {
  const base = song();
  assert.equal(merge3(base, base, base), base);
  const merged = merge3(base, base, viaCloud(base));
  assert.ok(sameSong(merged, base));
  assert.equal(merged.tracks, base.tracks, "the track list is reused");
});

test("merge3: when I changed nothing I get their version", () => {
  const base = song();
  const theirs = editTrack({ ...base, bpm: 98, updatedAt: 2000 }, "Keys", (t) => ({ ...t, volume: 0.4 }));
  const merged = merge3(base, base, theirs);
  assert.equal(merged.bpm, 98);
  assert.equal(track(merged, "Keys").volume, 0.4);
  assert.equal(merged.updatedAt, 2000);
  assert.equal(track(merged, "Drums"), track(base, "Drums"), "untouched tracks keep their identity");
});

test("merge3: two people on different tracks both keep their work", () => {
  const base = song();
  const mine = editRegion(base, "Drums", "Beat", (r) => ({ ...r, notes: [...r.notes, createNote(42, 2)] }));
  const theirs = editTrack(base, "Vox", (t) => ({ ...t, regions: [...t.regions, createAudioRegion(64, "clp_b", 3, "Take 2")] }));
  const merged = merge3(base, mine, theirs);
  assert.equal((track(merged, "Drums").regions[0] as MidiRegion).notes.length, 3);
  assert.deepEqual(regionNames(merged, "Vox"), ["Take 1", "Take 2"]);
  // and it does not matter who merges
  assert.ok(sameSong(merge3(base, theirs, mine), merged));
});

test("merge3: tracks added on both sides are both there", () => {
  const base = song();
  const mine = { ...base, tracks: [...base.tracks, createTrack("keys", 3, "My bass")] };
  const theirs = { ...base, tracks: [...base.tracks, createTrack("audio", 3, "Their adlibs")] };
  const merged = merge3(base, mine, theirs);
  assert.deepEqual(merged.tracks.map((t) => t.name), ["Drums", "Keys", "Vox", "Their adlibs", "My bass"]);
});

test("merge3: notes in the same pattern merge note by note", () => {
  const base = song();
  const chords = track(base, "Keys").regions[0] as MidiRegion;
  const [c, e] = chords.notes;
  const mine = editRegion(base, "Keys", "Chords", (r) => ({ ...r, notes: [...r.notes.map((n) => (n.id === c.id ? { ...n, start: 2 } : n)), createNote(67, 0, 4)] }));
  const theirs = editRegion(base, "Keys", "Chords", (r) => ({ ...r, name: "Chords", notes: r.notes.map((n) => (n.id === c.id ? { ...n, velocity: 0.3 } : n)).filter((n) => n.id !== e.id) }));
  const notes = (track(merge3(base, mine, theirs), "Keys").regions[0] as MidiRegion).notes;
  const moved = notes.find((n) => n.id === c.id);
  assert.equal(moved?.start, 2, "my move");
  assert.equal(moved?.velocity, 0.3, "their velocity change on the same note");
  assert.ok(!notes.some((n) => n.id === e.id), "the note they deleted is gone");
  assert.ok(notes.some((n) => n.pitch === 67), "the note I added is there");
});

test("merge3: the same value changed on both sides goes to the person merging", () => {
  const base = song();
  const mine = editTrack(base, "Keys", (t) => ({ ...t, volume: 0.2, fx: { ...t.fx, eqLow: 0.5 } }));
  const theirs = editTrack(base, "Keys", (t) => ({ ...t, volume: 0.9, fx: { ...t.fx, reverbOn: true, reverbAmt: 0.6 } }));
  const keys = track(merge3(base, mine, theirs), "Keys");
  assert.equal(keys.volume, 0.2);
  assert.equal(keys.fx.eqLow, 0.5, "my EQ move");
  assert.equal(keys.fx.reverbOn, true, "their reverb");
  assert.equal(keys.fx.reverbAmt, 0.6);
});

test("merge3: work beats a delete, an untouched thing stays deleted", () => {
  const base = song();
  const mineDeletes = editTrack(base, "Keys", (t) => ({ ...t, regions: t.regions.filter((r) => r.name !== "Chords") }));
  const theyEdit = editRegion(base, "Keys", "Chords", (r) => ({ ...r, notes: [...r.notes, createNote(72, 8)] }));
  assert.deepEqual(regionNames(merge3(base, mineDeletes, theyEdit), "Keys").sort(), ["Chords", "Chords 2"], "their edit brings it back");
  const theyDelete = editTrack(base, "Keys", (t) => ({ ...t, regions: t.regions.filter((r) => r.name !== "Chords 2") }));
  assert.deepEqual(regionNames(merge3(base, base, theyDelete), "Keys"), ["Chords"], "nobody touched it: gone");
  assert.deepEqual(regionNames(merge3(base, mineDeletes, theyDelete), "Keys"), [], "each deleted one: both gone");
});

test("merge3: a pattern dragged to another track keeps the edits made to it meanwhile", () => {
  const base = { ...song(), tracks: [...song().tracks] };
  const keys2 = createTrack("keys", 3, "Keys 2");
  const b = { ...base, tracks: [...base.tracks, keys2] };
  const chords = track(b, "Keys").regions[0];
  const mine: DawProject = {
    ...b,
    tracks: b.tracks.map((t) => (t.name === "Keys" ? { ...t, regions: t.regions.filter((r) => r.id !== chords.id) } : t.name === "Keys 2" ? { ...t, regions: [{ ...chords, start: 32 }] } : t)),
  };
  const theirs = editRegion(b, "Keys", "Chords", (r) => ({ ...r, name: "Verse chords" }));
  const merged = merge3(b, mine, theirs);
  assert.deepEqual(regionNames(merged, "Keys"), ["Chords 2"]);
  assert.deepEqual(regionNames(merged, "Keys 2"), ["Verse chords"]);
  assert.equal(track(merged, "Keys 2").regions[0].start, 32);
});

test("merge3: a track they removed while I was working in it comes back whole", () => {
  const base = song();
  const mine = editTrack(base, "Keys", (t) => ({ ...t, regions: [...t.regions, createMidiRegion(32, 16, "Bridge")] }));
  const theirs = { ...base, tracks: base.tracks.filter((t) => t.name !== "Keys") };
  assert.deepEqual(regionNames(merge3(base, mine, theirs), "Keys"), ["Chords", "Chords 2", "Bridge"]);
  assert.deepEqual(regionNames(merge3(base, theirs, mine), "Keys").sort(), ["Bridge", "Chords", "Chords 2"], "and the other way round");
  // a track nobody was working in simply goes
  assert.deepEqual(merge3(base, base, theirs).tracks.map((t) => t.name), ["Drums", "Vox"]);
  // just having a lane open on it is not work
  const peeking = editTrack(base, "Keys", (t) => ({ ...t, autoLane: "volume" }));
  assert.deepEqual(merge3(base, peeking, theirs).tracks.map((t) => t.name), ["Drums", "Vox"]);
});

test("merge3: a recording never lands on an instrument track", () => {
  const base = song();
  const take = track(base, "Vox").regions[0];
  const vox2 = createTrack("audio", 3, "Vox 2");
  const b = { ...base, tracks: [...base.tracks, vox2] };
  // I move the take to Vox 2 while they delete Vox 2
  const mine = { ...b, tracks: b.tracks.map((t) => (t.name === "Vox" ? { ...t, regions: [] } : t.name === "Vox 2" ? { ...t, regions: [take] } : t)) };
  const theirs = { ...b, tracks: b.tracks.filter((t) => t.name !== "Vox 2") };
  const merged = merge3(b, mine, theirs);
  const where = merged.tracks.filter((t) => t.regions.some((r) => r.id === take.id)).map((t) => t.kind);
  assert.deepEqual(where, ["audio"], "the take is on exactly one audio track");
});

test("merge3: automation merges point by point and stays in time order", () => {
  const base = editTrack(song(), "Keys", (t) => addAutoPoint(addAutoPoint(t, "volume", 0, 0.8).track, "volume", 32, 0.2).track);
  const mine = editTrack(base, "Keys", (t) => addAutoPoint(addAutoPoint(t, "volume", 16, 0.5).track, "pan", 0, 0.1).track);
  const theirs = editTrack(base, "Keys", (t) => {
    const first = t.auto.volume?.[0];
    return { ...addAutoPoint(t, "volume", 48, 0).track, auto: { ...addAutoPoint(t, "volume", 48, 0).track.auto, volume: addAutoPoint(t, "volume", 48, 0).track.auto.volume?.map((p) => (p.id === first?.id ? { ...p, value: 1 } : p)) } };
  });
  const keys = track(merge3(base, mine, theirs), "Keys");
  assert.deepEqual(keys.auto.volume?.map((p) => [p.step, p.value]), [[0, 1], [16, 0.5], [32, 0.2], [48, 0]]);
  assert.equal(keys.auto.pan?.length, 1);
  // they cleared the lane, I did not touch it: cleared
  const cleared = editTrack(base, "Keys", (t) => ({ ...t, auto: {} }));
  assert.equal(track(merge3(base, base, cleared), "Keys").auto.volume, undefined);
});

test("merge3: song settings merge value by value", () => {
  const base = song();
  const mine = { ...base, name: "Night drive", master: { ...base.master, volume: 0.5 } };
  const theirs = { ...base, bpm: 140, root: 2, master: { ...base.master, preset: "loud" } };
  const merged = merge3(base, mine, theirs);
  assert.equal(merged.name, "Night drive");
  assert.equal(merged.bpm, 140);
  assert.equal(merged.root, 2);
  assert.deepEqual(merged.master, { ...base.master, volume: 0.5, preset: "loud" });
  assert.equal(merged.id, base.id);
});

test("merge3: my loop, metronome, count-in and open lanes are mine alone", () => {
  const base = song();
  const mine = editTrack({ ...base, loop: { on: true, start: 16, end: 32 }, metronome: true }, "Keys", (t) => ({ ...t, autoLane: "pan" }));
  const theirs = editTrack({ ...base, loop: { on: true, start: 0, end: 64 }, countIn: !base.countIn, bpm: 99 }, "Drums", (t) => ({ ...t, autoLane: "volume", mute: true }));
  const merged = merge3(base, mine, theirs);
  assert.deepEqual(merged.loop, { on: true, start: 16, end: 32 });
  assert.equal(merged.metronome, true);
  assert.equal(merged.countIn, base.countIn);
  assert.equal(track(merged, "Keys").autoLane, "pan");
  assert.equal(track(merged, "Drums").autoLane, "", "their open lane does not open on my screen");
  assert.equal(track(merged, "Drums").mute, true, "but their mute is part of the mix");
  assert.equal(merged.bpm, 99);
  // and none of it counts as a difference worth saving
  assert.ok(sameSong(base, { ...mine, updatedAt: 5 }));
  assert.ok(!sameSong(base, theirs));
  // a track that is new to me arrives with its lane closed
  const withNew = { ...base, tracks: [...base.tracks, { ...createTrack("keys", 3, "Lead"), autoLane: "cutoff" as const }] };
  assert.equal(track(merge3(base, base, withNew), "Lead").autoLane, "");
});

test("merge3: the arrangement grows when two parts together need the room, and only then", () => {
  const base = song();
  const far = createMidiRegion(base.lengthBars * 16 - 16, 16, "Outro"); // ends exactly at the end
  const mine = editTrack(base, "Keys", (t) => ({ ...t, regions: [...t.regions, far] }));
  // they dragged a pattern past the end (the editor lets content hang over until it is saved with room)
  const theirs = editRegion(base, "Drums", "Beat", (r) => ({ ...r, start: base.lengthBars * 16 + 64 }));
  assert.equal(merge3(base, base, theirs).lengthBars, base.lengthBars, "just listening: exactly their document");
  assert.ok(sameSong(merge3(base, base, theirs), theirs));
  // I lengthen the song, they add a part near my old end: the merged song fits both
  const longer = editTrack({ ...base, lengthBars: base.lengthBars + 8 }, "Keys", (t) => ({ ...t, regions: [...t.regions, createMidiRegion((base.lengthBars + 7) * 16, 32, "Tag")] }));
  const merged = merge3(base, longer, editTrack(base, "Vox", (t) => ({ ...t, regions: [...t.regions, createAudioRegion(0, "clp_z", 2, "Adlib")] })));
  assert.ok(merged.lengthBars * 16 >= (base.lengthBars + 7) * 16 + 32, "room for my tag");
  assert.ok(sameSong(merge3(base, mine, base), mine), "my own work alone comes back as it is");
});

test("merge3: the track order follows whoever rearranged", () => {
  const base = song();
  const [d, k, v] = base.tracks;
  const mine = { ...base, tracks: [v, d, k] };
  const theirs = { ...base, tracks: [d, k, v, createTrack("drums", 3, "Perc")] };
  assert.deepEqual(merge3(base, mine, theirs).tracks.map((t) => t.name), ["Vox", "Drums", "Keys", "Perc"]);
  assert.deepEqual(merge3(base, theirs, mine).tracks.map((t) => t.name), ["Vox", "Drums", "Keys", "Perc"]);
});

test("merge3: the result survives the project sanitizer unchanged", () => {
  const base = song();
  const mine = editRegion(editTrack(base, "Keys", (t) => addAutoPoint(t, "volume", 8, 0.4).track), "Drums", "Beat", (r) => ({ ...r, notes: [...r.notes, createNote(42, 2)] }));
  const theirs = viaCloud(editTrack({ ...base, bpm: 90 }, "Vox", (t) => ({ ...t, regions: [...t.regions, createAudioRegion(64, "clp_b", 3, "Take 2")] })));
  const merged = merge3(base, mine, theirs);
  const clean = sanitizeProject(JSON.parse(JSON.stringify(merged)));
  assert.ok(clean && sameSong(clean, merged));
});

// -- lyrics -----------------------------------------------------------------

test("mergeText: lines written by two people at once are all kept", () => {
  const base = "verse\nchorus\noutro";
  assert.equal(mergeText(base, "intro\nverse\nchorus\noutro", "verse\nchorus\nbridge\noutro"), "intro\nverse\nchorus\nbridge\noutro");
  assert.equal(mergeText(base, base, "x"), "x");
  assert.equal(mergeText(base, "y", base), "y");
  assert.equal(mergeText(base, "same", "same"), "same");
  // the same line rewritten on both sides: both versions stay, mine first
  assert.equal(mergeText(base, "verse\nmy chorus\noutro", "verse\ntheir chorus\noutro"), "verse\nmy chorus\ntheir chorus\noutro");
  // one deletes a line, the other edits elsewhere
  assert.equal(mergeText(base, "verse\noutro", "verse\nchorus\noutro!"), "verse\noutro!");
  // from nothing
  assert.equal(mergeText("", "mine", "theirs"), "mine\ntheirs");
  const merged = merge3(song(), { ...song(), lyrics: "line zero\nline one\nline two\nline three" }, { ...song(), lyrics: "line one\nline two\nline three\nline four" });
  assert.equal(merged.lyrics, "line zero\nline one\nline two\nline three\nline four");
});

// -- undo -------------------------------------------------------------------

test("undoMerge: alone in the song it is the classic undo and redo", () => {
  const before = song();
  const after = editTrack({ ...before, loop: { on: true, start: 0, end: 16 } }, "Keys", (t) => ({ ...t, volume: 0.1, autoLane: "volume" }));
  assert.equal(undoMerge(after, after, before), before, "undo gives the earlier document itself");
  assert.equal(undoMerge(before, before, after), after, "redo gives the later one");
  // the same step once the document has been re-stamped by a save
  const saved = { ...after, updatedAt: 9999 };
  const undone = undoMerge(saved, after, before);
  assert.ok(sameSong(undone, before));
  assert.equal(undone.loop.on, before.loop.on, "my loop toggle is undone too");
  assert.equal(track(undone, "Keys").autoLane, "");
});

test("undoMerge: taking my step back leaves what others did since", () => {
  const before = song();
  const after = editRegion(before, "Drums", "Beat", (r) => ({ ...r, notes: [...r.notes, createNote(42, 2)] })); // my step: a hat
  // since then a collaborator changed the tempo and recorded a take
  const now = editTrack({ ...after, bpm: 150 }, "Vox", (t) => ({ ...t, regions: [...t.regions, createAudioRegion(64, "clp_b", 3, "Take 2")] }));
  const undone = undoMerge(now, after, before);
  assert.equal((track(undone, "Drums").regions[0] as MidiRegion).notes.length, 2, "my hat is gone");
  assert.equal(undone.bpm, 150, "their tempo stays");
  assert.deepEqual(regionNames(undone, "Vox"), ["Take 1", "Take 2"], "their take stays");
  const redone = undoMerge(undone, before, after);
  assert.equal((track(redone, "Drums").regions[0] as MidiRegion).notes.length, 3, "redo puts the hat back");
  assert.deepEqual(regionNames(redone, "Vox"), ["Take 1", "Take 2"]);
});

test("undoMerge: undoing a delete brings the thing back, undoing an add spares what others built on it", () => {
  const before = song();
  const afterDelete = { ...before, tracks: before.tracks.filter((t) => t.name !== "Keys") };
  const now = { ...afterDelete, bpm: 80 };
  assert.deepEqual(undoMerge(now, afterDelete, before).tracks.map((t) => t.name).sort(), ["Drums", "Keys", "Vox"]);
  const lead = createTrack("keys", 3, "Lead");
  const afterAdd = { ...before, tracks: [...before.tracks, lead] };
  const theyUsedIt = editTrack(afterAdd, "Lead", (t) => ({ ...t, regions: [createMidiRegion(0, 16, "Their riff")] }));
  assert.ok(undoMerge(theyUsedIt, afterAdd, before).tracks.some((t) => t.name === "Lead"), "someone wrote a riff on my new track: it stays");
  assert.ok(!undoMerge({ ...afterAdd, bpm: 80 }, afterAdd, before).tracks.some((t) => t.name === "Lead"), "nobody used it: undo removes it");
});

// -- the live session ---------------------------------------------------------

class FakeCloud {
  doc: DawProject | null;
  deleted = false;
  down = false;
  present = new Map<string, string>();
  members = 1;
  log: string[] = [];
  /** called while a save is in flight (to simulate typing during the save) */
  duringCas: (() => void) | null = null;
  constructor(doc: DawProject) {
    this.doc = viaCloud(doc);
  }
  as(userId: string, name: string): CollabCloud<DawProject> {
    const check = () => {
      if (this.down) throw new Error("offline");
    };
    return {
      beat: async (leave = false): Promise<Beat> => {
        check();
        if (!this.doc) return { exists: false, updatedMs: 0, deleted: false, peers: [], members: 0 };
        if (leave) this.present.delete(userId);
        else this.present.set(userId, name);
        this.log.push(`beat:${name}${leave ? ":leave" : ""}`);
        const peers: Peer[] = [...this.present].filter(([id]) => id !== userId).map(([id, n]) => ({ userId: id, name: n }));
        return { exists: true, updatedMs: this.doc.updatedAt, deleted: this.deleted, peers, members: this.members };
      },
      get: async () => {
        check();
        this.log.push(`get:${name}`);
        return this.doc && !this.deleted ? viaCloud(this.doc) : null;
      },
      cas: async (doc, expected) => {
        check();
        this.duringCas?.();
        this.duringCas = null;
        if (!this.doc || this.doc.updatedAt !== expected) {
          this.log.push(`cas-lost:${name}`);
          return false;
        }
        this.doc = viaCloud(doc);
        this.log.push(`cas:${name}`);
        return true;
      },
    };
  }
  count(prefix: string) {
    return this.log.filter((l) => l.startsWith(prefix)).length;
  }
}

class FakeStudio {
  doc: DawProject;
  peers: Peer[] = [];
  states: CollabState[] = [];
  synced: number[] = [];
  pending: ({ base: DawProject; local: DawProject } | null)[] = [];
  applied = 0;
  session: CollabSession<DawProject>;
  clock: { t: number };
  constructor(cloud: FakeCloud, userId: string, name: string, doc: DawProject, clock: { t: number }, base: DawProject = doc) {
    this.doc = doc;
    this.clock = clock;
    const host: CollabHost<DawProject> = {
      getLocal: () => this.doc,
      applyRemote: (d) => {
        this.doc = d;
        this.applied += 1;
      },
      onPeers: (p) => {
        this.peers = p;
      },
      onState: (s) => {
        this.states.push(s);
      },
      onSynced: (v) => {
        this.synced.push(v);
      },
      onPending: (p) => {
        this.pending.push(p);
      },
      merge: merge3,
      same: sameSong,
      stamp: (d, ms) => ({ ...d, updatedAt: ms }),
      now: () => (this.clock.t += 10),
    };
    this.session = new CollabSession(cloud.as(userId, name), host, base, 2000);
  }
  /** an edit by the person at this studio */
  edit(fn: (p: DawProject) => DawProject) {
    this.doc = { ...fn(this.doc), updatedAt: (this.clock.t += 10) };
    this.session.poke(60_000);
  }
}

function room() {
  const start = song();
  const cloud = new FakeCloud(start);
  const clock = { t: 5000 };
  const a = new FakeStudio(cloud, "ua", "Ann", start, clock);
  const b = new FakeStudio(cloud, "ub", "Bob", viaCloud(start), clock);
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      await a.session.sync();
      await b.session.sync();
    }
  };
  const close = async () => {
    await a.session.stop();
    await b.session.stop();
  };
  return { start, cloud, a, b, settle, close };
}

test("session: an edit reaches the other person, and an idle song writes nothing", async () => {
  const { cloud, a, b, settle, close } = room();
  await settle();
  assert.equal(cloud.count("cas"), 0, "nobody changed anything: no writes");
  assert.deepEqual(a.peers.map((p) => p.name), ["Bob"]);
  assert.deepEqual(b.peers.map((p) => p.name), ["Ann"]);
  a.edit((p) => editTrack(p, "Keys", (t) => ({ ...t, volume: 0.33 })));
  await a.session.sync();
  assert.equal(cloud.count("cas:Ann"), 1);
  assert.equal(a.session.state, "live");
  assert.equal(a.doc.updatedAt, cloud.doc?.updatedAt, "my copy carries the cloud's version");
  await b.session.sync();
  assert.equal(track(b.doc, "Keys").volume, 0.33);
  await settle();
  assert.equal(cloud.count("cas"), 1, "receiving a change is not a reason to write");
  assert.equal(cloud.count("get:Ann"), 0, "the person who saved does not download their own save");
  assert.deepEqual(a.synced.slice(-1), [cloud.doc?.updatedAt]);
  await close();
});

test("session: edits made at the same moment on both sides converge", async () => {
  const { cloud, a, b, settle, close } = room();
  a.edit((p) => editRegion(p, "Drums", "Beat", (r) => ({ ...r, notes: [...r.notes, createNote(42, 2)] })));
  b.edit((p) => editTrack({ ...p, bpm: 92 }, "Vox", (t) => ({ ...t, regions: [...t.regions, createAudioRegion(64, "clp_b", 3, "Take 2")] })));
  // both start their round before either has saved
  await Promise.all([a.session.sync(), b.session.sync()]);
  await settle();
  assert.ok(sameSong(a.doc, b.doc), "both screens show the same song");
  assert.ok(cloud.doc && sameSong(cloud.doc, a.doc), "and it is what the cloud holds");
  assert.equal(a.doc.bpm, 92);
  assert.equal((track(a.doc, "Drums").regions[0] as MidiRegion).notes.length, 3);
  assert.deepEqual(regionNames(b.doc, "Vox"), ["Take 1", "Take 2"]);
  assert.ok(cloud.count("cas-lost") >= 1, "one of the two saves had to merge and retry");
  const writes = cloud.count("cas:");
  await settle();
  assert.equal(cloud.count("cas:"), writes, "once level, nobody keeps writing");
  await close();
});

test("session: my own loop and metronome never cause a save or reach the others", async () => {
  const { cloud, a, b, settle, close } = room();
  a.edit((p) => ({ ...p, metronome: !p.metronome, loop: { on: true, start: 16, end: 48 } }));
  a.edit((p) => editTrack(p, "Keys", (t) => ({ ...t, autoLane: "volume" })));
  await settle();
  assert.equal(cloud.count("cas"), 0);
  assert.equal(a.session.state, "live");
  // and a change from the other side leaves them alone
  b.edit((p) => ({ ...p, bpm: 77, loop: { on: true, start: 0, end: 8 } }));
  await settle();
  assert.equal(a.doc.bpm, 77);
  assert.deepEqual(a.doc.loop, { on: true, start: 16, end: 48 });
  assert.equal(track(a.doc, "Keys").autoLane, "volume");
  assert.equal(cloud.count("cas"), 1);
  await close();
});

test("session: offline work is kept, merged and uploaded when the cloud is back", async () => {
  const { cloud, a, b, settle, close } = room();
  await settle();
  cloud.down = true;
  a.edit((p) => editTrack(p, "Keys", (t) => ({ ...t, regions: [...t.regions, createMidiRegion(32, 16, "Offline idea")] })));
  await a.session.sync();
  await a.session.sync();
  assert.equal(a.session.state, "offline");
  assert.equal(a.pending.length, 1, "what could not be saved is handed over once, not on every retry");
  assert.ok(a.pending[0] && regionNames(a.pending[0].local, "Keys").includes("Offline idea"));
  a.edit((p) => ({ ...p, name: "Renamed offline" }));
  await a.session.sync();
  assert.equal(a.pending.length, 2, "and again when there is more");
  // meanwhile the other person keeps working online
  cloud.down = false;
  b.edit((p) => ({ ...p, bpm: 101 }));
  await b.session.sync();
  cloud.down = true;
  await a.session.sync();
  cloud.down = false;
  await settle();
  assert.equal(a.session.state, "live");
  assert.equal(a.pending[a.pending.length - 1], null, "nothing pending any more");
  for (const s of [a, b]) {
    assert.equal(s.doc.bpm, 101);
    assert.equal(s.doc.name, "Renamed offline");
    assert.ok(regionNames(s.doc, "Keys").includes("Offline idea"));
  }
  await close();
});

test("session: typing during a save is not lost", async () => {
  const { cloud, a, b, settle, close } = room();
  a.edit((p) => ({ ...p, name: "First" }));
  cloud.duringCas = () => a.edit((p) => ({ ...p, lyrics: `${p.lyrics}\nwritten during the save` }));
  await a.session.sync();
  await settle();
  assert.equal(cloud.doc?.name, "First");
  assert.ok(cloud.doc?.lyrics.endsWith("written during the save"));
  assert.ok(b.doc.lyrics.endsWith("written during the save"));
  assert.ok(a.doc.lyrics.endsWith("written during the save"), "the save did not put the older document back on screen");
  await close();
});

test("session: a deleted song stops the session for good", async () => {
  const { cloud, a, b, settle, close } = room();
  await settle();
  cloud.deleted = true;
  await a.session.sync();
  assert.equal(a.session.state, "gone");
  a.edit((p) => ({ ...p, name: "After the end" }));
  await a.session.sync();
  assert.equal(cloud.count("cas"), 0, "nothing is written to a deleted song");
  // being removed from the song looks the same from the inside
  cloud.deleted = false;
  cloud.doc = null;
  await b.session.sync();
  assert.equal(b.session.state, "gone");
  await close();
});

test("session: leaving saves what is pending and says goodbye", async () => {
  const { cloud, a, b, settle } = room();
  await settle();
  a.edit((p) => ({ ...p, name: "Last word" }));
  assert.equal(await a.session.stop(), true);
  assert.equal(cloud.doc?.name, "Last word");
  assert.ok(cloud.log.includes("beat:Ann:leave"));
  await b.session.sync();
  assert.deepEqual(b.peers, [], "the others see me gone");
  assert.equal(b.doc.name, "Last word");
  // leaving while offline reports the unsaved work instead
  cloud.down = true;
  b.edit((p) => ({ ...p, bpm: 60 }));
  assert.equal(await b.session.stop(), false);
  assert.ok(b.pending[b.pending.length - 1]?.local.bpm === 60);
});

test("session: a device that starts with unsaved work of its own uploads it", async () => {
  const start = song();
  const cloud = new FakeCloud(start);
  const clock = { t: 5000 };
  // the owner's device has edits the cloud never saw (the base is what it last synced)
  const local = editTrack({ ...start, updatedAt: 4000 }, "Keys", (t) => ({ ...t, volume: 0.11 }));
  const owner = new FakeStudio(cloud, "ua", "Ann", local, clock, start);
  owner.session.start();
  await owner.session.sync();
  assert.equal(cloud.count("cas:Ann"), 1);
  assert.equal(cloud.doc && track(cloud.doc, "Keys").volume, 0.11);
  // and one that is behind the cloud catches up without writing
  const behind = new FakeStudio(cloud, "ub", "Bob", start, clock, start);
  behind.session.start();
  await behind.session.sync();
  assert.equal(track(behind.doc, "Keys").volume, 0.11);
  assert.equal(cloud.count("cas:Bob"), 0);
  await owner.session.stop();
  await behind.session.stop();
});

test("session: three people, many rounds, one song", async () => {
  const start = song();
  const cloud = new FakeCloud(start);
  const clock = { t: 5000 };
  const people = ["Ann", "Bob", "Cy"].map((n, i) => new FakeStudio(cloud, `u${i}`, n, viaCloud(start), clock));
  let seed = 7;
  const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
  for (let round = 0; round < 40; round++) {
    for (const s of people) {
      if (rnd(3) === 0) continue;
      const kind = rnd(5);
      s.edit((p) => {
        if (kind === 0) return editRegion(p, "Drums", "Beat", (r) => ({ ...r, notes: [...r.notes, createNote(36 + rnd(12), rnd(16))] }));
        if (kind === 1) return editTrack(p, "Keys", (t) => ({ ...t, volume: rnd(100) / 100 }));
        if (kind === 2) return editTrack(p, "Vox", (t) => ({ ...t, regions: [...t.regions, createAudioRegion(rnd(64), `clp_${round}_${s.session.state}`, 2, `Take ${round}`)] }));
        if (kind === 3) return { ...p, lyrics: `${p.lyrics}\n${round}` };
        const drums = track(p, "Drums").regions[0] as MidiRegion;
        return drums.notes.length > 2 ? editRegion(p, "Drums", "Beat", (r) => ({ ...r, notes: r.notes.slice(1) })) : p;
      });
    }
    await Promise.all(people.filter(() => rnd(2) === 0).map((s) => s.session.sync()));
  }
  for (let i = 0; i < 6; i++) for (const s of people) await s.session.sync();
  const [x, y, z] = people.map((s) => s.doc);
  assert.ok(sameSong(x, y) && sameSong(y, z), "all three screens agree");
  assert.ok(cloud.doc && sameSong(cloud.doc, x), "with the cloud");
  assert.ok(sanitizeProject(JSON.parse(JSON.stringify(x))), "and the song is still a valid project");
  for (const s of people) await s.session.stop();
});
