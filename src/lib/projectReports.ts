export { cleanReport } from "./projectReportsCheck";
import { errorText, supabase } from "./supabase";
import { cleanReport } from "./projectReportsCheck";

export async function saveReport(input: { url: string; reason: string }) {
  const row = cleanReport(input);
  if (!row) return { error: "Use an https link and a reason of 280 characters or fewer." };
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { error: "Sign in first." };
  const { error } = await supabase.from("link_reports").insert({ user_id: data.user.id, url: row.url, reason: row.reason });
  return { error: error ? errorText(error) : null };
}
