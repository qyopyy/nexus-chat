/** Plain-text copy of a Link page, one block per button. */

export function linkListText(links: { label?: string | null; url?: string | null }[]): string {
  return links
    .map((link) => {
      const url = (link.url ?? "").trim();
      if (!url) return "";
      const label = (link.label ?? "").trim();
      return label && label !== url ? `${label}\n${url}` : url;
    })
    .filter(Boolean)
    .join("\n\n");
}
