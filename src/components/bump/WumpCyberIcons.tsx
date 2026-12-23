/**
 * Wump Cyberpunk icon set (v1.65.0) — designed inline SVGs replacing the
 * emoji category markers. Stroke-based, neon cyan on dark glass.
 */

const PATHS: Record<string, string> = {
  coffee: '<path d="M4 9h12v6a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5V9Z"/><path d="M16 10h2a2.5 2.5 0 0 1 0 5h-2"/><path d="M7 3.5c0 1 .8 1.2.8 2M11 3.5c0 1 .8 1.2.8 2"/>',
  food: '<path d="M4 10a8 8 0 0 1 16 0Z"/><path d="M3 13h18"/><path d="M5 17h14"/><path d="M12 5.5V4"/>',
  bars: '<path d="M4 4h16l-8 9-8-9Z"/><path d="M12 13v6"/><path d="M8 21h8"/><path d="M7 7.5h10"/>',
  parks: '<path d="M12 3 6 10h3l-4 6h14l-4-6h3L12 3Z"/><path d="M12 16v5"/>',
  transit: '<rect x="5" y="3" width="14" height="13" rx="3"/><path d="M5 10h14"/><path d="M9 20l1.5-4M15 20l-1.5-4"/><circle cx="9" cy="13" r=".6" fill="currentColor"/><circle cx="15" cy="13" r=".6" fill="currentColor"/>',
  shops: '<path d="M4 8l1.5-4h13L20 8"/><path d="M4 8h16v3a2.7 2.7 0 0 1-5.3 0 2.7 2.7 0 0 1-5.4 0A2.7 2.7 0 0 1 4 11V8Z"/><path d="M6 14.5V21h12v-6.5"/>',
  charging: '<path d="M13 2 4.5 13.5H11L9.5 22 19 10h-6.5L13 2Z"/>',
  fuel: '<path d="M5 21V6a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v15"/><path d="M3 21h14"/><path d="M15 9l3 3v5a2 2 0 0 0 4 0V9.5L19 6"/><path d="M8 8h4v4H8z"/>',
  music: '<path d="M9 18V6l10-2v11"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="15" r="2.5"/>',
  wifi: '<path d="M3 10a13 13 0 0 1 18 0"/><path d="M6 13.5a8.5 8.5 0 0 1 12 0"/><path d="M9 17a4 4 0 0 1 6 0"/><circle cx="12" cy="20" r=".8" fill="currentColor"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6L12 16.7l-5.4 2.9 1.1-6L3.2 9.4l6.1-.8L12 3Z"/>',
  heart: '<path d="M12 20.5C7 16.5 3.5 13.3 3.5 9.6A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 8.5 2.6c0 3.7-3.5 6.9-8.5 10.9Z"/>',
  bolt: '<path d="M13 2 4.5 13.5H11L9.5 22 19 10h-6.5L13 2Z"/>',
  home: '<path d="m4 11 8-7 8 7"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/>',
  work: '<rect x="3" y="8" width="18" height="12" rx="2"/><path d="M9 8V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v3"/><path d="M3 13h18"/>',
  gem: '<path d="M7 3h10l4 6-9 12L3 9l4-6Z"/><path d="M3 9h18M12 21 8 9l2.5-6M12 21 16 9l-2.5-6"/>',
  beacon: '<circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="10" opacity=".55"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="3.5"/>',
};

export function catSvgInner(id: string): string {
  return PATHS[id] ?? PATHS.star;
}

/** Raw SVG markup for Leaflet divIcons (neon disc + glyph). */
export function catMarkerSvg(id: string, active = false): string {
  const bg = active ? "#ff2bd6" : "#0b0a1a";
  const ring = active ? "#ffd7f6" : "#00e5ff";
  return `<div style="width:36px;height:36px;border-radius:999px;display:grid;place-items:center;background:${bg};box-shadow:0 0 0 2px ${ring},0 0 16px ${active ? "rgba(255,43,214,.65)" : "rgba(0,229,255,.55)"},0 6px 16px rgba(0,0,0,.45)"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#eafcff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${catSvgInner(id)}</svg></div>`;
}

export function CyberCatIcon({ id, className }: { id: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className ?? "size-4"}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      dangerouslySetInnerHTML={{ __html: catSvgInner(id) }}
    />
  );
}
