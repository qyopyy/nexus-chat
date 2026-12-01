/** A research clip must be a passage that is actually in the article. */

export type ResearchClip = {
  id: string;
  url: string;
  title: string;
  quote: string;
  note: string;
  at: number;
};

export function clipQuote(
  list: ResearchClip[],
  source: { url: string; title: string; paragraphs: string[] },
  quote: string,
  note: string,
  now: number,
): { list: ResearchClip[]; error: string | null } {
  const url = source.url.trim();
  const passage = quote.trim().slice(0, 600);
  if (!/^https:\/\//i.test(url)) return { list, error: "The source has to be an https page." };
  if (passage.length < 8) return { list, error: "Quote a real sentence, at least a few words." };
  const body = source.paragraphs.join("\n");
  if (!body.includes(passage)) return { list, error: "That quote is not in the article text." };
  const next: ResearchClip = {
    id: `clip-${now}`,
    url,
    title: source.title.trim().slice(0, 140) || url,
    quote: passage,
    note: note.trim().slice(0, 280),
    at: now,
  };
  return { list: [next, ...list.filter((row) => !(row.url === url && row.quote === passage))].slice(0, 40), error: null };
}

export function searchClips(list: ResearchClip[], query: string) {
  const needle = query.trim().toLowerCase();
  if (!needle) return list;
  return list.filter((row) => `${row.title} ${row.quote} ${row.note}`.toLowerCase().includes(needle));
}
