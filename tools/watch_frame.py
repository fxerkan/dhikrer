#!/usr/bin/env python3
"""Put watch screenshots in a drawn, brand-like watch (PNG with alpha).

  python3 tools/watch_frame.py
Reads docs/assets/watch/<name>.png (the screen only), writes docs/assets/watch/framed/<name>.png.
The file name prefix picks the watch:
  wearos-      Pixel Watch: domed round glass, no lugs, flush sport band, knurled crown
  huawei-      Huawei Watch GT 6: steel case, tick-marked bezel, lugs, two pushers, leather strap
  xiaomi-      Xiaomi Watch S4: black case, rotating bezel with minute numbers, two pushers, rubber strap
  applewatch-  Apple Watch: rounded-rectangle case, Digital Crown + side button, sport band
Every output has the same canvas and the same case size, so the site can show them side by side.
Huawei shots are simulator captures with the simulator's own bezel: only the centre is kept (CROP).
"""
import glob, math, os
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'docs/assets/watch')
OUT = os.path.join(SRC, 'framed')
S = 2                                    # supersampling
W, H = 900 * S, 1260 * S                 # one canvas for every watch
CX, CY = W // 2 - 14 * S, H // 2
FINAL = (450, 630)
CROP = {'huawei-': 0.925}


def font(px):
    for f in ('/System/Library/Fonts/SFNSRounded.ttf', '/System/Library/Fonts/Helvetica.ttc', '/Library/Fonts/Arial.ttf'):
        try: return ImageFont.truetype(f, px)
        except OSError: pass
    return ImageFont.load_default()


def disc(g, r, fill, cx=CX, cy=CY, **k):
    g.ellipse((cx - r, cy - r, cx + r, cy + r), fill=fill, **k)


def metal_disc(img, r, c0, c1, cx=CX, cy=CY):
    """Disc with a diagonal light-to-dark sheen (brushed metal)."""
    d = Image.new('RGBA', (2 * r, 2 * r))
    px = d.load()
    for y in range(0, 2 * r, 2):
        for x in range(0, 2 * r, 2):
            t = min(1, max(0, (x + y) / (4 * r)))
            c = tuple(int(c0[i] + (c1[i] - c0[i]) * t) for i in range(3)) + (255,)
            for dy in (0, 1):
                for dx in (0, 1):
                    if x + dx < 2 * r and y + dy < 2 * r: px[x + dx, y + dy] = c
    m = Image.new('L', d.size, 0); ImageDraw.Draw(m).ellipse((0, 0, 2 * r - 1, 2 * r - 1), fill=255)
    img.paste(d, (cx - r, cy - r), m)


def strap(g, width, color, line, top, bot, holes=False, radius=70):
    x0, x1 = CX - width // 2, CX + width // 2
    g.rounded_rectangle((x0, 0, x1, top), radius, fill=color)
    g.rounded_rectangle((x0, bot, x1, H), radius, fill=color)
    for y in range(40 * S, top - 20 * S, 46 * S): g.line((x0 + 26 * S, y, x1 - 26 * S, y), fill=line, width=3 * S)
    if holes:
        for y in range(bot + 120 * S, H - 60 * S, 70 * S): disc(g, 9 * S, line, CX, y)
    else:
        for y in range(bot + 30 * S, H, 46 * S): g.line((x0 + 26 * S, y, x1 - 26 * S, y), fill=line, width=3 * S)


