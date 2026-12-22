"use client";

// Home-screen widget bridge (web side). The web app builds a small snapshot of the
// newest chats + unread counts and hands it to the native shell, which stores it in the
// App Group container the WidgetKit extension reads. Without the native plugin (browser,
// desktop, older shells) this is a no-op apart from the localStorage copy — the widget
// arrives with the next phone-app build, as What's New says.

import { buildWidgetSnapshot, snapshotJson, type ChatLite, type WidgetSnapshot } from "./homeWidgets";

export const WIDGET_SNAPSHOT_KEY = "nexus.widgetSnapshot";

type NexusWidgetPlugin = { setSnapshot?: (opts: { json: string }) => Promise<unknown> };

function plugin(): NexusWidgetPlugin | null {
  if (typeof window === "undefined") return null;
  const cap = (window as unknown as { Capacitor?: { Plugins?: { NexusWidget?: NexusWidgetPlugin } } }).Capacitor;
  return cap?.Plugins?.NexusWidget ?? null;
}

let lastJson = "";

/** Build + store the widget snapshot. Cheap and idempotent: identical JSON is not rewritten. */
export function publishWidgetSnapshot(chats: readonly ChatLite[], unread: Readonly<Record<string, number>>, titleOf: (c: ChatLite) => string): WidgetSnapshot {
  const snap = buildWidgetSnapshot(chats, unread, titleOf);
  const json = snapshotJson(snap);
  if (json !== lastJson) {
    lastJson = json;
    try {
      localStorage.setItem(WIDGET_SNAPSHOT_KEY, json);
    } catch {
      /* private mode */
    }
    const p = plugin();
    if (p?.setSnapshot) void p.setSnapshot({ json }).catch(() => undefined);
  }
  return snap;
}
