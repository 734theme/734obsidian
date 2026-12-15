#!/usr/bin/env python3
"""Frame Obsidian captures (capture.mjs) as windows, matching the look of
734neovim's render.py: 12px corners, hairline edge, soft drop shadow, and for
the hero a diagonal dark/light split. Traffic lights are painted only on macOS,
where obsidian leaves that corner empty; elsewhere obsidian draws its own
window controls and that corner holds a real icon.

    render.py <out.png> <dark.png> [<light.png>]

Captures are 2x, so every CSS-pixel measure below is doubled.
"""
import sys

from PIL import Image, ImageDraw, ImageFilter

S = 2  # device scale of the captures
EDGE = {"dark": (255, 255, 255, 23), "light": (0, 0, 0, 26)}  # rgba(255,255,255,.09) / rgba(0,0,0,.10)
LIGHTS = ["#ff5f57", "#febc2e", "#28c840"]


def smooth(size, draw):
    """Antialiased L mask: draw at 4x, then downscale."""
    big = Image.new("L", (size[0] * 4, size[1] * 4), 0)
    draw(ImageDraw.Draw(big), 4)
    return big.resize(size, Image.LANCZOS)


def paint_lights(im):
    h = im.size[1]
    lights = smooth(im.size, lambda d, k: [
        d.ellipse([(16 + 20 * i) * S * k, 14 * S * k, (28 + 20 * i) * S * k, 26 * S * k], fill=255)
        for i in range(3)])
    for i, color in enumerate(LIGHTS):  # obsidian leaves this corner empty for the OS buttons
        dot = Image.new("RGBA", im.size, color)
        part = Image.new("L", im.size, 0)
        part.paste(lights.crop(((16 + 20 * i) * S, 0, (29 + 20 * i) * S, h)), ((16 + 20 * i) * S, 0))
        im.paste(dot, (0, 0), part)


def window(png, variant):
    im = Image.open(png).convert("RGBA")
    w, h, r = *im.size, 12 * S
    if sys.platform == "darwin":
        paint_lights(im)
    edge =Image.new("RGBA", im.size, EDGE[variant])
    ring = smooth(im.size, lambda d, k: d.rounded_rectangle([0, 0, w * k - 1, h * k - 1], r * k, outline=255, width=S * k))
    im.alpha_composite(Image.composite(edge, Image.new("RGBA", im.size), ring))
    im.putalpha(smooth(im.size, lambda d, k: d.rounded_rectangle([0, 0, w * k - 1, h * k - 1], r * k, fill=255)))
    return im


def main():
    out, dark = sys.argv[1], sys.argv[2]
    light = sys.argv[3] if len(sys.argv) > 3 else None
    variant = "light" if not light and "light" in dark.rsplit("/", 1)[-1] else "dark"
    win = window(dark, variant)
    w, h = win.size
    if light:
        top = window(light, "light")
        split = smooth(win.size, lambda d, k: d.polygon(
            [(w * .64 * k, 0), (w * k, 0), (w * k, h * k), (w * .40 * k, h * k)], fill=255))
        win = Image.composite(top, win, split)

    left, top_m, bottom = 64 * S, 48 * S, 80 * S
    canvas = Image.new("RGBA", (w + 2 * left, h + top_m + bottom), (0, 0, 0, 0))
    alpha = win.getchannel("A")
    for dy, blur, opacity in ((30, 70, .30), (8, 20, .18)):  # same two shadows as the neovim shots
        shadow = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
        shadow.paste(Image.new("RGBA", win.size, (0, 0, 0, round(255 * opacity))), (left, top_m + dy * S), alpha)
        canvas.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(blur * S / 2)))
    canvas.alpha_composite(win, (left, top_m))
    canvas.save(out, optimize=True)


if __name__ == "__main__":
    main()
