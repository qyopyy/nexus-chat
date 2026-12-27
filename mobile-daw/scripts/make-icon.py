#!/usr/bin/env python3
"""Draws the 999 Studio app icon.

    python3 mobile-daw/scripts/make-icon.py            # redraws every icon file in place
    python3 mobile-daw/scripts/make-icon.py out.png    # only the 1024 px drawing, to look at

Needs cairocffi, numpy and opencv-python (only to redraw the icon; the builds just read the PNG).
The picture is an original drawing: three nines built from a ring and a swept tail, over the
studio's violet sky, underlined by one track of regions in the studio's track colours.
The 1024 px file is RGB with no alpha, which is what the App Store asks for.
"""
import math
import random
import sys

import cairocffi as cairo
import cv2
import numpy as np

S = 1024


def rgb(h, a=1.0):
    h = h.lstrip("#")
    return (int(h[0:2], 16) / 255, int(h[2:4], 16) / 255, int(h[4:6], 16) / 255, a)


def surface_to_bgr(surf):
    buf = np.frombuffer(surf.get_data(), np.uint8).reshape(S, S, 4)
    return buf[:, :, :3].copy()  # cairo ARGB32 is BGRA in memory on little-endian machines


def bgr_to_surface(img):
    bgra = np.dstack([img, np.full((S, S), 255, np.uint8)])
    return cairo.ImageSurface.create_for_data(bytearray(bgra.tobytes()), cairo.FORMAT_ARGB32, S, S)


# --- the sky ---------------------------------------------------------------
def draw_sky(ctx):
    g = cairo.RadialGradient(S * 0.5, S * 0.40, 40, S * 0.5, S * 0.46, S * 0.82)
    g.add_color_stop_rgba(0.0, *rgb("#47209c"))
    g.add_color_stop_rgba(0.45, *rgb("#2a1168"))
    g.add_color_stop_rgba(1.0, *rgb("#0b0422"))
    ctx.set_source(g)
    ctx.paint()

    # the band of the galaxy, lower left to upper right
    ctx.save()
    ctx.translate(S * 0.52, S * 0.40)
    ctx.rotate(math.radians(-24))
    ctx.scale(1.0, 0.30)
    band = cairo.RadialGradient(0, 0, 0, 0, 0, S * 0.62)
    band.add_color_stop_rgba(0.0, *rgb("#c79bff", 0.46))
    band.add_color_stop_rgba(0.35, *rgb("#9a5cff", 0.24))
    band.add_color_stop_rgba(1.0, *rgb("#9a5cff", 0.0))
    ctx.set_source(band)
    ctx.arc(0, 0, S * 0.62, 0, math.tau)
    ctx.fill()
    ctx.restore()

    # stars: more of them along the band
    rnd = random.Random(999)
    for _ in range(150):
        along = rnd.gauss(0, 0.30)
        across = rnd.gauss(0, 0.085) if rnd.random() < 0.6 else rnd.uniform(-0.6, 0.6)
        a = math.radians(-24)
        x = S * (0.52 + along * math.cos(a) - across * math.sin(a))
        y = S * (0.40 + along * math.sin(a) + across * math.cos(a))
        if not (0 <= x < S and 0 <= y < S):
            continue
        radius = rnd.choice([1.2, 1.2, 1.6, 1.6, 2.1, 2.8])
        ctx.set_source_rgba(1, 1, 1, rnd.uniform(0.28, 0.9))
        ctx.arc(x, y, radius, 0, math.tau)
        ctx.fill()

    # the lower part goes dark so the track of regions has something to sit on
    low = cairo.LinearGradient(0, S * 0.56, 0, S)
    low.add_color_stop_rgba(0.0, *rgb("#07021a", 0.0))
    low.add_color_stop_rgba(1.0, *rgb("#07021a", 0.78))
    ctx.set_source(low)
    ctx.paint()


# --- the nines -------------------------------------------------------------
R = 104.0       # the ring's middle radius
W = 56.0        # stroke
GAP = 14.0
TAIL = 2.2      # the tail's radius, in ring radii
SWEEP = 63.0    # how far round the tail goes, in degrees
GLYPH = 2 * R + W
BLOCK = 3 * GLYPH + 2 * GAP
LEFT = (S - BLOCK) / 2
TOP = 306.0
CY = TOP + W / 2 + R


def nine_path(ctx, cx, cy):
    ctx.new_sub_path()
    ctx.arc(cx, cy, R, 0, math.tau)
    ctx.new_sub_path()
    ctx.arc(cx + R - TAIL * R, cy, TAIL * R, 0, math.radians(SWEEP))


