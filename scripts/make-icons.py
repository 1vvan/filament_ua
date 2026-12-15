"""Генерує PNG-іконки застосунку (котушка філаменту) для PWA та iOS.

Запуск: python scripts/make-icons.py  → web/public/icons/*.png
"""
import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parent.parent / 'web' / 'public' / 'icons'
OUT.mkdir(parents=True, exist_ok=True)

BG = (24, 24, 27)          # zinc-900
ORANGE = (249, 115, 22)    # accent
ORANGE_LIGHT = (253, 186, 116)
ORANGE_DARK = (194, 65, 12)


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def spool(size: int, scale: float) -> Image.Image:
    """Котушка: радіальний градієнт + «витки» + втулка. scale — частка від розміру іконки."""
    S = size * 4  # суперсемплінг для гладких країв
    img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    cx = cy = S / 2
    R = S * scale / 2
    px = img.load()
    hx, hy = cx - R * 0.3, cy - R * 0.4  # відблиск зліва зверху
    for y in range(int(cy - R) - 1, int(cy + R) + 2):
        for x in range(int(cx - R) - 1, int(cx + R) + 2):
            d = math.hypot(x - cx, y - cy)
            if d > R:
                continue
            t = min(1.0, math.hypot(x - hx, y - hy) / (R * 1.6))
            c = lerp(ORANGE_LIGHT, ORANGE, min(1, t * 2)) if t < 0.5 else lerp(ORANGE, ORANGE_DARK, (t - 0.5) * 2)
            # витки нитки
            ring = 0.94 + 0.06 * (0.5 + 0.5 * math.cos(d / (R * 0.011)))
            c = tuple(int(v * ring) for v in c)
            px[x, y] = (*c, 255)
    d = ImageDraw.Draw(img)
    hub_r = R * 0.34
    d.ellipse([cx - hub_r * 1.08, cy - hub_r * 1.08, cx + hub_r * 1.08, cy + hub_r * 1.08], fill=(0, 0, 0, 60))
    d.ellipse([cx - hub_r, cy - hub_r, cx + hub_r, cy + hub_r], fill=(212, 212, 216, 255))
    d.ellipse([cx - hub_r * 0.42, cy - hub_r * 0.42, cx + hub_r * 0.42, cy + hub_r * 0.42], fill=(*BG, 255))
    return img.resize((size, size), Image.LANCZOS)


def icon(size: int, scale: float, bg: bool, radius: float = 0.0) -> Image.Image:
    base = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    if bg:
        mask = Image.new('L', (size, size), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, size - 1, size - 1], radius=int(size * radius), fill=255)
        fill = Image.new('RGBA', (size, size), (*BG, 255))
        base.paste(fill, (0, 0), mask)
    sp = spool(size, scale)
    shadow = sp.split()[3].filter(ImageFilter.GaussianBlur(size * 0.03))
    sh = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    sh.paste(Image.new('RGBA', (size, size), (0, 0, 0, 140)), (0, int(size * 0.02)), shadow)
    base.alpha_composite(sh)
    base.alpha_composite(sp)
    return base


# any: котушка на темному квадраті із заокругленням
icon(192, 0.78, True, 0.22).save(OUT / 'icon-192.png')
icon(512, 0.78, True, 0.22).save(OUT / 'icon-512.png')
# maskable: повний фон, котушка в «безпечній зоні» (80 %)
icon(512, 0.62, True, 0).save(OUT / 'icon-maskable-512.png')
# iOS: без прозорості, iOS сам заокруглює кути
icon(180, 0.74, True, 0).convert('RGB').save(OUT / 'apple-touch-icon.png')
print('OK', sorted(p.name for p in OUT.iterdir()))
