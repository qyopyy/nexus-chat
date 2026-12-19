"use client";

/** Shared first-paint / session / hub loading screen. */
export default function BootScreen({ label = "Loading Nexus" }: { label?: string }) {
  return (
    <div className="grid h-full min-h-40 w-full place-items-center bg-rail px-6" role="status" aria-live="polite" aria-label={label}>
      <div className="flex flex-col items-center gap-4">
        <div className="relative grid size-14 place-items-center">
          <span className="absolute inset-0 animate-ping rounded-full bg-accent/20" />
          <span className="size-11 animate-spin rounded-full border-[3px] border-accent/25 border-t-accent" />
        </div>
        <div className="text-center">
          <p className="text-sm font-semibold tracking-tight text-txt">{label}</p>
          <p className="mt-1 text-xs text-sub">Getting chats, friends, and settings ready</p>
        </div>
      </div>
    </div>
  );
}

export function HubSkeleton({ label = "Loading" }: { label?: string }) {
  return (
    <div className="flex h-full min-h-40 w-full flex-col bg-chat" role="status" aria-live="polite" aria-label={label}>
      <div className="flex h-12 shrink-0 items-center gap-3 border-b border-black/20 px-4">
        <div className="size-8 animate-pulse rounded-full bg-white/10" />
        <div className="h-3 w-28 animate-pulse rounded-full bg-white/10" />
      </div>
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-3 px-4 py-5">
        <div className="h-11 animate-pulse rounded-xl bg-white/5" />
        <div className="h-24 animate-pulse rounded-2xl bg-white/5" />
        <div className="h-24 animate-pulse rounded-2xl bg-white/[.04]" />
        <div className="h-16 animate-pulse rounded-2xl bg-white/[.03]" />
      </div>
    </div>
  );
}
