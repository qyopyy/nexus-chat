import { connectionHints, effectiveDataSaver } from "./dataSaver";
import { useAppearance } from "@/store/appearance";

/** Warm the hubs people jump to most so chat → Wump / Music / Settings feels instant. */
export function prefetchPrimaryHubs() {
  if (typeof window === "undefined") return () => {};
  // Data Saver: never spend roaming data warming hubs nobody opened.
  if (effectiveDataSaver(useAppearance.getState().dataSaverChoice, connectionHints())) return () => {};
  const warm = () => {
    void import("@/components/bump/BumpHub");
    void import("@/components/music/MusicHub");
    void import("@/components/modals/SettingsModal");
    void import("@/components/apps/AppsHub");
  };
  const ric = window.requestIdleCallback;
  if (typeof ric === "function") {
    const id = ric(warm, { timeout: 2500 });
    return () => window.cancelIdleCallback(id);
  }
  const t = window.setTimeout(warm, 1200);
  return () => window.clearTimeout(t);
}
