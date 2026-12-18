/** Drop a burst that is past the cap inside one window. Used to keep a call from flooding the server. */
export function allowBurst(
  bucket: Map<string, { n: number; t: number }>,
  key: string,
  cap: number,
  now: number,
  windowMs = 1000,
) {
  let row = bucket.get(key);
  if (!row || now - row.t >= windowMs) row = { n: 0, t: now };
  row.n += 1;
  bucket.set(key, row);
  return row.n <= cap;
}
