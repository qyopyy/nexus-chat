import { errorText, supabase } from "./supabase";
import { cleanUuid } from "./projectUuid";
export { cleanUuid };

export async function saveBookmark(input: { messageId: string; note: string }) {
  const messageId = cleanUuid(input.messageId);
  if (!messageId) return { error: "That message id is not valid." };
  const note = input.note.trim().slice(0, 280);
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { error: "Sign in first." };
  const { error } = await supabase.from("message_bookmarks").upsert({ user_id: data.user.id, message_id: messageId, note });
  return { error: error ? errorText(error) : null };
}
