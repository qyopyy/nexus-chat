export { cleanPrefs } from "./projectPrefsCheck";
import { errorText, supabase } from "./supabase";
import { cleanPrefs } from "./projectPrefsCheck";

export async function saveProjectPrefs(input: { accent: string; quietStart: number; quietEnd: number }) {
  const row = cleanPrefs(input);
  if (!row) return { error: "Check the accent and the hours." };
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { error: "Sign in first." };
  const { error } = await supabase.from("project_prefs").upsert({
    user_id: data.user.id,
    accent: row.accent,
    quiet_start: row.quietStart,
    quiet_end: row.quietEnd,
    updated_at: new Date().toISOString(),
  });
  return { error: error ? errorText(error) : null };
}
