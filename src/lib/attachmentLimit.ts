/** Chat and server attachments. Everyone: 1 GB. Admins and the owner: no per-file cap. */

export const CHAT_ATTACHMENT_MAX = 1024 * 1024 * 1024;

/** Rank 3 is admin, 4 is owner. */
export function chatAttachmentCap(rank: number): number | null {
  return rank >= 3 ? null : CHAT_ATTACHMENT_MAX;
}

export function chatAttachmentBlock(size: number, rank: number): string | null {
  if (!Number.isFinite(size) || size < 0) return "That file has no readable size.";
  if (size === 0) return "That file is empty.";
  const cap = chatAttachmentCap(rank);
  if (cap == null || size <= cap) return null;
  return "Chat files can be up to 1 GB. Admins are not limited.";
}

/** Resumable uploads start at 6 MB, which matches the storage chunk size. */
export function useResumableUpload(size: number) {
  return Number.isFinite(size) && size >= 6 * 1024 * 1024;
}
