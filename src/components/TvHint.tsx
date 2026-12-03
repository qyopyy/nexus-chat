"use client";

import { useEffect, useState } from "react";

/** Apple TV shell: larger focus rings and a one-line remote hint. */
export default function TvHint() {
  const [tv, setTv] = useState(false);
  useEffect(() => {
    const on = /NexusTV|Apple\s?TV/i.test(navigator.userAgent);
    if (!on) return;
    document.documentElement.classList.add("nx-tv");
    setTv(true);
  }, []);
  if (!tv) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[80] bg-black/70 px-8 py-3 text-center text-lg text-white">
      Swipe the clickpad to move. Click to open. Menu goes back.
    </div>
  );
}
