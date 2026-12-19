"use client";

import { useEffect, useState } from "react";
import { CAR_SAFETY_NOTICE, isTeslaUserAgent, teslaTheaterUrl } from "@/lib/carMode";
import { setCarPreference, useCarMode, useCarPreference } from "@/lib/useCarMode";
import { useT } from "@/lib/i18n/store";
import { cn } from "@/lib/utils";

const NOTICE_KEY = "nexus.carNotice";

/** Short passenger / parked reminder. Dismissed for this browser session. */
export function CarNotice() {
  const car = useCarMode();
  const t = useT();
  const [open, setOpen] = useState(false);
  const [tesla, setTesla] = useState(false);

  useEffect(() => {
    if (!car) {
      setOpen(false);
      document.documentElement.removeAttribute("data-car-notice");
      return;
    }
    setTesla(isTeslaUserAgent(navigator.userAgent));
    let show = true;
    try {
      show = sessionStorage.getItem(NOTICE_KEY) !== "1";
    } catch {
      show = true;
    }
    setOpen(show);
    if (show) document.documentElement.setAttribute("data-car-notice", "1");
    else document.documentElement.removeAttribute("data-car-notice");
  }, [car]);

  if (!open) return null;

  const dismiss = () => {
    try {
      sessionStorage.setItem(NOTICE_KEY, "1");
    } catch {
      /* private mode */
    }
    setOpen(false);
    document.documentElement.removeAttribute("data-car-notice");
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[70] flex justify-center px-3 pt-2">
      <div className="pointer-events-auto flex max-w-4xl flex-wrap items-center gap-3 rounded-2xl bg-black/92 px-4 py-2 text-white shadow-2xl ring-1 ring-white/25">
        <p className="min-w-0 flex-1 text-base font-semibold leading-snug">{t(CAR_SAFETY_NOTICE)}</p>
        {tesla && (
          <button
            type="button"
            className="min-h-14 rounded-full bg-white px-4 text-base font-bold text-black"
            onClick={() => {
              window.location.href = teslaTheaterUrl(window.location.href);
            }}
          >
            {t("Full screen")}
          </button>
        )}
        <button type="button" className="min-h-14 rounded-full bg-white/15 px-4 text-base font-bold" onClick={dismiss}>
          {t("OK")}
        </button>
      </div>
    </div>
  );
}

/** Settings → Accessibility. Auto follows the Tesla browser. */
export function CarModeSetting() {
  const t = useT();
  const pref = useCarPreference();
  const car = useCarMode();
  const options: { id: "auto" | "on" | "off"; label: string }[] = [
    { id: "auto", label: "Auto" },
    { id: "on", label: "On" },
    { id: "off", label: "Off" },
  ];
  return (
    <div className="mb-4">
      <div className="mb-1 font-medium">{t("Car layout")}</div>
      <p className="mb-2 text-sm text-sub">
        {t("Large type and touch targets for the Tesla browser. It turns on by itself in the car. Bookmark /car, or add ?car=1 on a computer. Off ignores the car browser until you choose Auto. The /car bookmark still opens the car layout.")}
      </p>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            onClick={() => setCarPreference(option.id)}
            className={cn("min-h-14 rounded-full px-5 text-base font-bold", pref === option.id ? "bg-accent text-white" : "bg-side")}
          >
            {t(option.label)}
          </button>
        ))}
      </div>
      <p className="mt-2 text-sm font-semibold">{car ? t("Car layout is on.") : t("Car layout is off.")}</p>
    </div>
  );
}