def nines(ctx):
    ctx.set_line_width(W)
    ctx.set_line_cap(cairo.LINE_CAP_BUTT)
    for i in range(3):
        nine_path(ctx, LEFT + W / 2 + R + i * (GLYPH + GAP), CY)


def nines_bottom():
    return CY + (TAIL * R + W / 2) * math.sin(math.radians(SWEEP))


def draw_glow(img, alpha):
    small = cv2.resize(alpha, (S // 4, S // 4), interpolation=cv2.INTER_AREA)
    wide = cv2.resize(cv2.GaussianBlur(small, (0, 0), 16), (S, S), interpolation=cv2.INTER_LINEAR)
    near = cv2.resize(cv2.GaussianBlur(small, (0, 0), 5), (S, S), interpolation=cv2.INTER_LINEAR)
    glow = cv2.addWeighted(wide, 0.58, near, 0.30, 0)
    colour = np.array([255, 96, 150], np.float32) / 255  # B, G, R: a violet
    layer = (glow[:, :, None].astype(np.float32) * colour).astype(np.uint8)
    return cv2.add(img, layer)


def draw_nines(ctx):
    g = cairo.LinearGradient(0, TOP, 0, nines_bottom())
    g.add_color_stop_rgba(0.0, *rgb("#ffffff"))
    g.add_color_stop_rgba(0.55, *rgb("#efe6ff"))
    g.add_color_stop_rgba(1.0, *rgb("#c3a8ff"))
    ctx.set_source(g)
    nines(ctx)
    ctx.stroke()


# --- one track of regions ---------------------------------------------------
REGIONS = [("#ff4a3d", 150), ("#39a2ff", 252), ("#b57bff", 168), ("#ffc531", 0)]  # the last one takes what is left
BAR_H = 38.0
BAR_GAP = 12.0


def rounded(ctx, x, y, w, h, r):
    ctx.new_sub_path()
    ctx.arc(x + w - r, y + r, r, -math.pi / 2, 0)
    ctx.arc(x + w - r, y + h - r, r, 0, math.pi / 2)
    ctx.arc(x + r, y + h - r, r, math.pi / 2, math.pi)
    ctx.arc(x + r, y + r, r, math.pi, 3 * math.pi / 2)
    ctx.close_path()


def draw_regions(ctx):
    y = nines_bottom() + 62
    x = LEFT
    fixed = sum(w for _, w in REGIONS) + BAR_GAP * (len(REGIONS) - 1)
    for colour, w in REGIONS:
        w = w or BLOCK - fixed
        rounded(ctx, x, y, w, BAR_H, 13)
        ctx.set_source_rgba(*rgb(colour))
        ctx.fill()
        x += w + BAR_GAP


def draw(scale=1.0):
    """The whole icon. A scale under 1 shrinks the nines and the regions towards the middle and leaves
    the sky full size: that is the maskable icon, whose edges a round or squircle mask may cut."""
    sky = cairo.ImageSurface(cairo.FORMAT_ARGB32, S, S)
    draw_sky(cairo.Context(sky))
    marks = cairo.ImageSurface(cairo.FORMAT_ARGB32, S, S)
    m = cairo.Context(marks)
    m.translate(S / 2, S / 2)
    m.scale(scale, scale)
    m.translate(-S / 2, -S / 2)
    m.set_source_rgba(1, 1, 1, 1)
    nines(m)
    m.stroke()
    img = draw_glow(surface_to_bgr(sky), np.frombuffer(marks.get_data(), np.uint8).reshape(S, S, 4)[:, :, 3])
    surf = bgr_to_surface(img)
    ctx = cairo.Context(surf)
    ctx.translate(S / 2, S / 2)
    ctx.scale(scale, scale)
    ctx.translate(-S / 2, -S / 2)
    draw_nines(ctx)
    draw_regions(ctx)
    return np.frombuffer(surf.get_data(), np.uint8).reshape(S, S, 4)[:, :, :3].copy()


def save(img, path, size=S):
    out = img if size == S else cv2.resize(img, (size, size), interpolation=cv2.INTER_AREA)
    cv2.imwrite(path, out)  # three channels: no alpha


def main():
    full = draw()
    if len(sys.argv) > 1:
        save(full, sys.argv[1])
        return
    import os

    root = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
    save(full, os.path.join(root, "mobile-daw", "resources", "icon-1024.png"))
    save(full, os.path.join(root, "public", "daw-icon.png"), 512)
    save(full, os.path.join(root, "public", "daw-icon-192.png"), 192)
    save(full, os.path.join(root, "public", "daw-apple-touch-icon.png"), 180)
    save(draw(0.74), os.path.join(root, "public", "daw-icon-maskable-512.png"), 512)


if __name__ == "__main__":
    main()
