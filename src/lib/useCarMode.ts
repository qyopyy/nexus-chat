"use client";

import { useEffect, useState } from "react";
import {
  CAR_LOCATION_EVENT,
  CAR_MODE_EVENT,
  CAR_STORAGE_KEY,
  type CarLocationKind,
  type CarPreference,
  carLocationNotice,
  readCarPreference,
  resolveCarMode,
} from "@/lib/carMode";
import { useIsMobile } from "@/lib/useMobile";

function applyCarClass(on: boolean) {
  const root = document.documentElement;
  root.classList.toggle("car-mode", on);
  if (on) root.setAttribute("data-car", "1");
  else root.removeAttribute("data-car");
}

function currentCarMode() {
  return resolveCarMode({
    ua: navigator.userAgent,
    search: window.location.search,
    pathname: window.location.pathname,
    preference: readCarPreference(localStorage),
  });
}

let historyWatched = false;

/** Next.js changes the URL with pushState, which does not fire popstate. */
function watchHistory() {
  if (historyWatched || typeof history === "undefined") return;
  historyWatched = true;
  for (const name of ["pushState", "replaceState"] as const) {
    const original = history[name];
    history[name] = function (this: History, ...args: Parameters<typeof original>) {
      const result = original.apply(this, args);
      window.dispatchEvent(new Event(CAR_MODE_EVENT));
      return result;
    };
  }
}

/** Car layout is on. Starts false so server and client markup match, then follows the boot class. */
export function useCarMode() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const read = () => {
      const next = currentCarMode();
      applyCarClass(next);
      setOn(next);
    };
    watchHistory();
    read();
    window.addEventListener(CAR_MODE_EVENT, read);
    window.addEventListener("popstate", read);
    return () => {
      window.removeEventListener(CAR_MODE_EVENT, read);
      window.removeEventListener("popstate", read);
    };
  }, []);
  return on;
}

export function useCarPreference() {
  const [pref, setPref] = useState<CarPreference>("auto");
  useEffect(() => {
    const read = () => setPref(readCarPreference(localStorage));
    read();
    window.addEventListener(CAR_MODE_EVENT, read);
    return () => window.removeEventListener(CAR_MODE_EVENT, read);
  }, []);
  return pref;
}

/**
 * Phone layout, except in car mode. A Tesla screen is a wide landscape touchscreen,
 * and a narrow viewport must not collapse it into the phone stack.
 */
export function useCompactNav() {
  const mobile = useIsMobile();
  const car = useCarMode();
  return mobile && !car;
}

export function setCarPreference(pref: CarPreference) {
  try {
    localStorage.setItem(CAR_STORAGE_KEY, pref);
  } catch {
    /* private mode */
  }
  const url = new URL(window.location.href);
  const onCarPath = url.pathname === "/car" || url.pathname.startsWith("/car/");
  if (pref === "off" && onCarPath) {
    window.location.assign("/?car=0");
    return;
  }
  if (pref === "off") url.searchParams.set("car", "0");
  else if (pref === "on") url.searchParams.set("car", "1");
  else url.searchParams.delete("car");
  window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  window.dispatchEvent(new Event(CAR_MODE_EVENT));
}

export function publishCarLocation(kind: CarLocationKind) {
  const note = carLocationNotice(kind);
  if (typeof window === "undefined") return note;
  if (!document.documentElement.classList.contains("car-mode")) return note;
  window.dispatchEvent(new CustomEvent(CAR_LOCATION_EVENT, { detail: note }));
  return note;
}
