"use client";

/**
 * Staff notices (slate 2026-12-23) — the inbox that closes the 1.51 gap:
 * when staff Warn a member, the warning now actually reaches them. Backed by
 * the staff_notices table + RPCs (migration 20261223235900_slate23); every
 * call fails soft (empty inbox, sends report failure) until it is applied.
 */
import { supabase } from "./supabase.ts";

export type StaffNotice = {
  id: number;
  kind: "warn" | "notice" | "action" | string;
  title: string;
  body: string;
  ref: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
  created_by: string | null;
  from_name: string | null;
  from_username: string | null;
};

export type NoticeInbox = { unread: number; notices: StaffNotice[] };

const EMPTY: NoticeInbox = { unread: 0, notices: [] };

export async function loadNoticeInbox(limit = 50): Promise<NoticeInbox> {
  try {
    const { data, error } = await supabase.rpc("my_staff_notices", { p_limit: limit });
    if (error || !data) return EMPTY;
    const d = data as { unread?: number; notices?: StaffNotice[] };
    return { unread: d.unread ?? 0, notices: Array.isArray(d.notices) ? d.notices : [] };
  } catch {
    return EMPTY;
  }
}

export async function markNoticeRead(id: number | null): Promise<void> {
  try {
    await supabase.rpc("mark_staff_notice_read", { p_id: id });
  } catch {
    /* fail-soft: badges simply stay until the next successful mark */
  }
}

/** Staff → member. Returns the notice id, or null when refused/unavailable. */
export async function sendStaffNotice(
  userId: string,
  kind: "warn" | "notice" | "action",
  title: string,
  body: string,
  ref: Record<string, unknown> = {},
): Promise<number | null> {
  try {
    const { data, error } = await supabase.rpc("send_staff_notice", {
      p_user: userId,
      p_kind: kind,
      p_title: title.slice(0, 160),
      p_body: body.slice(0, 2000),
      p_ref: ref,
    });
    if (error) return null;
    return typeof data === "number" ? data : null;
  } catch {
    return null;
  }
}

export const NOTICE_KIND_META: Record<string, { label: string; emoji: string }> = {
  warn: { label: "Warning", emoji: "⚠️" },
  notice: { label: "Staff notice", emoji: "📣" },
  action: { label: "Account action", emoji: "🛡️" },
};
