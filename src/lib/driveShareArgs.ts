// Nexus Drive share links (1.109.1): what the database function vault_share_create is asked for.
//
// PostgREST finds a function by the names of the arguments it is sent. The background (p_bg) came with a later database
// update, so on a database without it a request that names p_bg, even as null, is answered with "could not find the
// function" and no link is made at all. That is why p_bg is only named when a background was picked.

export type ShareOptions<Bg = unknown> = { expiresInHours: number | null; maxDownloads: number | null; password: string; download: boolean; bg?: Bg | null };

export function shareArgs(fileId: string, o: ShareOptions, now = Date.now()) {
  return {
    p_file: fileId,
    p_expires: o.expiresInHours ? new Date(now + o.expiresInHours * 3600_000).toISOString() : null,
    p_max: o.maxDownloads || null,
    p_password: o.password || null,
    p_download: o.download,
  };
}

/** Does this answer mean "the database has no such function (with these arguments)"? */
export function isMissingShareFn(error: unknown): boolean {
  const e = error as { code?: string; message?: string } | null;
  if (!e) return false;
  return e.code === "PGRST202" || e.code === "42883" || /could not find the function|schema cache/i.test(e.message ?? "");
}
