/**
 * Gram circles — pure types/helpers (1.52.0). The Supabase calls live in
 * gramCircles.ts; this file stays node-testable.
 */
import type { Media } from "./gram.ts";

export type HighlightItem = {
  id: string;
  highlight_id: string;
  media: Media;
  caption: string;
  story_created_at: string;
};

export type Highlight = {
  id: string;
  user_id: string;
  title: string;
  created_at: string;
  items: HighlightItem[];
};

export function cleanHighlightTitle(raw: string): string {
  return raw.trim().replace(/\s+/g, " ").slice(0, 30);
}

/** The bubble cover for a highlight: newest item's media, if any. */
export function highlightCover(h: Highlight): Media | null {
  return h.items.length ? h.items[h.items.length - 1].media : null;
}
