import { saveUrl, type SaveResult } from "@/lib/saveFile";

/**
 * Save a (possibly signed/cross-origin) attachment to the device.
 * iOS: share sheet (Save Image → Photos, Save to Files). Desktop: download.
 * Returns the save result; "ready" means tap Save once more (iOS gesture rule).
 */
export async function downloadAttachment(url: string, filename: string): Promise<SaveResult> {
  return saveUrl(url, filename || "download");
}
