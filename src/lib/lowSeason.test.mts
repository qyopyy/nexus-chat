import assert from "node:assert/strict";
import test from "node:test";
import {
  advance,
  canSecondThought,
  choose,
  currentStep,
  initialState,
  parseSave,
  serializeSave,
  settle,
  takeSnapshot,
  tallyRewind,
  tallyVotes,
  useSecondThought,
  type StoryState,
} from "./lowSeason.ts";
import { JOURNAL, SCENES, START_SCENE } from "./lowSeasonStory.ts";

/** Play the story: at choices pick `pick(choiceId, optionCount)`, take every snapshot. */
function playthrough(pick: (choiceId: string, n: number) => number, maxSteps = 400): StoryState {
  let s = settle(SCENES, initialState(START_SCENE));
  for (let i = 0; i < maxSteps && !s.finished; i++) {
    if (s.pending.length) {
      s = advance(SCENES, s);
      continue;
    }
    const step = currentStep(SCENES, s);
    if (!step) {
      s = advance(SCENES, s);
      continue;
    }
    if (step.kind === "line") s = advance(SCENES, s);
    else if (step.kind === "snapshot") s = takeSnapshot(SCENES, s, true);
    else if (step.kind === "choice") s = choose(SCENES, s, pick(step.id, step.options.length));
    else s = advance(SCENES, s);
  }
  return s;
}

test("story graph: every scene/step reference resolves and every scene is reachable", () => {
  const ids = new Set(Object.keys(SCENES));
  const referenced = new Set<string>([START_SCENE]);
  for (const scene of Object.values(SCENES)) {
    if (scene.next) referenced.add(scene.next);
    for (const step of scene.steps) {
      if (step.kind === "branch") {
        referenced.add(step.to);
        referenced.add(step.elseTo);
      }
      if (step.kind === "choice") for (const o of step.options) if (o.goto) referenced.add(o.goto);
    }
  }
  for (const id of referenced) assert.ok(ids.has(id), `referenced scene ${id} exists`);
  // reachability: BFS over next/branch/goto edges
  const seen = new Set<string>([START_SCENE]);
  const queue = [START_SCENE];
  while (queue.length) {
    const scene = SCENES[queue.shift()!];
    const edges: string[] = [];
    if (scene.next) edges.push(scene.next);
    for (const step of scene.steps) {
      if (step.kind === "branch") edges.push(step.to, step.elseTo);
      if (step.kind === "choice") for (const o of step.options) if (o.goto) edges.push(o.goto);
    }
    for (const e of edges) if (!seen.has(e)) (seen.add(e), queue.push(e));
  }
  assert.deepEqual([...seen].sort(), [...ids].sort(), "every scene is reachable from the start");
  // every journal id referenced by effects exists in the journal data
  for (const scene of Object.values(SCENES))
    for (const step of scene.steps) {
      const fx = step.kind === "line" ? step.effects : undefined;
      for (const j of fx?.journal ?? []) assert.ok(JOURNAL[j], `journal ${j} defined`);
      if (step.kind === "choice")
        for (const o of step.options) for (const j of o.effects?.journal ?? []) assert.ok(JOURNAL[j], `journal ${j} defined`);
      if (step.kind === "snapshot") assert.ok(JOURNAL[`snap-${step.id}`], `snapshot journal snap-${step.id} defined`);
    }
});

test("warm path reaches the dawn ending with all snapshots and a full journal", () => {
  const s = playthrough((id) => (id === "august-hinge" ? 0 : 0));
  assert.equal(s.finished, true);
  assert.equal(s.ending, "dawn");
  assert.deepEqual([...s.snapshots].sort(), ["fountain", "initials", "lighthouse", "signphoto"]);
  assert.ok(s.journal.includes("j-august"));
  assert.ok(s.journal.includes("j-dawn"));
  assert.ok(s.bond >= 3);
  assert.ok(s.remembered.length >= 3);
});

