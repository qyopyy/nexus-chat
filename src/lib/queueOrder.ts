/** Move a queue row so it plays immediately after the current one. */

export function moveToPlayNext<T>(queue: T[], current: number, from: number): { queue: T[]; index: number } | null {
  if (from === current || from < 0 || current < 0 || from >= queue.length || current >= queue.length) return null;
  if (from === current + 1) return null;
  const next = queue.slice();
  const [row] = next.splice(from, 1);
  const index = from < current ? current - 1 : current;
  next.splice(index + 1, 0, row);
  return { queue: next, index };
}
