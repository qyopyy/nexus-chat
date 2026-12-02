export { cleanAudit } from "./projectAuditCheck";
import { errorText, supabase } from "./supabase";
import { cleanAudit } from "./projectAuditCheck";

export async function saveAudit(input: { action: string; detail: string }) {
  const row = cleanAudit(input);
  if (!row) return { error: "Pick one of the listed actions." };
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { error: "Sign in first." };
  const { error } = await supabase.from("project_audit").insert({ user_id: data.user.id, action: row.action, detail: row.detail });
  return { error: error ? errorText(error) : null };
}
