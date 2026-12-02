export { cleanStatus } from "./projectStatusCheck";
import { errorText, supabase } from "./supabase";
import { cleanStatus } from "./projectStatusCheck";

export async function saveStatus(input: { emoji: string; text: string }) {
  const row = cleanStatus(input);
  if (!row) return { error: "Write a short status, up to 80 characters." };
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { error: "Sign in first." };
  const { error } = await supabase.from("user_status").upsert({
    user_id: data.user.id,
    emoji: row.emoji,
    text: row.text,
    updated_at: new Date().toISOString(),
  });
  return { error: error ? errorText(error) : null };
}
