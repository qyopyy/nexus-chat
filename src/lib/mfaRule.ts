// When a signed-in account still has to pass its second step (pure, no DOM; mfa.ts asks Supabase and uses this).
//
// There is deliberately no "remember this device" here. Until 1.112.0 the code step offered to skip itself for 30
// days. A session that skipped it stays at Supabase's lower level (aal1), and Supabase ends every lower-level session
// of an account the moment a code is entered anywhere: signing in to one Nexus app signed you out of the others.
// Every session passes the step once instead, and then lasts until you sign out of that app.

export interface Assurance {
  currentLevel: string | null;
  nextLevel: string | null;
}

/** Signed in with a password (or Apple, a passkey, a link), while the account has a second step this session hasn't passed. */
export function needsSecondStep(level: Assurance | null | undefined): boolean {
  return level?.currentLevel === "aal1" && level.nextLevel === "aal2";
}
