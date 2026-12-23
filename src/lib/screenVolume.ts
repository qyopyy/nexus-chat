/**
 * Screen-share volume (1.44.0) — pure gain logic.
 *
 * A screen share carries its own audio (system / tab audio) on a
 * separate stream from the sharer's microphone. Until 1.44.0 both went
 * through the single per-user gain, so the only way to turn a loud
 * share down was to turn the *person* down. Now every peer has two
 * independent gains:
 *
 *   voice  — the mic (user volume 0–400%, local mute, and the
 *            participant's own mute — which is ABSOLUTE: a muted
 *            participant is silent for everyone, no exceptions)
 *   screen — the share's audio, via screenShareGain (0–200%, its own
 *            mute, silenced by deafen like everything else)
 *
 * Changing one never touches the other. Screen volume is a per-call
 * session setting: it is kept in the call store only, never persisted.
 */

/** Screen-share volume ceiling: 200%. */
export const MAX_SCREEN_VOLUME = 2;

export function clampScreenVolume(v: number): number {
  if (!Number.isFinite(v)) return 1;
  return Math.max(0, Math.min(MAX_SCREEN_VOLUME, v));
}

/**
 * The gain a viewer actually hears for one participant's microphone.
 * Mute is absolute: if the participant muted themselves, or the viewer
 * locally muted them, the gain is 0 — for every viewer, founder
 * included. (Founder listen-in was removed in 1.61.0.)
 */
export function voiceGain(opts: { participantMuted: boolean; localMuted: boolean; userVolume: number }): number {
  if (opts.localMuted) return 0;
  if (opts.participantMuted) return 0;
  return opts.userVolume;
}

/** The gain a viewer actually hears for one participant's screen-share audio. */
export function screenShareGain(opts: { volume: number; muted: boolean; deafened: boolean }): number {
  if (opts.muted || opts.deafened) return 0;
  return clampScreenVolume(opts.volume);
}

export type PeerAudioGains = { voice: number; screen: number };

/**
 * Both gains for one peer, computed side by side so the independence
 * is testable: screen settings never change the voice gain, and voice
 * settings (user volume / local mute / the participant's own mute)
 * never change the screen gain. Deafen is the one shared switch — it
 * silences everything the viewer hears, share audio included (the
 * voice side is handled by the master gain, this keeps the screen
 * node consistent on its own).
 */
export function peerAudioGains(opts: {
  participantMuted: boolean;
  localMuted: boolean;
  userVolume: number;
  screenVolume: number;
  screenMuted: boolean;
  deafened: boolean;
}): PeerAudioGains {
  return {
    voice: voiceGain({
      participantMuted: opts.participantMuted,
      localMuted: opts.localMuted,
      userVolume: opts.userVolume,
    }),
    screen: screenShareGain({ volume: opts.screenVolume, muted: opts.screenMuted, deafened: opts.deafened }),
  };
}
