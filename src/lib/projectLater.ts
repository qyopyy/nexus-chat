import { errorText, supabase } from "./supabase";
import { cleanUuid } from "./projectUuid";

export async function saveLater(messageIdRaw: string) {
  const messageId = cleanUuid(messageIdRaw);
  if (!messageId) return { error: "That message id is not valid." };
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { error: "Sign in first." };
  const { error } = await supabase.from("read_later").upsert({ user_id: data.user.id, message_id: messageId });
  return { error: error ? errorText(error) : null };
}
