export { cleanUntil } from "./projectMutesCheck";
import { errorText, supabase } from "./supabase";
import { cleanUuid } from "./projectUuid";
import { cleanUntil } from "./projectMutesCheck";

export async function saveMute(input: { conversationId: string; until: string }) {
  const conversationId = cleanUuid(input.conversationId);
  const until = cleanUntil(input.until);
  if (!conversationId || !until) return { error: "Use a conversation id and a future time." };
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { error: "Sign in first." };
  const { error } = await supabase.from("conversation_mutes").upsert({
    user_id: data.user.id,
    conversation_id: conversationId,
    until,
  });
  return { error: error ? errorText(error) : null };
}
