import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { authenticatedRequest } from "@/lib/soundcloudServer";
import { emailConfigured, fileCopyMail, sendMail } from "@/lib/supportMail";
import { EMAIL_LINK_EXPIRY_HOURS, deliveryModeFor, formatFileSize, validateEmail } from "@/lib/driveEmail";
import { SITE } from "@/lib/seo";

/**
 * Nexus Drive "Email a copy" (Drive → a file's ⋯ menu → Email a copy).
 *
 *   POST /api/drive/email-copy { fileId, email }
 *
 * Auth is the caller's Supabase session (Bearer); the vault_files lookup runs
 * on that session, so RLS scopes it to files the caller owns — nobody can
 * email out someone else's file. Files up to 10 MB are sent as a real
 * attachment through Resend (the same provider as support mail); bigger
 * files get a fresh 7-day share link (vault_share_create) emailed instead.
 *
 * Email is optional infrastructure: without RESEND_API_KEY in Vercel the
 * route answers 503 { error: "setup-pending" } and the Drive UI says so,
 * mirroring the support-mail pattern.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" };
const BUCKET = "user-vault";

export async function POST(req: Request) {
  const limited = rateLimit(req, "drive-email-copy", 10, 10 * 60_000);
  if (limited) return limited;
  const auth = await authenticatedRequest(req);
  if (!auth) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: noStore });

  const body = (await req.json().catch(() => null)) as { fileId?: unknown; email?: unknown } | null;
  const fileId = typeof body?.fileId === "string" ? body.fileId : "";
  if (!fileId) return NextResponse.json({ error: "Which file?" }, { status: 400, headers: noStore });
  const check = validateEmail(body?.email);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400, headers: noStore });

  if (!emailConfigured()) {
    return NextResponse.json({ error: "setup-pending" }, { status: 503, headers: noStore });
  }

  // Own files only — RLS already scopes this select to the caller; the
  // owner check is belt-and-braces so a row can never leak across accounts.
  const { data: file } = await auth.client
    .from("vault_files")
    .select("id, owner_id, path, name, mime, bytes")
    .eq("id", fileId)
    .maybeSingle();
  if (!file || (file as { owner_id: string }).owner_id !== auth.user.id) {
    return NextResponse.json({ error: "That file isn't in your Drive." }, { status: 404, headers: noStore });
  }
  const f = file as { path: string; name: string; bytes: number };

  const { data: profile } = await auth.client.from("profiles").select("display_name, username").eq("id", auth.user.id).maybeSingle();
  const senderName =
    (profile as { display_name?: string; username?: string } | null)?.display_name ||
    (profile as { username?: string } | null)?.username ||
    auth.user.email?.split("@")[0] ||
    "Someone";

  const mode = deliveryModeFor(f.bytes);
  const sizeLabel = formatFileSize(f.bytes);

  if (mode === "attachment") {
    const { data: blob, error } = await auth.client.storage.from(BUCKET).download(f.path);
    if (error || !blob) {
      return NextResponse.json({ error: "Couldn't read that file from Drive. Try again." }, { status: 500, headers: noStore });
    }
    const content = Buffer.from(await blob.arrayBuffer()).toString("base64");
    const mail = fileCopyMail({ senderName, fileName: f.name, sizeLabel, mode });
    const sent = await sendMail(check.email, mail.subject, mail.html, mail.text, [{ filename: f.name, content }]);
    if (!sent) return NextResponse.json({ error: "The email provider couldn't send that. Try again in a bit." }, { status: 502, headers: noStore });
    return NextResponse.json({ ok: true, mode, to: check.email }, { headers: noStore });
  }

  // Link mode: mint a download-allowed share that expires in 7 days and mail
  // the /s/<token> link. Current RPC takes p_bg (1.37.0); fall back to the
  // original 5-arg signature like createShare does in reverse.
  const expires = new Date(Date.now() + EMAIL_LINK_EXPIRY_HOURS * 3600_000).toISOString();
  const base = { p_file: fileId, p_expires: expires, p_max: null, p_password: null, p_download: true };
  let share = await auth.client.rpc("vault_share_create", { ...base, p_bg: null });
  if (share.error && /p_bg/i.test(share.error.message ?? "")) {
    share = await auth.client.rpc("vault_share_create", base);
  }
  if (share.error || !share.data) {
    return NextResponse.json({ error: "Couldn't create a download link for that file." }, { status: 500, headers: noStore });
  }
  const link = `${SITE.url}/s/${(share.data as { token: string }).token}`;
  const mail = fileCopyMail({ senderName, fileName: f.name, sizeLabel, mode, link, expiresHours: EMAIL_LINK_EXPIRY_HOURS });
  const sent = await sendMail(check.email, mail.subject, mail.html, mail.text);
  if (!sent) return NextResponse.json({ error: "The email provider couldn't send that. Try again in a bit." }, { status: 502, headers: noStore });
  return NextResponse.json({ ok: true, mode, to: check.email, linkExpiresAt: expires }, { headers: noStore });
}
