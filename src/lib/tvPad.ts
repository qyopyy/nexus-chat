import type { TvCmd } from "./subvita";

function focusable(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>("a[href], button, input, textarea, select, [tabindex]")].filter((el) => {
    if (el.tabIndex < 0) return false;
    const box = el.getBoundingClientRect();
    if (box.width < 8 || box.height < 8) return false;
    const style = getComputedStyle(el);
    return style.visibility !== "hidden" && style.display !== "none";
  });
}

/** Move the highlight to the nearest control in that direction. */
export function focusMove(dir: "up" | "down" | "left" | "right") {
  const nodes = focusable();
  if (!nodes.length) return;
  const current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const origin = current?.getBoundingClientRect() ?? new DOMRect(window.innerWidth / 2, window.innerHeight / 2, 0, 0);
  const ox = origin.left + origin.width / 2;
  const oy = origin.top + origin.height / 2;
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  for (const el of nodes) {
    if (el === current) continue;
    const box = el.getBoundingClientRect();
    const x = box.left + box.width / 2 - ox;
    const y = box.top + box.height / 2 - oy;
    const forward = dir === "up" ? -y : dir === "down" ? y : dir === "left" ? -x : x;
    if (forward < 8) continue;
    const side = dir === "up" || dir === "down" ? Math.abs(x) : Math.abs(y);
    const score = forward + side * 2;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }
  (best ?? nodes[0]).focus();
}

export function applyTvCmd(cmd: TvCmd) {
  if (cmd === "up" || cmd === "down" || cmd === "left" || cmd === "right") {
    focusMove(cmd);
    return;
  }
  if (cmd === "select") {
    if (document.activeElement instanceof HTMLElement) document.activeElement.click();
    return;
  }
  if (cmd === "menu") {
    history.back();
    return;
  }
  const video = document.querySelector("video");
  if (!video) return;
  if (cmd === "play") void video.play();
  if (cmd === "pause") video.pause();
}
