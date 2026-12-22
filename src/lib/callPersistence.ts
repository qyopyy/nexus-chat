/**
 * Call persistence across views (1.43.0) — pure decisions.
 *
 * The call engine (src/lib/call.ts) is a module-level singleton created
 * once by AppShell's initCallEngine: peers, the realtime channel and the
 * whole Web Audio graph live *above* the view router, so switching
 * between Chat / Dashboard / Studio / Apps only unmounts call *chrome*
 * (the stage), never the call. These helpers pin the rules so no future
 * view work can quietly reintroduce a teardown:
 *
 *  - view switches never tear a call down;
 *  - tab visibility never tears a call down (a hidden tab keeps the call;
 *    coming back just resumes the AudioContext);
 *  - while you're away from the call's own conversation, a persistent
 *    floating call bar stands in for the stage, on desktop too (mobile
 *    already had MobileCallBar).
 */

export type CallViewContext = {
  /** call store status */
  status: string;
  /** conversation the live call belongs to */
  callConversationId: string | null;
  /** conversation currently on screen (null in hubs) */
  viewConversationId: string | null;
  /** active hub (studio, apps, games, …) or null in chat */
  hub: string | null;
};

export function callIsActive(status: string | null | undefined): boolean {
  return !!status && status !== "idle";
}

/** Leaving a view (chat → hub, hub → chat, chat → other chat) must never end the call. */
export function teardownOnViewSwitch(): false {
  return false;
}

/** A hidden/backgrounded tab keeps its call; nothing about visibility ends it. */
export function teardownOnVisibilityChange(_hidden: boolean): false {
  return false;
}

/** What to do when the tab becomes visible again mid-call. */
export function onVisibilityReturn(hidden: boolean, status: string | null | undefined): "resume-audio" | "none" {
  return !hidden && callIsActive(status) ? "resume-audio" : "none";
}

/**
 * Show the persistent floating call bar when a call is live and the user
 * is NOT looking at the call's own full stage: they're in a hub, on the
 * home list, or reading a different conversation.
 */
export function showPersistentCallBar(ctx: CallViewContext): boolean {
  if (!callIsActive(ctx.status) || !ctx.callConversationId) return false;
  if (ctx.hub) return true;
  return ctx.viewConversationId !== ctx.callConversationId;
}
