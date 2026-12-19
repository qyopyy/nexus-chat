/** Result of a boolean Supabase RPC used to decide whether a call may start. */
export type RpcBool = {
  data: boolean | null;
  error: { code?: string; message?: string } | null;
};

/** True when PostgREST or Postgres says that function is not installed. */
export function missingDatabaseFunction(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === "PGRST202" || error.code === "42883" || /could not find the function|does not exist/i.test(error.message ?? "");
}

/** True when a table, column, or function from an unapplied migration is missing. */
export function schemaNotReady(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (missingDatabaseFunction(error)) return true;
  return error.code === "42703" || error.code === "42P01" || error.code === "PGRST204" || error.code === "PGRST205"
    || /schema cache/i.test(error.message ?? "");
}

export type CallGate = "allow" | "closed" | "retry";

/**
 * PIN rooms use pin_call_topic_allowed. A direct or group call is not a PIN room.
 * When that function is not installed, membership (can_access_topic) is the same
 * check the live call channel already enforces. Any other error stays a retry
 * so a network failure does not open the call.
 */
export function decideCallAccess(pin: RpcBool, membership: RpcBool | null): CallGate {
  if (!pin.error) return pin.data ? "allow" : "closed";
  if (!missingDatabaseFunction(pin.error)) return "retry";
  if (!membership || membership.error) return "retry";
  return membership.data ? "allow" : "closed";
}
