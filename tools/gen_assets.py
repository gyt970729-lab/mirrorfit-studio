#!/usr/bin/env python3
"""Generate copyright-free placeholder images for MirrorFit Studio.

All artwork is drawn programmatically with PIL: a stylised demo person
(illustration, NOT a real photo) and four flat garment product shots.
These are for UI development, mock mode and screenshots only. Real
Clothsy try-ons need a real photo of a consenting adult.
"""
import math
import os

from PIL import Image, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(__file__), "..", "public", "assets")
os.makedirs(OUT, exist_ok=True)

BG = (244, 241, 236)
INK = (43, 43, 48)


def vgrad(size, top, bottom):
    w, h = size
    img = Image.new("RGB", size, top)
    px = img.load()
    for y in range(h):
        t = y / max(h - 1, 1)
        c = tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3))
        for x in range(w):
            px[x, y] = c
    return img


class Canvas:
    def __init__(self, img):
        self.im = img
        self.d = ImageDraw.Draw(img, "RGBA")

    def shadow(self, cx, cy, rx, ry, alpha=60):
        layer = Image.new("RGBA", self.im.size, (0, 0, 0, 0))
        ld = ImageDraw.Draw(layer)
        ld.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=(0, 0, 0, alpha))
        layer = layer.filter(ImageFilter.GaussianBlur(18))
        merged = Image.alpha_composite(self.im.convert("RGBA"), layer).convert("RGB")
        self.im.paste(merged, (0, 0))
        self.d = ImageDraw.Draw(self.im, "RGBA")


# ---------------------------------------------------------------- person demo
def person():
    W, H = 768, 1024
    img = vgrad((W, H), (238, 233, 224), (214, 205, 190))
    c = Canvas(img)
    d = c.d
    cx = W // 2
    # floor shadow
    c.shadow(cx, 940, 150, 26, 70)
    d = c.d
    skin = (222, 184, 152)
    hair = (74, 55, 43)
    top = (176, 168, 154)      # neutral tee
    pants = (58, 60, 70)       # dark trousers
    shoes = (90, 70, 52)
    # legs
    d.polygon([(cx - 62, 560), (cx - 14, 560), (cx - 20, 905), (cx - 74, 905)], fill=pants)
    d.polygon([(cx + 14, 560), (cx + 62, 560), (cx + 74, 905), (cx + 20, 905)], fill=pants)
    # shoes
    d.rounded_rectangle([cx - 84, 900, cx - 8, 934], 12, fill=shoes)
    d.rounded_rectangle([cx + 8, 900, cx + 84, 934], 12, fill=shoes)
    # torso (tee)
    d.rounded_rectangle([cx - 92, 268, cx + 92, 580], 36, fill=top)
    # arms
    d.polygon([(cx - 92, 292), (cx - 128, 310), (cx - 104, 560), (cx - 70, 548)], fill=top)
    d.polygon([(cx + 92, 292), (cx + 128, 310), (cx + 104, 560), (cx + 70, 548)], fill=top)
    d.ellipse([cx - 122, 548, cx - 88, 592], fill=skin)   # hands
    d.ellipse([cx + 88, 548, cx + 122, 592], fill=skin)
    # neck + head
    d.rectangle([cx - 20, 226, cx + 20, 282], fill=skin)
    d.ellipse([cx - 56, 108, cx + 56, 244], fill=skin)
    # hair
    d.pieslice([cx - 60, 92, cx + 60, 220], 180, 360, fill=hair)
    d.rectangle([cx - 60, 148, cx - 44, 250], fill=hair)
    d.rectangle([cx + 44, 148, cx + 60, 250], fill=hair)
    # tee neckline + hem detail
    d.arc([cx - 30, 258, cx + 30, 300], 0, 180, fill=(140, 132, 118), width=5)
    d.line([cx - 92, 552, cx + 92, 552], fill=(140, 132, 118), width=4)
    img.save(os.path.join(OUT, "demo-person.png"))


# ---------------------------------------------------------------- garments
def garment_base():
    return vgrad((900, 900), (247, 244, 239), (233, 228, 218))


