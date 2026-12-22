import { connectionHints, effectiveDataSaver } from "./dataSaver";
import { mediaPolicy } from "./netCore";
import { useAppearance } from "@/store/appearance";

/** Warm the hubs people jump to most so chat → Wump / Music / Settings feels instant. */
export function prefetchPrimaryHubs() {
  if (typeof window === "undefined") return () => {};
  // Data Saver / slow link: never spend roaming data warming hubs nobody opened.
  const saver = effectiveDataSaver(useAppearance.getState().dataSaverChoice, connectionHints());
  const hints = connectionHints();
  if (!mediaPolicy({ saver, effectiveType: hints.effectiveType, online: navigator.onLine }).prefetch) return () => {};
  const warm = () => {
    void import("@/components/bump/BumpHub");
    void import("@/components/music/MusicHub");
    void import("@/components/modals/SettingsModal");
    void import("@/components/apps/AppsHub");
    // 1.43.0 ping pass: Games and Studio are the other two one-tap jumps
    // from chat — warm them on idle too (still never under Data Saver).
    void import("@/components/games/GamesHub");
    void import("@/components/studio/Studio");
  };
  const ric = window.requestIdleCallback;
  if (typeof ric === "function") {
    const id = ric(warm, { timeout: 2500 });
    return () => window.cancelIdleCallback(id);
  }
  const t = window.setTimeout(warm, 1200);
  return () => window.clearTimeout(t);
}
