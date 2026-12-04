/** Permit Patrol — five-column tactical encounters in the municipal night shift. */
export const cases = [
  { title: "Meter mutiny", place: "Parking court", briefing: "A parking meter has ticketed the moon for overstaying. Get the fine cancelled before sunrise.", foe: "Meter Marshal", icon: "🅿️", cover: [7, 17], hp: 7, damage: 2 },
  { title: "Return to sender", place: "Parcel depot", briefing: "The sorting machine has addressed the entire town to itself. Stop the shipment.", foe: "Stamp Collector", icon: "📦", cover: [6, 12, 18], hp: 10, damage: 3 },
  { title: "The final receipt", place: "City treasury", briefing: "The treasury charged everyone a fee for paying their fees. Deliver one last appeal.", foe: "Grand Auditor", icon: "🧾", cover: [7, 11, 17], hp: 14, damage: 4 },
] as const;

export const distance = (a: number, b: number) => Math.abs(a % 5 - b % 5) + Math.abs(Math.floor(a / 5) - Math.floor(b / 5));
const neighbors = (cell: number) => [cell - 5, cell + 5, cell - 1, cell + 1].filter(n => n >= 0 && n < 25 && distance(n, cell) === 1);
export function openCase(chapter: number) {
  return { chapter, hero: 20, enemy: 4, hp: 12 + chapter * 2, enemyHp: Number(cases[chapter].hp), ap: 2, charge: 0, guard: false, turn: 1, note: cases[chapter].briefing as string };
}
export type Battle = ReturnType<typeof openCase>;
export type Move = number | "stamp" | "appeal" | "guard" | "end";
export function legalMove(s: Battle, move: Move) {
  if (s.hp <= 0 || s.enemyHp <= 0) return false;
  const range = distance(s.hero, s.enemy);
  if (typeof move === "number") return neighbors(s.hero).includes(move) && move !== s.enemy && !(cases[s.chapter].cover as readonly number[]).includes(move);
  if (move === "stamp") return range <= 1;
  if (move === "appeal") return range <= 3 && s.charge >= 2;
  return move === "end" || !s.guard;
}

/** Find a shortest walk around the filing cabinets toward the hero. */
function enemyStep(s: Battle) {
  const blocked = new Set<number>(cases[s.chapter].cover);
  blocked.add(s.enemy);
  const queue = [{ cell: s.enemy, first: s.enemy }];
  for (let i = 0; i < queue.length; i++) {
    const { cell, first } = queue[i];
    for (const n of neighbors(cell)) {
      if (n === s.hero) return first;
      if (blocked.has(n)) continue;
      blocked.add(n);
      queue.push({ cell: n, first: i === 0 ? n : first });
    }
  }
  return s.enemy;
}

export function act(state: Battle, move: Move): Battle {
  if (!legalMove(state, move)) return state;
  const s = { ...state };
  s.ap--;
  if (typeof move === "number") { s.hero = move; s.note = "Repositioned."; }
  else if (move === "stamp") { s.enemyHp = Math.max(0, s.enemyHp - 3); s.note = "Rubber stamp hits for 3."; }
  else if (move === "appeal") { s.enemyHp = Math.max(0, s.enemyHp - 5); s.charge = 0; s.note = "Written appeal hits for 5."; }
  else if (move === "guard") { s.guard = true; s.note = "Clipboard shield raised."; }
  else { s.ap = 0; s.note = "Turn ended."; }
  if (s.enemyHp === 0 || s.ap > 0) return s;
  s.enemy = enemyStep(s);
  if (distance(s.enemy, s.hero) <= 1) {
    const damage = Math.max(0, cases[s.chapter].damage - (s.guard ? 3 : 0));
    s.hp = Math.max(0, s.hp - damage);
    s.note += ` ${cases[s.chapter].foe} deals ${damage} damage.`;
  } else s.note += " The inspector advances.";
  s.charge = Math.min(2, s.charge + 1);
  s.guard = false;
  s.turn++;
  s.ap = 2;
  return s;
}