def denim_jacket():
    img = garment_base()
    c = Canvas(img)
    c.shadow(450, 770, 250, 30, 55)
    d = c.d
    denim = (74, 102, 148)
    dark = (56, 80, 116)
    # sleeves
    d.polygon([(268, 240), (168, 268), (196, 690), (268, 690)], fill=dark)
    d.polygon([(632, 240), (732, 268), (704, 690), (632, 690)], fill=dark)
    # body
    d.rounded_rectangle([258, 210, 642, 760], 26, fill=denim)
    # collar
    d.polygon([(368, 210), (450, 300), (532, 210), (500, 186), (450, 236), (400, 186)], fill=dark)
    # placket + buttons
    d.line([450, 300, 450, 760], fill=dark, width=8)
    for y in range(350, 740, 78):
        d.ellipse([438, y, 462, y + 24], fill=(196, 168, 110), outline=dark, width=3)
    # chest pockets
    d.rectangle([300, 380, 396, 470], outline=dark, width=6)
    d.rectangle([504, 380, 600, 470], outline=dark, width=6)
    d.line([300, 380, 348, 424, 396, 380], fill=dark, width=5)
    d.line([504, 380, 552, 424, 600, 380], fill=dark, width=5)
    # stitching
    for x in (286, 614):
        d.line([x, 240, x, 730], fill=(214, 178, 120), width=3)
    img.save(os.path.join(OUT, "garment-denim-jacket.png"))


def knit_sweater():
    img = garment_base()
    c = Canvas(img)
    c.shadow(450, 740, 240, 28, 55)
    d = c.d
    cream = (232, 220, 198)
    shade = (205, 190, 162)
    # sleeves
    d.polygon([(272, 250), (176, 300), (226, 640), (292, 620)], fill=shade)
    d.polygon([(628, 250), (724, 300), (674, 640), (608, 620)], fill=shade)
    # body
    d.rounded_rectangle([262, 220, 638, 720], 40, fill=cream)
    # ribbed hem + cuffs
    for x in range(282, 630, 24):
        d.line([x, 668, x, 712], fill=shade, width=5)
    # knit rows
    for y in range(300, 650, 34):
        d.line([286, y, 614, y], fill=(222, 208, 182), width=3)
    # crew neck
    d.arc([386, 196, 514, 268], 0, 180, fill=shade, width=10)
    img.save(os.path.join(OUT, "garment-knit-sweater.png"))


def summer_dress():
    img = garment_base()
    c = Canvas(img)
    c.shadow(450, 790, 230, 26, 55)
    d = c.d
    base = (196, 96, 84)
    dark = (168, 76, 66)
    # skirt
    d.polygon([(368, 360), (532, 360), (640, 780), (260, 780)], fill=base)
    # bodice
    d.polygon([(368, 220), (532, 220), (532, 360), (368, 360)], fill=dark)
    # straps
    d.line([392, 150, 392, 224], fill=dark, width=12)
    d.line([508, 150, 508, 224], fill=dark, width=12)
    # waist band
    d.rectangle([360, 348, 540, 380], fill=(240, 226, 200))
    # floral dots on skirt
    for i in range(46):
        x = 300 + (i * 67) % 300 + (30 if i % 3 == 0 else 0)
        y = 420 + (i * 53) % 320
        r = 7 + (i % 3) * 3
        col = (246, 214, 175) if i % 2 else (250, 238, 214)
        d.ellipse([x - r, y - r, x + r, y + r], fill=col)
    img.save(os.path.join(OUT, "garment-summer-dress.png"))


def wide_trousers():
    img = garment_base()
    c = Canvas(img)
    c.shadow(450, 800, 220, 26, 55)
    d = c.d
    black = (46, 46, 52)
    grey = (72, 72, 80)
    # waistband
    d.rectangle([300, 130, 600, 196], fill=grey)
    d.rectangle([300, 130, 600, 150], fill=black)
    # legs (wide)
    d.polygon([(300, 196), (442, 196), (428, 800), (282, 800)], fill=black)
    d.polygon([(458, 196), (600, 196), (618, 800), (472, 800)], fill=black)
    # crease lines
    d.line([362, 220, 356, 780], fill=grey, width=4)
    d.line([538, 220, 544, 780], fill=grey, width=4)
    # button + pockets
    d.ellipse([438, 158, 462, 182], fill=(200, 200, 205))
    d.arc([316, 190, 396, 250], 300, 60, fill=grey, width=5)
    d.arc([504, 190, 584, 250], 120, 240, fill=grey, width=5)
    img.save(os.path.join(OUT, "garment-wide-trousers.png"))


if __name__ == "__main__":
    person()
    denim_jacket()
    knit_sweater()
    summer_dress()
    wide_trousers()
    print("assets written to", os.path.abspath(OUT))
    for f in sorted(os.listdir(OUT)):
        print(" -", f)
