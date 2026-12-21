"use client";

import { useEffect, useRef, useState } from "react";
import { useAppearance } from "@/store/appearance";
import { prefs } from "@/lib/prefs";
import { bannerStyle } from "@/lib/profileLook";
import { profileBgKind } from "@/lib/soundFx";
import { cn } from "@/lib/utils";
import { connectionHints, effectiveDataSaver } from "@/lib/dataSaver";
import { mediaPolicy } from "@/lib/netCore";
import { useNetStatus } from "@/lib/netStatus";

/**
 * Profile background media: color/gradient, still image, animated
 * GIF, or MP4/WebM video (≤15s, muted + loop + playsInline).
 * Video only autoplays on profile surfaces, pauses for Reduce
 * motion / prefers-reduced-motion / othersProfileFx off, and
 * lazy-loads (preload=metadata) so lists stay light.
 */
export default function ProfileBackground({
  url,
  color,
  fallback,
  className,
}: {
  url?: string | null;
  color?: string | null;
  fallback?: string | null;
  className?: string;
}) {
  const reduceMotion = useAppearance((s) => s.reduceMotion);
  const saver = useAppearance((s) => effectiveDataSaver(s.dataSaverChoice, connectionHints()));
  const effectiveType = useNetStatus((s) => s.effectiveType);
  const online = useNetStatus((s) => s.online);
  const [osReduced, setOsReduced] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const kind = profileBgKind(url);
  // Network-aware (1.31.0): one media policy decides — Data Saver or a
  // 2g-class link means gradient only; 3g loads stills but never
  // autoplays video backgrounds.
  const policy = mediaPolicy({ saver, effectiveType, online });
  const still = saver || !policy.autoplayVideo || reduceMotion || osReduced || prefs().othersProfileFx === false;
  const gradientOnly = saver || !policy.autoplayVideo && policy.imageWidth <= 480;

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const read = () => setOsReduced(mq.matches);
    read();
    mq.addEventListener("change", read);
    return () => mq.removeEventListener("change", read);
  }, []);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (still) v.pause();
    else void v.play().catch(() => {});
  }, [still, url]);

  // Data Saver / very slow link: gradient only — the GIF/MP4/image bytes never load.
  if (gradientOnly) return <div className={cn("bg-cover bg-center", className)} style={bannerStyle(null, color, fallback)} aria-hidden="true" />;
  if (kind === "video" && url) {
    return (
      <div className={cn("relative overflow-hidden", className)} style={bannerStyle(null, color, fallback)}>
        <video
          ref={videoRef}
          src={url}
          className="absolute inset-0 h-full w-full object-cover"
          muted
          loop
          playsInline
          autoPlay={!still}
          preload="metadata"
          aria-hidden="true"
        />
      </div>
    );
  }
  return <div className={cn("bg-cover bg-center", className)} style={bannerStyle(url, color, fallback)} aria-hidden="true" />;
}