def screen(path, round_, d):
    im = Image.open(path).convert('RGBA')
    name = os.path.basename(path)
    for pre, k in CROP.items():
        if name.startswith(pre):
            w, h = im.size; c = int(min(w, h) * k)
            im = im.crop(((w - c) // 2, (h - c) // 2, (w + c) // 2, (h + c) // 2))
    if round_:
        im = im.resize((d, d), Image.LANCZOS)
        m = Image.new('L', (d, d), 0); ImageDraw.Draw(m).ellipse((0, 0, d - 1, d - 1), fill=255)
    else:
        h = int(d * im.size[1] / im.size[0])
        im = im.resize((d, h), Image.LANCZOS)
        m = Image.new('L', im.size, 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, d - 1, h - 1), int(d * 0.2), fill=255)
    im.putalpha(m)
    return im


def glass(img, r, strength=46):
    """Soft reflection on the upper-left of the glass."""
    hl = Image.new('RGBA', img.size, (0, 0, 0, 0)); g = ImageDraw.Draw(hl)
    g.pieslice((CX - r, CY - r, CX + r, CY + r), 200, 290, fill=(255, 255, 255, strength))
    g.ellipse((CX - r * 0.9, CY - r * 0.9, CX + r * 0.98, CY + r * 0.98), fill=(0, 0, 0, 0))
    img.alpha_composite(hl.filter(ImageFilter.GaussianBlur(6 * S)))


def pixel(scr):                                     # Google Pixel Watch
    d = scr.size[0]; R = d // 2 + 46 * S
    img = Image.new('RGBA', (W, H)); g = ImageDraw.Draw(img)
    strap(g, int(R * 1.28), (44, 47, 54), (36, 38, 44), CY - R + 60 * S, CY + R - 60 * S, holes=True, radius=90 * S)
    g.rounded_rectangle((CX + R - 20 * S, CY - 40 * S, CX + R + 40 * S, CY + 40 * S), 20 * S, fill=(150, 154, 162))  # crown
    for i in range(8): g.line((CX + R + 6 * S + i * 4 * S, CY - 30 * S, CX + R + 6 * S + i * 4 * S, CY + 30 * S), fill=(110, 114, 122), width=S)
    metal_disc(img, R, (196, 200, 208), (92, 96, 106))
    disc(g, R - 12 * S, (12, 12, 14))                # thick black border under the dome
    img.alpha_composite(scr, (CX - d // 2, CY - d // 2))
    glass(img, R - 12 * S, 60)
    return img


def ticks(g, r_out, r_in, n, color, every=5, long_=1.0):
    for i in range(n):
        a = math.radians(i * 360 / n - 90)
        ri = r_in - (r_out - r_in) * (0.6 if i % every == 0 else 0) * long_
        g.line((CX + r_out * math.cos(a), CY + r_out * math.sin(a), CX + ri * math.cos(a), CY + ri * math.sin(a)),
               fill=color, width=(4 if i % every == 0 else 2) * S)


def huawei(scr):                                    # Huawei Watch GT 6
    d = scr.size[0]; R = d // 2 + 74 * S
    img = Image.new('RGBA', (W, H)); g = ImageDraw.Draw(img)
    sw = int(R * 1.02)
    strap(g, sw, (92, 58, 38), (74, 46, 30), CY - R - 40 * S, CY + R + 40 * S)        # brown leather
    for y in range(30 * S, H, 30 * S):                                               # stitching
        if abs(y - CY) > R + 60 * S:
            for x in (CX - sw // 2 + 14 * S, CX + sw // 2 - 14 * S): g.line((x, y, x, y + 14 * S), fill=(196, 160, 120), width=2 * S)
    lug = int(R * 0.36)
    for sy in (-1, 1):                                                               # lugs
        for sx in (-1, 1):
            x = CX + sx * int(sw * 0.42)
            g.rounded_rectangle((x - 30 * S, CY + sy * R - (lug if sy < 0 else 0), x + 30 * S, CY + sy * R + (lug if sy > 0 else 0)), 22 * S, fill=(168, 172, 180))
    for a, h_ in ((-30, 52), (30, 40)):                                              # two pushers
        y = CY + int(R * 0.86 * math.sin(math.radians(a)))
        g.rounded_rectangle((CX + int(R * 0.86) - 10 * S, y - h_ // 2 * S, CX + R + 32 * S, y + h_ // 2 * S), 14 * S, fill=(176, 180, 188))
    g.ellipse((CX + R + 12 * S, CY - int(R * 0.5) - 12 * S, CX + R + 26 * S, CY - int(R * 0.5) + 12 * S), fill=(206, 40, 52))  # red accent on the crown
    metal_disc(img, R, (226, 228, 232), (122, 126, 134))
    disc(g, R - 16 * S, (28, 30, 34))                                                # dark ceramic bezel
    ticks(g, R - 22 * S, R - 44 * S, 60, (210, 212, 218))
    disc(g, d // 2 + 8 * S, (8, 8, 10))
    img.alpha_composite(scr, (CX - d // 2, CY - d // 2))
    glass(img, d // 2 + 8 * S)
    return img


def xiaomi(scr):                                    # Xiaomi Watch S4
    d = scr.size[0]; R = d // 2 + 80 * S
    img = Image.new('RGBA', (W, H)); g = ImageDraw.Draw(img)
    sw = int(R * 1.0)
    strap(g, sw, (54, 58, 64), (44, 47, 52), CY - R - 30 * S, CY + R + 30 * S, holes=True, radius=60 * S)
    lug = int(R * 0.3)
    g.rounded_rectangle((CX - sw // 2 + 4 * S, CY - R - lug, CX + sw // 2 - 4 * S, CY + R + lug), 46 * S, fill=(40, 42, 46))
    for a, h_ in ((-28, 48), (28, 48)):
        y = CY + int(R * 0.88 * math.sin(math.radians(a)))
        g.rounded_rectangle((CX + int(R * 0.88) - 10 * S, y - h_ // 2 * S, CX + R + 30 * S, y + h_ // 2 * S), 14 * S, fill=(86, 90, 98))
    metal_disc(img, R, (110, 114, 122), (30, 32, 36))
    disc(g, R - 14 * S, (16, 17, 20))                                                # rotating bezel
    f = font(26 * S)
    for i in range(12):
        a = math.radians(i * 30 - 90); r = R - 44 * S
        if i % 3 == 0:
            t = str(i * 5 or 60)
            g.text((CX + r * math.cos(a), CY + r * math.sin(a)), t, fill=(214, 216, 222), font=f, anchor='mm')
        else:
            g.ellipse((CX + r * math.cos(a) - 5 * S, CY + r * math.sin(a) - 5 * S, CX + r * math.cos(a) + 5 * S, CY + r * math.sin(a) + 5 * S), fill=(160, 164, 172))
    disc(g, d // 2 + 8 * S, (6, 6, 8))
    img.alpha_composite(scr, (CX - d // 2, CY - d // 2))
    glass(img, d // 2 + 8 * S)
    return img


def apple(scr):                                     # Apple Watch (aluminium, sport band)
    sw_, sh_ = scr.size; m = 30 * S
    cw, ch = sw_ + 2 * m, sh_ + 2 * m
    img = Image.new('RGBA', (W, H)); g = ImageDraw.Draw(img)
    x0, y0 = CX - cw // 2, CY - ch // 2
    strap(g, int(cw * 0.8), (52, 56, 70), (44, 47, 60), y0 + 60 * S, y0 + ch - 60 * S, holes=True, radius=80 * S)
    cy_ = y0 + int(ch * 0.26)
    g.rounded_rectangle((x0 + cw - 16 * S, cy_, x0 + cw + 30 * S, cy_ + 80 * S), 18 * S, fill=(150, 154, 166))      # Digital Crown
    for i in range(7): g.line((x0 + cw + 6 * S + i * 3 * S, cy_ + 12 * S, x0 + cw + 6 * S + i * 3 * S, cy_ + 68 * S), fill=(112, 116, 128), width=S)
    g.rounded_rectangle((x0 + cw - 16 * S, y0 + int(ch * 0.5), x0 + cw + 12 * S, y0 + int(ch * 0.5) + 120 * S), 12 * S, fill=(96, 100, 112))  # side button
    g.rounded_rectangle((x0, y0, x0 + cw, y0 + ch), int(cw * 0.26), fill=(70, 74, 88))
    g.rounded_rectangle((x0 + 5 * S, y0 + 5 * S, x0 + cw - 5 * S, y0 + ch - 5 * S), int(cw * 0.25), outline=(132, 136, 150), width=4 * S)
    b = 14 * S
    g.rounded_rectangle((x0 + m - b, y0 + m - b, x0 + m + sw_ + b, y0 + m + sh_ + b), int(sw_ * 0.22), fill=(6, 6, 8))
    img.alpha_composite(scr, (x0 + m, y0 + m))
    return img


def shadow(img, r=30, off=16, alpha=100):
    sh = Image.new('RGBA', img.size, (0, 0, 0, 0))
    sh.putalpha(img.split()[3].point(lambda v: alpha if v else 0))
    out = Image.new('RGBA', img.size, (0, 0, 0, 0))
    out.alpha_composite(sh.filter(ImageFilter.GaussianBlur(r * S)), (0, off * S))
    out.alpha_composite(img)
    return out


# Screen sizes chosen so every case is about the same width (~600 px at S=1).
KINDS = {'wearos-': (pixel, True, 500), 'huawei-': (huawei, True, 440),
         'xiaomi-': (xiaomi, True, 430), 'applewatch-': (apple, False, 470)}


def main():
    os.makedirs(OUT, exist_ok=True)
    for p in sorted(glob.glob(os.path.join(SRC, '*.png'))):
        name = os.path.basename(p)
        kind = next((v for k, v in KINDS.items() if name.startswith(k)), None)
        if not kind:
            continue
        draw, round_, d = kind
        img = shadow(draw(screen(p, round_, d * S))).resize(FINAL, Image.LANCZOS)
        img.save(os.path.join(OUT, name), optimize=True)
        print('framed', name, img.size)


if __name__ == '__main__':
    main()
