#!/usr/bin/env python3
"""Color maths for the site palette: OKLCH -> sRGB hex, gamut check, WCAG 2 contrast, APCA Lc.

No dependencies. Formulas: Bjorn Ottosson's OKLab matrices, WCAG 2.x relative luminance,
APCA-W3 0.0.98G-4g (simplified constants).
"""
from __future__ import annotations

import math


def oklch_to_linear(L: float, C: float, H: float) -> tuple[float, float, float]:
    a = C * math.cos(math.radians(H))
    b = C * math.sin(math.radians(H))
    l_ = L + 0.3963377774 * a + 0.2158037573 * b
    m_ = L - 0.1055613458 * a - 0.0638541728 * b
    s_ = L - 0.0894841775 * a - 1.2914855480 * b
    l, m, s = l_ ** 3, m_ ** 3, s_ ** 3
    r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s
    g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s
    bl = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
    return r, g, bl


def to_srgb(c: float) -> float:
    c = max(0.0, min(1.0, c))
    return 12.92 * c if c <= 0.0031308 else 1.055 * (c ** (1 / 2.4)) - 0.055


def in_gamut(L: float, C: float, H: float, eps: float = 1e-4) -> bool:
    return all(-eps <= v <= 1 + eps for v in oklch_to_linear(L, C, H))


def fit(L: float, C: float, H: float) -> tuple[float, float, float]:
    """Reduce chroma (hold lightness and hue) until the color is inside sRGB."""
    if in_gamut(L, C, H):
        return L, C, H
    lo, hi = 0.0, C
    for _ in range(30):
        mid = (lo + hi) / 2
        if in_gamut(L, mid, H):
            lo = mid
        else:
            hi = mid
    return L, lo, H


def oklch_hex(L: float, C: float, H: float) -> str:
    L, C, H = fit(L, C, H)
    r, g, b = (round(to_srgb(v) * 255) for v in oklch_to_linear(L, C, H))
    return f"#{r:02x}{g:02x}{b:02x}"


def hex_rgb(h: str) -> tuple[float, float, float]:
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))  # type: ignore[return-value]


def lum(h: str) -> float:
    def lin(c: float) -> float:
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = (lin(c) for c in hex_rgb(h))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def wcag(fg: str, bg: str) -> float:
    a, b = lum(fg), lum(bg)
    hi, lo = max(a, b), min(a, b)
    return (hi + 0.05) / (lo + 0.05)


def apca(fg: str, bg: str) -> float:
    def y(h: str) -> float:
        r, g, b = hex_rgb(h)
        v = 0.2126729 * r ** 2.4 + 0.7151522 * g ** 2.4 + 0.0721750 * b ** 2.4
        return v if v > 0.022 else v + (0.022 - v) ** 1.414
    yt, yb = y(fg), y(bg)
    if abs(yb - yt) < 0.0005:
        return 0.0
    if yb > yt:
        s = (yb ** 0.56 - yt ** 0.57) * 1.14
        return 0.0 if s < 0.1 else (s - 0.027) * 100
    s = (yb ** 0.65 - yt ** 0.62) * 1.14
    return 0.0 if s > -0.1 else (s + 0.027) * 100


def blend(fg: str, bg: str, alpha: float) -> str:
    f, b = hex_rgb(fg), hex_rgb(bg)
    r, g, bl = (round((f[i] * alpha + b[i] * (1 - alpha)) * 255) for i in range(3))
    return f"#{r:02x}{g:02x}{bl:02x}"


if __name__ == "__main__":
    import sys
    args = [float(x) for x in sys.argv[1:4]]
    print(oklch_hex(*args), "in gamut" if in_gamut(*args) else "chroma reduced to fit sRGB")
