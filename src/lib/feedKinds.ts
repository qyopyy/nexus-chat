// NexusGram's feed, narrowed to one kind of post: photos, videos or words.

export type FeedKind = "all" | "photos" | "videos" | "words";
export const FEED_KINDS: readonly { id: FeedKind; label: string }[] = [
  { id: "all", label: "All" },
  { id: "photos", label: "Photos" },
  { id: "videos", label: "Videos" },
  { id: "words", label: "Words" },
];

interface Shown {
  kind: "post" | "short";
  media: readonly { type: "image" | "video" }[];
}

/** What a post mostly is: a Short or anything carrying a video is a video; a post with pictures only is photos; one with nothing attached is words. */
export function kindOf(p: Shown): Exclude<FeedKind, "all"> {
  if (p.kind === "short" || p.media.some((m) => m.type === "video")) return "videos";
  return p.media.length ? "photos" : "words";
}

/** The feed narrowed to one kind, in the order it came in. */
export function ofKind<T extends Shown>(rows: readonly T[], kind: FeedKind): T[] {
  return kind === "all" ? [...rows] : rows.filter((p) => kindOf(p) === kind);
}
