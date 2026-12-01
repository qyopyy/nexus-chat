/** A film roll is a named group of shots already on the shot list. */

export type RollShot = { id: string; title: string; done: boolean };
export type FilmRoll = { id: string; name: string; shotIds: string[] };

export function addRoll(list: FilmRoll[], name: string, now: number): FilmRoll[] {
  const title = name.trim().slice(0, 60);
  if (!title) return list;
  return [{ id: `roll-${now}`, name: title, shotIds: [] }, ...list].slice(0, 30);
}

export function assignShot(list: FilmRoll[], rollId: string, shotId: string): FilmRoll[] {
  if (!shotId) return list;
  return list.map((roll) => {
    if (roll.id !== rollId) return { ...roll, shotIds: roll.shotIds.filter((id) => id !== shotId) };
    if (roll.shotIds.includes(shotId)) return roll;
    return { ...roll, shotIds: [...roll.shotIds, shotId] };
  });
}

export function rollProgress(roll: FilmRoll, shots: RollShot[]) {
  const mine = roll.shotIds.map((id) => shots.find((shot) => shot.id === id)).filter((shot): shot is RollShot => !!shot);
  const done = mine.filter((shot) => shot.done).length;
  return {
    planned: mine.length,
    done,
    missing: roll.shotIds.length - mine.length,
    share: mine.length ? done / mine.length : null,
    titles: mine.map((shot) => shot.title),
  };
}
