#!/usr/bin/env python3
"""Put watch screenshots in a drawn watch: case, bezel, crown and strap (PNG with alpha).

  python3 tools/watch_frame.py
Reads docs/assets/watch/<name>.png (the screen only), writes docs/assets/watch/framed/<name>.png.
Names starting with "applewatch-" get an Apple Watch-style rectangular case; the rest a round case.
Huawei shots are simulator captures with the simulator's own bezel around the screen: only the
round screen inside is kept (CROP).
"""
import glob, os
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'docs/assets/watch')
OUT = os.path.join(SRC, 'framed')
D = 560                       # screen size in the output
CROP = {'huawei-': 0.925}     # part of the capture that is screen (centre crop)

CASE, CASE_HI, BEZEL, STRAP, STRAP_HI = (58, 61, 70), (118, 122, 134), (8, 8, 10), (38, 40, 46), (54, 57, 65)


def shadow(img, r=34, off=18, alpha=110):
    sh = Image.new('RGBA', img.size, (0, 0, 0, 0))
    a = img.split()[3].point(lambda v: alpha if v else 0)
    sh.putalpha(a)
    sh = sh.filter(ImageFilter.GaussianBlur(r))
    out = Image.new('RGBA', img.size, (0, 0, 0, 0))
    out.alpha_composite(sh, (0, off))
    out.alpha_composite(img)
    return out


def screen(path, round_):
    im = Image.open(path).convert('RGBA')
    name = os.path.basename(path)
    for pre, k in CROP.items():
        if name.startswith(pre):
            w, h = im.size; c = int(min(w, h) * k)
            im = im.crop(((w - c) // 2, (h - c) // 2, (w + c) // 2, (h + c) // 2))
    if round_:
        im = im.resize((D, D), Image.LANCZOS)
        m = Image.new('L', (D, D), 0); ImageDraw.Draw(m).ellipse((0, 0, D - 1, D - 1), fill=255)
    else:
        h = int(D * im.size[1] / im.size[0])
        im = im.resize((D, h), Image.LANCZOS)
        m = Image.new('L', im.size, 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, D - 1, h - 1), int(D * 0.21), fill=255)
    im.putalpha(m)
    return im


def round_watch(scr):
    ring, case = int(D * 0.035), int(D * 0.11)            # black bezel, metal case
    R = D // 2 + ring + case
    W, H = 2 * R + 120, int(2 * R * 1.62)
    img = Image.new('RGBA', (W, H), (0, 0, 0, 0)); g = ImageDraw.Draw(img)
    cx, cy = W // 2 - 20, H // 2
    sw = int(D * 0.62)                                     # strap, top and bottom
    g.rounded_rectangle((cx - sw // 2, 0, cx + sw // 2, H), 60, fill=STRAP)
    for y in range(40, H, 46):
        if abs(y - cy) > R + 10: g.line((cx - sw // 2 + 24, y, cx + sw // 2 - 24, y), fill=STRAP_HI, width=3)
    lug = int(R * 0.22)                                    # lugs joining strap and case
    g.rounded_rectangle((cx - sw // 2 + 6, cy - R - lug, cx + sw // 2 - 6, cy + R + lug), 40, fill=CASE)
    g.rounded_rectangle((cx + R - 14, cy - 34, cx + R + 46, cy + 34), 16, fill=CASE_HI)   # crown
    g.rounded_rectangle((cx + R - 14, cy - 34 - 120, cx + R + 26, cy - 34 - 70), 12, fill=CASE)  # button
    g.ellipse((cx - R, cy - R, cx + R, cy + R), fill=CASE)
    g.ellipse((cx - R + 6, cy - R + 6, cx + R - 6, cy + R - 6), outline=CASE_HI, width=5)
    r2 = D // 2 + ring
    g.ellipse((cx - r2, cy - r2, cx + r2, cy + r2), fill=BEZEL)
    img.alpha_composite(scr, (cx - D // 2, cy - D // 2))
    return img


def apple_watch(scr):
    sw_, sh_ = scr.size
    m = int(D * 0.075)                                     # case around the screen
    cw, ch = sw_ + 2 * m, sh_ + 2 * m
    W, H = cw + 160, int(ch * 1.75)
    img = Image.new('RGBA', (W, H), (0, 0, 0, 0)); g = ImageDraw.Draw(img)
    x0, y0 = (W - cw) // 2 - 24, (H - ch) // 2
    st = int(cw * 0.72)
    sx = x0 + (cw - st) // 2
    g.rounded_rectangle((sx, 0, sx + st, H), 50, fill=STRAP)
    for y in range(36, H, 44):
        if y < y0 - 10 or y > y0 + ch + 10: g.line((sx + 22, y, sx + st - 22, y), fill=STRAP_HI, width=3)
    g.rounded_rectangle((x0 + cw - 12, y0 + int(ch * 0.24), x0 + cw + 40, y0 + int(ch * 0.24) + 92), 18, fill=CASE_HI)  # Digital Crown
    for i in range(6): g.line((x0 + cw + 14 + i * 4, y0 + int(ch * 0.24) + 14, x0 + cw + 14 + i * 4, y0 + int(ch * 0.24) + 78), fill=CASE, width=1)
    g.rounded_rectangle((x0 + cw - 12, y0 + int(ch * 0.48), x0 + cw + 18, y0 + int(ch * 0.48) + 130), 12, fill=CASE)  # side button
    g.rounded_rectangle((x0, y0, x0 + cw, y0 + ch), int(cw * 0.25), fill=CASE)
    g.rounded_rectangle((x0 + 6, y0 + 6, x0 + cw - 6, y0 + ch - 6), int(cw * 0.24), outline=CASE_HI, width=5)
    b = int(m * 0.45)
    g.rounded_rectangle((x0 + m - b, y0 + m - b, x0 + m + sw_ + b, y0 + m + sh_ + b), int(D * 0.24), fill=BEZEL)
    img.alpha_composite(scr, (x0 + m, y0 + m))
    return img


def main():
    os.makedirs(OUT, exist_ok=True)
    for p in sorted(glob.glob(os.path.join(SRC, '*.png'))):
        name = os.path.basename(p)
        apple = name.startswith('applewatch-')
        img = apple_watch(screen(p, False)) if apple else round_watch(screen(p, True))
        img = shadow(img)
        img.thumbnail((520, 1000), Image.LANCZOS)
        img.save(os.path.join(OUT, name), optimize=True)
        print('framed', name, img.size)


if __name__ == '__main__':
    main()
