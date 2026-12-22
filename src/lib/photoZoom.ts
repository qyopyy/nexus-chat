/**
 * Pure zoom/pan maths for the photo viewer (AttachViewer).
 *
 * The viewer renders the image with `transform: translate(tx, ty) scale(s)`
 * (transform-only, so gestures stay on the compositor). Coordinates: tx/ty
 * are pixel offsets from the centred position; focal points are given as
 * pixel offsets from the stage centre. Keeping the maths here makes it
 * unit-testable and reusable by any other photo surface.
 */

export type ZoomState = { scale: number; tx: number; ty: number };
export type Size = { w: number; h: number };
export type Point = { x: number; y: number };

export const MIN_SCALE = 1;
export const MAX_SCALE = 4;
export const TOGGLE_SCALE = 2.5;

export const IDENTITY_ZOOM: ZoomState = { scale: 1, tx: 0, ty: 0 };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Clamp scale to [1, 4] and pan so the scaled image can never be dragged
 * past its own edge: per axis, the offset may not exceed half the overflow
 * (scaled content size minus viewport size). At scale 1 the image is always
 * centred (no pan).
 */
export function clampZoom(z: ZoomState, view: Size, content: Size): ZoomState {
  const scale = clamp(z.scale, MIN_SCALE, MAX_SCALE);
  if (scale <= MIN_SCALE || view.w <= 0 || view.h <= 0 || content.w <= 0 || content.h <= 0) {
    return { scale, tx: 0, ty: 0 };
  }
  const maxX = Math.max(0, (content.w * scale - view.w) / 2);
  const maxY = Math.max(0, (content.h * scale - view.h) / 2);
  return { scale, tx: clamp(z.tx, -maxX, maxX), ty: clamp(z.ty, -maxY, maxY) };
}

/**
 * Zoom to `targetScale` keeping the focal point (offset from stage centre)
 * stationary on screen: the content point under the focal stays under it.
 */
export function zoomAt(z: ZoomState, focal: Point, targetScale: number, view: Size, content: Size): ZoomState {
  const scale = clamp(targetScale, MIN_SCALE, MAX_SCALE);
  if (scale === z.scale) return clampZoom(z, view, content);
  const k = scale / z.scale;
  return clampZoom(
    {
      scale,
      tx: focal.x - (focal.x - z.tx) * k,
      ty: focal.y - (focal.y - z.ty) * k,
    },
    view,
    content,
  );
}

/** Double-tap / double-click: 1× ⇄ 2.5× around the tapped point. */
export function toggleZoom(z: ZoomState, focal: Point, view: Size, content: Size): ZoomState {
  if (z.scale > MIN_SCALE + 0.01) return { ...IDENTITY_ZOOM };
  return zoomAt(z, focal, TOGGLE_SCALE, view, content);
}

/** Mouse wheel: exponential zoom (deltaY < 0 zooms in), clamped. */
export function wheelZoom(z: ZoomState, focal: Point, deltaY: number, view: Size, content: Size): ZoomState {
  const factor = Math.exp(-deltaY * 0.0016);
  return zoomAt(z, focal, z.scale * factor, view, content);
}

/** Pinch: scale by the ratio of the current two-finger distance to the start distance. */
export function pinchZoom(z: ZoomState, startScale: number, startDistance: number, distance: number, focal: Point, view: Size, content: Size): ZoomState {
  if (startDistance <= 0) return clampZoom(z, view, content);
  return zoomAt(z, focal, startScale * (distance / startDistance), view, content);
}

/** Pan by a pixel delta (dragging while zoomed). */
export function panBy(z: ZoomState, dx: number, dy: number, view: Size, content: Size): ZoomState {
  if (z.scale <= MIN_SCALE) return clampZoom(z, view, content);
  return clampZoom({ scale: z.scale, tx: z.tx + dx, ty: z.ty + dy }, view, content);
}

export const isZoomed = (z: ZoomState) => z.scale > MIN_SCALE + 0.01;
