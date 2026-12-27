"use client";

// Nexus Snap (1.109.1): the share link of a snap that is already in Nexus Drive. A link can fail for reasons that have
// nothing to do with the photo or video, so a failure is an answer here, never an exception: nobody above may take
// "no link" for "not uploaded" and send the file again, or delete it.
import { createShare, shareLink, type VaultShare } from "./protect";

export type SnapLinkResult = { share: VaultShare | null; /** "" when it could not be made yet */ link: string; linkError: string | null };

export async function linkForSnap(fileId: string, o: { expiryHours: number | null; maxDownloads: number | null; download: boolean }): Promise<SnapLinkResult> {
  try {
    const share = await createShare(fileId, { expiresInHours: o.expiryHours, maxDownloads: o.maxDownloads, password: "", download: o.download });
    return { share, link: shareLink(share), linkError: null };
  } catch (e) {
    return { share: null, link: "", linkError: e instanceof Error && e.message ? e.message : "Couldn't make a link" };
  }
}
