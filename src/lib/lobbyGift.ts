/**
 * Lobby Christmas gift (December 2026): a one-off present waiting in the
 * Home lobby for every signed-in user. Inside is a song — Martin's "Main" —
 * shipped as a static asset at LOBBY_GIFT_SRC.
 *
 * State is per user, on-device (the same localStorage pattern the other
 * Home cards use): "unopened" until they tap the present, "opened" once
 * the wrap is off (the card becomes a compact player), "dismissed" once
 * they close the player — and dismissed stays dismissed, so the card
 * never nags on later visits. Nothing plays before the open tap.
 */

export type LobbyGiftState = "unopened" | "opened" | "dismissed";

export const LOBBY_GIFT_SRC = "/audio/main-christmas-gift.mp3";
export const LOBBY_GIFT_TITLE = "Main";
export const LOBBY_GIFT_ARTIST = "Martin";

const key = (userId: string) => `nexus.lobbyGift.2026:${userId}`;

/** Pure state machine, unit-tested: opening only unwraps an unopened
 *  present; dismissing works from any state and is final. */
export function nextLobbyGiftState(current: LobbyGiftState, action: "open" | "dismiss"): LobbyGiftState {
  if (action === "dismiss") return "dismissed";
  return current === "unopened" ? "opened" : current;
}

export function parseLobbyGiftState(raw: string | null | undefined): LobbyGiftState {
  return raw === "opened" || raw === "dismissed" ? raw : "unopened";
}

export function loadLobbyGift(userId: string | null | undefined): LobbyGiftState {
  if (!userId || typeof localStorage === "undefined") return "unopened";
  try {
    return parseLobbyGiftState(localStorage.getItem(key(userId)));
  } catch {
    return "unopened";
  }
}

export function saveLobbyGift(userId: string | null | undefined, state: LobbyGiftState) {
  if (!userId || typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(key(userId), state);
  } catch {
    /* storage unavailable — the card just resets next visit */
  }
}

/** mm:ss for the player's time readout. */
export function giftTimeLabel(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
