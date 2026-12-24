"use client";

import { memo, useEffect, useState } from "react";
import { useApp } from "@/store/app";
import { profilePhotoUrl } from "@/lib/imageFit";
import { cn, initials } from "@/lib/utils";
import { usePrefs } from "@/lib/prefs";
import { avatarShapeStyle } from "@/lib/nightly25Profile";

const STATUS_COLOR: Record<string, string> = {
  online: "bg-ok",
  idle: "bg-idle",
  dnd: "bg-dnd",
  offline: "bg-faint",
};

type Props = {
  userId?: string | null;
  name?: string | null;
  color?: string | null;
  url?: string | null;
  size?: number;
  showStatus?: boolean;
  /** tailwind ring color class matching the background the avatar sits on */
  ringClass?: string;
  speaking?: boolean;
  className?: string;
  square?: boolean;
  /** override the profile's decoration (e.g. live preview); "" = none */
  decoration?: string | null;
  /** hide decorations for tiny avatars */
  plain?: boolean;
};

function Avatar({
  userId,
  name,
  color,
  url,
  size = 40,
  showStatus = false,
  ringClass = "ring-side",
  speaking = false,
  className,
  square = false,
  decoration,
  plain = false,
}: Props) {
  const profile = useApp((s) => (userId ? s.profiles[userId] : undefined));
  const status = useApp((s) => (userId ? s.presence[userId]?.status ?? "offline" : "offline"));
  const label = name ?? profile?.display_name ?? "?";
  const bg = color ?? profile?.avatar_color ?? "#5865F2";
  const img = profilePhotoUrl(url ?? profile?.avatar_url);
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    setBroken(false);
  }, [img]);
  const dot = Math.max(10, Math.round(size * 0.3));
  const deco = plain ? null : decoration !== undefined ? decoration : profile?.avatar_decoration;
  // Avatar frame shapes (v1.87.0): your own avatar renders in your picked
  // shape on this device; everyone else keeps the classic circle.
  const myId = useApp((s) => s.userId);
  const myShape = usePrefs((s) => s.avatarShape);
  const shapeStyle = userId && userId === myId && !square ? avatarShapeStyle(myShape) : undefined;

  return (
    <div
      className={cn("relative shrink-0", deco && `deco deco-${deco}`, className)}
      style={{ width: size, height: size, ["--deco-w" as string]: `${Math.max(2, Math.round(size * 0.05))}px` }}
    >
      <div
        className={cn(
          "grid size-full select-none place-items-center overflow-hidden font-semibold text-white transition-shadow",
          square ? "rounded-2xl" : shapeStyle ? "" : "rounded-full",
          speaking && "speaking-ring",
        )}
        style={{ background: img && !broken ? undefined : `linear-gradient(135deg, ${bg}, ${bg}cc)`, fontSize: size * 0.38, ...shapeStyle }}
      >
        {img && !broken ? (
          <img src={img} alt="" width={size} height={size} loading={size >= 64 ? "eager" : "lazy"} decoding="async" fetchPriority={size >= 64 ? "high" : "low"} className="size-full object-cover" onError={() => setBroken(true)} />
        ) : (
          initials(label)
        )}
      </div>
      {showStatus && (
        <span
          className={cn("absolute right-0 bottom-0 rounded-full ring-[3px]", STATUS_COLOR[status], ringClass)}
          style={{ width: dot, height: dot }}
        />
      )}
    </div>
  );
}

export default memo(Avatar);

export function StatusDot({ userId, className }: { userId: string; className?: string }) {
  const status = useApp((s) => s.presence[userId]?.status ?? "offline");
  return <span className={cn("inline-block size-2.5 rounded-full", STATUS_COLOR[status], className)} />;
}

export function statusLabel(status: string | undefined) {
  switch (status) {
    case "online":
      return "Online";
    case "idle":
      return "Idle";
    case "dnd":
      return "Do Not Disturb";
    default:
      return "Offline";
  }
}