test("cold path reaches the tide ending", () => {
  const s = playthrough((id, n) => {
    if (id === "reply") return 2; // silent
    if (id === "gate-hinge") return 2; // turn back
    if (id === "august-hinge") return n - 1; // push back / fight
    if (id === "dev-choice") return 1; // plead
    return 0;
  });
  assert.equal(s.finished, true);
  assert.equal(s.ending, "tide");
  assert.ok(s.journal.includes("j-tide"));
});

test("second thought: available after a hinge choice, restores pre-choice state, once only", () => {
  // walk to the gate hinge: coldopen lines/choice, street lines/snapshot/choice
  let s = settle(SCENES, initialState(START_SCENE));
  const toChoice = (choiceId: string) => {
    for (let i = 0; i < 200; i++) {
      if (s.pending.length) { s = advance(SCENES, s); continue; }
      const step = currentStep(SCENES, s);
      if (!step) { s = advance(SCENES, s); continue; }
      if (step.kind === "choice" && step.id === choiceId) return;
      if (step.kind === "choice") { s = choose(SCENES, s, 0); continue; }
      if (step.kind === "snapshot") { s = takeSnapshot(SCENES, s, false); continue; }
      s = advance(SCENES, s);
    }
    throw new Error(`never reached ${choiceId}`);
  };
  toChoice("gate-hinge");
  const before = s;
  s = choose(SCENES, s, 0); // climb
  assert.equal(canSecondThought(s), true);
  assert.ok(s.lastFlash);
  const restored = useSecondThought(s);
  assert.equal(restored.secondThoughtUsed, true);
  assert.equal(restored.sceneId, before.sceneId);
  assert.equal(restored.step, before.step);
  assert.equal(restored.bond, before.bond);
  // spend it again on the next hinge — no second use
  s = choose(SCENES, restored, 1);
  assert.equal(canSecondThought(s), false);
  assert.equal(useSecondThought(s), s);
});

test("save round-trip: serialize + parse restores progress, drops transient fields", () => {
  let s = playthrough((id) => (id === "reply" ? 0 : 0));
  assert.ok(s.finished);
  const back = parseSave(serializeSave(s), SCENES);
  assert.ok(back);
  assert.equal(back.ending, s.ending);
  assert.deepEqual(back.snapshots, s.snapshots);
  assert.deepEqual(back.journal, s.journal);
  assert.equal(back.pending.length, 0);
  assert.equal(parseSave(null, SCENES), null);
  assert.equal(parseSave("{broken", SCENES), null);
  assert.equal(parseSave(JSON.stringify({ v: 2, state: { sceneId: "coldopen" } }), SCENES), null);
  assert.equal(parseSave(JSON.stringify({ v: 1, state: { sceneId: "nope" } }), SCENES), null);
});

test("tallyVotes: majority wins, ties fall to the host, then to the earliest option", () => {
  assert.equal(tallyVotes({}, 3, "host"), -1);
  assert.equal(tallyVotes({ a: 1, b: 1, c: 0 }, 3, "host"), 1);
  assert.equal(tallyVotes({ a: 0, b: 1 }, 3, "host"), 0); // tie, host didn't vote → earliest
  assert.equal(tallyVotes({ host: 2, a: 0 }, 3, "host"), 2); // tie 1–1, host breaks it
  assert.equal(tallyVotes({ a: 0, b: 0, c: 1, d: 1, host: 2 }, 3, "host"), 0); // host not among tied leaders → earliest tied
  assert.equal(tallyVotes({ a: 9, b: -1, c: 2 }, 3, "host"), 2); // junk votes ignored
});

test("tallyRewind: strict majority of votes cast", () => {
  assert.equal(tallyRewind({}), false);
  assert.equal(tallyRewind({ a: true }), true);
  assert.equal(tallyRewind({ a: true, b: false }), false);
  assert.equal(tallyRewind({ a: true, b: true, c: false }), true);
});
