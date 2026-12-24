/**
 * Argument shapes for Bump RPCs whose server side has overloaded variants.
 *
 * `bump_get_profile` exists on the server as (p_user uuid, p_password text).
 * An older (p_user uuid) overload also survived on the live database, so a
 * call that omits `p_password` is ambiguous and PostgREST refuses it with
 * "Could not choose the best candidate function" — that is what broke the
 * Wump People tab. Always sending both arguments (null when there is no
 * password) names exactly one candidate, on databases with either or both
 * overloads installed. An empty password is the same as no password: the
 * function treats both as "no attempt".
 */
export function bumpProfileArgs(userId: string, password?: string | null): { p_user: string; p_password: string | null } {
  return { p_user: userId, p_password: password ? password : null };
}
