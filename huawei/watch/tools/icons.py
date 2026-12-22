"""Settings icons for the watch app: white glyphs on transparent 40 px PNGs (drawn at 4x).
Run: python3 huawei/watch/tools/icons.py   (needs Pillow). Writes entry/.../common/ic_*.png."""
import math, os
from PIL import Image, ImageDraw
OUT = os.path.join(os.path.dirname(__file__), '..', 'entry/src/main/js/MainAbility/common')
S, W = 160, (255, 255, 255, 255)

def icon(name, draw):
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0)); draw(ImageDraw.Draw(im))
    im.resize((40, 40), Image.LANCZOS).save(os.path.join(OUT, 'ic_%s.png' % name))

def theme(d):   # palette: ring of four dots
    d.ellipse((20, 20, 140, 140), outline=W, width=12)
    for a in (200, 260, 320, 20): x, y = 80 + 34 * math.cos(math.radians(a)), 80 + 34 * math.sin(math.radians(a)); d.ellipse((x-12, y-12, x+12, y+12), fill=W)
def lang(d):    # globe
    d.ellipse((18, 18, 142, 142), outline=W, width=11); d.ellipse((52, 18, 108, 142), outline=W, width=10)
    d.line((22, 80, 138, 80), fill=W, width=10); d.line((32, 50, 128, 50), fill=W, width=8); d.line((32, 110, 128, 110), fill=W, width=8)
def tap(d):     # vibration: device with waves on both sides
    d.rounded_rectangle((56, 30, 104, 130), radius=12, outline=W, width=11)
    for x, s_ in ((36, -1), (124, 1)):
        d.line((x, 52, x + 10 * s_, 64), fill=W, width=9); d.line((x + 10 * s_, 64, x, 80), fill=W, width=9)
        d.line((x, 80, x + 10 * s_, 96), fill=W, width=9); d.line((x + 10 * s_, 96, x, 108), fill=W, width=9)
def bell(d):    # milestone bell
    d.pieslice((34, 24, 126, 116), 180, 360, fill=W); d.rectangle((34, 70, 126, 112), fill=W); d.polygon([(20, 122), (140, 122), (126, 104), (34, 104)], fill=W)
    d.ellipse((66, 122, 94, 146), fill=W); d.ellipse((72, 12, 88, 28), fill=W)
def ring(d):    # prayer beads
    for i in range(12): a = i * 30; x, y = 80 + 52 * math.cos(math.radians(a)), 80 + 52 * math.sin(math.radians(a)); r = 15 if i == 0 else 10; d.ellipse((x-r, y-r, x+r, y+r), fill=W)
def sun(d):     # screen stays on
    d.ellipse((50, 50, 110, 110), fill=W)
    for i in range(8): a = math.radians(i * 45); d.line((80 + 44*math.cos(a), 80 + 44*math.sin(a), 80 + 68*math.cos(a), 80 + 68*math.sin(a)), fill=W, width=12)
def sync(d):    # two arrows in a circle
    d.arc((24, 24, 136, 136), 200, 340, fill=W, width=12); d.arc((24, 24, 136, 136), 20, 160, fill=W, width=12)
    d.polygon([(118, 30), (140, 62), (104, 66)], fill=W); d.polygon([(42, 130), (20, 98), (56, 94)], fill=W)

for n, f in (('theme', theme), ('lang', lang), ('tap', tap), ('bell', bell), ('ring', ring), ('sun', sun), ('sync', sync)): icon(n, f)
