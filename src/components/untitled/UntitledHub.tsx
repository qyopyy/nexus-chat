"use client";

// Cutroom (internal: untitled) — the frame around its screens: header, the screen
// in view, and the player along the bottom. The screens themselves:
//   CutHome     your cuts
//   CutProject  one cut: tracks, share links, listens
//   CutPeople   a profile, and Explore
// Reworked in 1.109.0; the shared buttons and sheets are in CutUi.

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Compass, LogOut } from "lucide-react";
import { useApp } from "@/store/app";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import Avatar from "@/components/ui/Avatar";
import { CUTROOM, loadPlayerPrefs, untitledBack, untitledGo, untitledHome, useUntitled } from "@/lib/untitled";
import PlayerBar from "./PlayerBar";
import CutHome from "./CutHome";
import CutProject from "./CutProject";
import { CutExplore, CutProfile } from "./CutPeople";
import { Btn, ConfirmSheet, IconBtn, focusRing } from "./CutUi";

export default function UntitledHub({ mobile, standalone }: { mobile?: boolean; standalone?: boolean }) {
  const stack = useUntitled((s) => s.stack);
  const route = stack[stack.length - 1];
  const [playerHeight, setPlayerHeight] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const onHeight = useCallback((px: number) => setPlayerHeight(px), []);

  useEffect(() => loadPlayerPrefs(), []);

  const back = stack.length > 1;
  const leaveCutroom = () => useApp.setState(mobile ? { hub: null, mobileTab: "music" } : { hub: "music" });

  return (
    <div className="relative flex h-full min-h-0 flex-col text-[#f4f1ea]" style={{ background: "#070709" }} data-cutroom>
      <div aria-hidden className="pointer-events-none absolute inset-0 opacity-40" style={{ background: "radial-gradient(ellipse at 30% 0%,rgba(196,165,116,0.18),transparent 50%)" }} />

      <header className={cn("relative z-10 flex shrink-0 items-center gap-1 border-b border-white/[0.06] px-2", mobile ? "pt-safe-3 pb-2" : "h-14")}>
        {back ? (
          <IconBtn label="Back" onClick={untitledBack} data-cut-back>
            <ArrowLeft className="size-5" />
          </IconBtn>
        ) : standalone ? (
          <span className="grid size-10 place-items-center font-serif text-xl text-[#c4a574] max-md:size-11" aria-hidden>
            ♩
          </span>
        ) : (
          <IconBtn label="Back to Music" onClick={leaveCutroom} data-cut-leave>
            <ArrowLeft className="size-5" />
          </IconBtn>
        )}
        <button type="button" onClick={() => untitledHome()} className={cn("min-h-10 rounded-lg px-1.5 font-serif text-xl tracking-tight max-md:min-h-11", focusRing)} title="Your cuts" data-cut-brand>
          {CUTROOM}
        </button>
        <div className="ml-auto flex items-center gap-1">
          <Btn variant={route.view === "explore" ? "soft" : "ghost"} icon={<Compass className="size-4" />} onClick={() => route.view !== "explore" && untitledGo({ view: "explore" })} aria-current={route.view === "explore" ? "page" : undefined} data-cut-explore-link>
            Explore
          </Btn>
          <MeButton />
          {standalone && (
            <IconBtn label="Sign out" onClick={() => setLeaving(true)} data-cut-signout>
              <LogOut className="size-4.5" />
            </IconBtn>
          )}
        </div>
      </header>

      <main className="relative z-10 min-h-0 flex-1 overflow-y-auto px-4" style={{ paddingBottom: playerHeight + 40 }} data-cut-main>
        {route.view === "home" && <CutHome />}
        {route.view === "project" && <CutProject key={route.id} id={route.id} />}
        {route.view === "profile" && <CutProfile key={route.username} username={route.username} />}
        {route.view === "explore" && <CutExplore />}
      </main>

      <PlayerBar onHeight={onHeight} />

      <ConfirmSheet open={leaving} title="Sign out of Cutroom?" body="Your cuts stay in your account. Notes, pins and where you left each track stay on this device." confirmLabel="Sign out" onConfirm={() => supabase.auth.signOut({ scope: "local" })} onClose={() => setLeaving(false)} testId="cut-signout-sheet" />
    </div>
  );
}

function MeButton() {
  const me = useApp((s) => s.userId);
  const p = useApp((s) => (me ? s.profiles[me] : null));
  const onProfile = useUntitled((s) => {
    const top = s.stack[s.stack.length - 1];
    return !!p && top.view === "profile" && top.username === p.username;
  });
  if (!me || !p) return null;
  return (
    <button type="button" onClick={() => !onProfile && untitledGo({ view: "profile", username: p.username })} aria-label={`Your profile, @${p.username}`} title={`Your profile, @${p.username}`} aria-current={onProfile ? "page" : undefined} className={cn("grid size-10 place-items-center rounded-full transition hover:bg-white/[0.08] max-md:size-11 motion-reduce:transition-none", onProfile && "bg-white/[0.08]", focusRing)} data-cut-me>
      <Avatar userId={me} size={28} />
    </button>
  );
}
