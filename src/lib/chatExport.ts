// Chat export: render a conversation as plain text or a standalone HTML
// page and save it through saveFile. Formatters are pure; the fetch/save
// helpers lazy-import their dependencies so tests stay light.

export type ExportMessage = {
  id?: string;
  author_id: string;
  content: string | null;
  created_at: string;
  reply_to_id?: string | null;
  attachment_name?: string | null;
  attachment_url?: string | null;
};

export type NameOf = (authorId: string) => string;

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function stamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export function exportFileName(title: string, ext: string): string {
  const clean = (title || "")
    .replace(/[/\\?%*:|"<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80)
    .replace(/\.+$/, "");
  const e = ext.replace(/^\./, "").toLowerCase() || "txt";
  return `${clean || "chat"} chat export.${e}`;
}

export function formatChatTxt(messages: ExportMessage[], nameOf: NameOf, title: string): string {
  const lines: string[] = [`Chat export: ${title}`, `Messages: ${messages.length}`, ""];
  for (const m of messages) {
    const reply = m.reply_to_id ? " (in reply to an earlier message)" : "";
    lines.push(`[${stamp(m.created_at)}] ${nameOf(m.author_id)}${reply}:`);
    if (m.content) lines.push(m.content);
    if (m.attachment_url || m.attachment_name) lines.push(`[Attachment: ${m.attachment_name ?? "file"}${m.attachment_url ? ` — ${m.attachment_url}` : ""}]`);
    lines.push("");
  }
  return lines.join("\n");
}

export function formatChatHtml(messages: ExportMessage[], nameOf: NameOf, title: string): string {
  const rows = messages
    .map((m) => {
      const reply = m.reply_to_id ? `<div class="reply">↩ in reply to an earlier message</div>` : "";
      const body = m.content ? `<div class="body">${escapeHtml(m.content).replace(/\n/g, "<br>")}</div>` : "";
      const att =
        m.attachment_url || m.attachment_name
          ? `<div class="att">📎 ${m.attachment_url ? `<a href="${escapeHtml(m.attachment_url)}">${escapeHtml(m.attachment_name ?? "Attachment")}</a>` : escapeHtml(m.attachment_name ?? "Attachment")}</div>`
          : "";
      return `<article><header><strong>${escapeHtml(nameOf(m.author_id))}</strong> <time>${escapeHtml(stamp(m.created_at))}</time></header>${reply}${body}${att}</article>`;
    })
    .join("\n");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)} — chat export</title>
<style>body{font-family:system-ui,sans-serif;max-width:720px;margin:2rem auto;padding:0 1rem;background:#111;color:#eee}article{padding:.6rem 0;border-bottom:1px solid #333}header time{color:#999;font-size:.85em}.reply{color:#999;font-size:.85em}.att a{color:#6ab0ff}</style>
</head><body><h1>${escapeHtml(title)}</h1><p>${messages.length} messages</p>
${rows}
</body></html>`;
}

const EXPORT_COLUMNS = "id,content,author_id,conversation_id,created_at,reply_to_id,attachment_name,attachment_type,attachment_url,deleted_at";

export async function fetchConversationForExport(conversationId: string, cap = 2000): Promise<ExportMessage[]> {
  const { supabase } = await import("./supabase");
  const { decryptMessages } = await import("./e2ee");
  const out: ExportMessage[] = [];
  for (let offset = 0; offset < cap; offset += 500) {
    const take = Math.min(500, cap - offset);
    const { data, error } = await supabase
      .from("messages")
      .select(EXPORT_COLUMNS)
      .eq("conversation_id", conversationId)
      .is("deleted_at", null)
      .order("created_at", { ascending: true })
      .range(offset, offset + take - 1);
    if (error) throw error;
    const rows = (data ?? []) as ExportMessage[];
    const decoded = (await decryptMessages(rows as never)) as unknown as ExportMessage[];
    out.push(...decoded);
    if (rows.length < take) break;
  }
  return out;
}

export async function downloadChatExport(conversationId: string, title: string, nameOf: NameOf, format: "txt" | "html"): Promise<number> {
  const messages = await fetchConversationForExport(conversationId);
  const text = format === "html" ? formatChatHtml(messages, nameOf, title) : formatChatTxt(messages, nameOf, title);
  const { saveBlob } = await import("./saveFile");
  await saveBlob(new Blob([text], { type: format === "html" ? "text/html" : "text/plain" }), exportFileName(title, format));
  return messages.length;
}
