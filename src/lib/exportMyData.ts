"use client";

/**
 * Export my data (v1.66.0) — a client-side JSON bundle of the user's own
 * data: profile, appearance + chat prefs, chat folders, the scheduled
 * queue, saved messages, saved Wump places and Wump's local stores.
 * Assembled entirely on the device from data the client already reads;
 * nothing extra is fetched from anyone else, and no message bodies from
 * other people are included beyond your own saved messages.
 */

import { supabase } from "./supabase";
import { useApp } from "@/store/app";
import { usePrefs } from "@/store/prefs";
import { useSpacePrefs } from "@/lib/spacePrefs";
import { loadLocal as loadScheduledLocal } from "./scheduledMessages";
import { listSavedMessages } from "./chatDelight";
import { wumpListSavedPlaces } from "./wumpPlaces";
import { saveBlob } from "./saveFile";

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

export async function buildMyDataBundle(): Promise<{ bundle: Record<string, unknown>; sections: string[] }> {
  const state = useApp.getState();
  const userId = state.userId;
  const sections: string[] = [];
  const bundle: Record<string, unknown> = {
    exportedAt: new Date().toISOString(),
    app: "Nexus",
    note: "Your data, assembled on this device from your own account and local stores.",
  };

  if (userId) {
    bundle.profile = state.profiles[userId] ?? null;
    sections.push("profile");
    const { data: auth } = await supabase.auth.getUser();
    if (auth.user) {
      bundle.account = { id: auth.user.id, email: auth.user.email ?? null, createdAt: auth.user.created_at, providers: auth.user.app_metadata?.providers ?? [] };
      sections.push("account");
    }
  }

  bundle.chatPrefs = usePrefs.getState();
  bundle.spacePrefs = useSpacePrefs.getState();
  sections.push("settings");

  bundle.scheduledMessages = loadScheduledLocal();
  sections.push("scheduled messages");

  try {
    const saved = await listSavedMessages(200);
    bundle.savedMessages = saved;
    sections.push("saved messages");
  } catch {
    bundle.savedMessages = [];
  }

  try {
    bundle.wumpSavedPlaces = await wumpListSavedPlaces();
    sections.push("Wump saved places");
  } catch {
    bundle.wumpSavedPlaces = [];
  }

  bundle.wumpLocal = {
    trips: readJson("nexus.wump.trips.v1"),
    collections: readJson("nexus.wump.collections.v1"),
    snapshots: readJson("nexus.wump.snapshots.v1"),
    visits: readJson("nx.wump.visits"),
    achievements: readJson("nexus.wump.achievements.v1"),
  };
  sections.push("Wump local data");

  return { bundle, sections };
}

/** The assembled bundle as a downloadable JSON blob (v1.72.0: also used by Drive's backup helper, which saves the same file into Drive). */
export async function buildMyDataBlob(): Promise<{ blob: Blob; name: string; sections: string[] }> {
  const { bundle, sections } = await buildMyDataBundle();
  const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
  return { blob, name: `nexus-my-data-${new Date().toISOString().slice(0, 10)}.json`, sections };
}

export async function exportMyData(): Promise<{ ok: boolean; sections: string[] }> {
  const { blob, name, sections } = await buildMyDataBlob();
  await saveBlob(blob, name).catch(() => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  });
  return { ok: true, sections };
}
