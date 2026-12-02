export { cleanReply } from "./projectRepliesCheck";
import { errorText, supabase } from "./supabase";
import { cleanReply } from "./projectRepliesCheck";

export async function saveReply(input: { title: string; body: string }) {
  const row = cleanReply(input);
  if (!row) return { error: "The title can be 40 characters and the reply 500." };
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { error: "Sign in first." };
  const { error } = await supabase.from("saved_replies").insert({ user_id: data.user.id, title: row.title, body: row.body });
  return { error: error ? errorText(error) : null };
}
