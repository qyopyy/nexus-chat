const SHORTENERS = ["bit.ly", "tinyurl.com", "t.co", "grabify.link", "cutt.ly"];

export function linkWarning(raw: string): string | null {
  const text = raw.trim();
  if (!text) return "Paste a link first.";
  let url: URL;
  try { url = new URL(text); } catch { return "That is not a full link."; }
  if (url.protocol !== "https:") return "Only an https link is treated as ready to open.";
  const host = url.hostname.toLowerCase();
  if (SHORTENERS.includes(host)) return "This host hides the destination. Open it only if you already trust who sent it.";
  if (/login|verify|secure|wallet/i.test(host) && !host.endsWith("nexusproject.cc")) return "The host name looks like a sign-in page on another site.";
  return null;
}
