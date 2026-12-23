/**
 * Message bookmarks / collections (slate 2026-12-23) — save individual
 * messages into named collections ("Receipts", "Song ideas", "To answer").
 * Device-local by design (localStorage, key nexus.*): there is no server
 * table for per-message bookmarks yet, and the panel says so. Other code
 * can call addBookmark() later to save programmatically.
 */

export type BookmarkItem = {
  id: string;
  messageId: string;
  conversationId: string;
  snippet: string;
  addedAt: number;
};

export type BookmarkCollection = {
  id: string;
  name: string;
  items: BookmarkItem[];
  createdAt: number;
};

const LS_KEY = "nexus.msgBookmarks.v1";
const MAX_COLLECTIONS = 30;
const MAX_ITEMS = 500;

export function collectionId(): string {
  return `bc${Date.now().toString(36)}${Math.floor(Math.random() * 1e9).toString(36)}`;
}

export function bookmarkId(): string {
  return `bm${Date.now().toString(36)}${Math.floor(Math.random() * 1e9).toString(36)}`;
}

function shapeItem(raw: unknown): BookmarkItem | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.messageId !== "string" || !r.messageId) return null;
  return {
    id: typeof r.id === "string" ? r.id : bookmarkId(),
    messageId: r.messageId.slice(0, 200),
    conversationId: typeof r.conversationId === "string" ? r.conversationId.slice(0, 200) : "",
    snippet: typeof r.snippet === "string" ? r.snippet.slice(0, 500) : "",
    addedAt: typeof r.addedAt === "number" ? r.addedAt : Date.now(),
  };
}

function shapeCollection(raw: unknown): BookmarkCollection | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || typeof r.name !== "string") return null;
  return {
    id: r.id,
    name: r.name.slice(0, 60),
    items: (Array.isArray(r.items) ? r.items : []).map(shapeItem).filter((i): i is BookmarkItem => !!i).slice(0, MAX_ITEMS),
    createdAt: typeof r.createdAt === "number" ? r.createdAt : Date.now(),
  };
}

export function loadCollections(): BookmarkCollection[] {
  try {
    const arr = JSON.parse(localStorage.getItem(LS_KEY) ?? "[]") as unknown[];
    return (Array.isArray(arr) ? arr : []).map(shapeCollection).filter((c): c is BookmarkCollection => !!c).slice(0, MAX_COLLECTIONS);
  } catch {
    return [];
  }
}

export function saveCollections(collections: BookmarkCollection[]): void {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(collections.slice(0, MAX_COLLECTIONS)));
  } catch {
    /* device storage unavailable */
  }
}

/**
 * Parse a message reference a user pastes: a full Nexus link carrying
 * ?msg=<id> (optionally &conv=<id> or /chat/<convId>), a "convId:msgId"
 * pair, or a bare message id. Returns null when nothing usable is found.
 */
export function parseMessageLink(input: string): { messageId: string; conversationId: string } | null {
  const s = input.trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) try {
    const url = new URL(s);
    const msg = url.searchParams.get("msg") ?? url.searchParams.get("message");
    if (msg) {
      const conv = url.searchParams.get("conv") ?? url.searchParams.get("conversation") ?? "";
      const pathConv = url.pathname.match(/\/chat\/([^/?#]+)/)?.[1] ?? "";
      return { messageId: msg.slice(0, 200), conversationId: (conv || decodeURIComponent(pathConv)).slice(0, 200) };
    }
    const pathMsg = url.pathname.match(/\/m\/([^/?#]+)/)?.[1];
    if (pathMsg) return { messageId: decodeURIComponent(pathMsg).slice(0, 200), conversationId: "" };
    return null;
  } catch {
    /* not a URL — try the pair / bare forms below */
  }
  const pair = s.match(/^([\w-]{3,200})[:/]([\w-]{3,200})$/);
  if (pair && !s.includes(" ")) return { conversationId: pair[1], messageId: pair[2] };
  if (/^[\w-]{3,200}$/.test(s)) return { messageId: s, conversationId: "" };
  return null;
}

export function createCollection(name: string, now = Date.now()): BookmarkCollection {
  return { id: collectionId(), name: name.trim().slice(0, 60) || "Untitled", items: [], createdAt: now };
}

export function renameCollection(collections: BookmarkCollection[], id: string, name: string): BookmarkCollection[] {
  return collections.map((c) => (c.id === id ? { ...c, name: name.trim().slice(0, 60) || c.name } : c));
}

export function deleteCollection(collections: BookmarkCollection[], id: string): BookmarkCollection[] {
  return collections.filter((c) => c.id !== id);
}

/** Add (or refresh) a bookmark in a collection. Dedupes by message id. */
export function addBookmark(
  collections: BookmarkCollection[],
  collectionId_: string,
  item: { messageId: string; conversationId?: string; snippet?: string },
  now = Date.now(),
): BookmarkCollection[] {
  const entry: BookmarkItem = {
    id: bookmarkId(),
    messageId: item.messageId.slice(0, 200),
    conversationId: (item.conversationId ?? "").slice(0, 200),
    snippet: (item.snippet ?? "").slice(0, 500),
    addedAt: now,
  };
  return collections.map((c) => {
    if (c.id !== collectionId_) return c;
    const kept = c.items.filter((i) => i.messageId !== entry.messageId);
    return { ...c, items: [entry, ...kept].slice(0, MAX_ITEMS) };
  });
}

export function removeBookmark(collections: BookmarkCollection[], collectionId_: string, itemId: string): BookmarkCollection[] {
  return collections.map((c) => (c.id === collectionId_ ? { ...c, items: c.items.filter((i) => i.id !== itemId) } : c));
}

/** Plain-text export of every collection, for notes / sharing. */
export function collectionsToText(collections: BookmarkCollection[]): string {
  const lines: string[] = [];
  for (const c of collections) {
    lines.push(`# ${c.name} (${c.items.length})`);
    for (const i of c.items) {
      const where = i.conversationId ? ` [chat ${i.conversationId}]` : "";
      lines.push(`- ${i.snippet || "(no snippet saved)"}${where} — msg ${i.messageId}`);
    }
    lines.push("");
  }
  return lines.join("\n").trim();
}
