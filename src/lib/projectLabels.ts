export { cleanLabel } from "./projectLabelsCheck";
import { errorText, supabase } from "./supabase";
import { cleanLabel } from "./projectLabelsCheck";

export async function saveLabel(input: { conversationId: string; label: string; color: string }) {
  const row = cleanLabel(input);
  if (!row) return { error: "Use a conversation id, a short label, and one of the colors." };
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { error: "Sign in first." };
  const { error } = await supabase.from("chat_labels").upsert({
    user_id: data.user.id,
    conversation_id: row.conversationId,
    label: row.label,
    color: row.color,
  });
  return { error: error ? errorText(error) : null };
}
