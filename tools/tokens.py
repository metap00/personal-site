#!/usr/bin/env python3
"""Source of truth for the site's color tokens, per palette.

DEFAULT names the palette the site uses. The others are the ones tried before it was chosen.

Prints the CSS token block (paste between the TOKENS markers in docs/styles.css)
and a contrast table for every foreground/background pair the stylesheet uses.
  tokens.py                 the site's palette: CSS and contrast table
  tokens.py --only night    the same for another palette
  tokens.py --all           contrast tables for every palette
  tokens.py --check         exit non-zero when a pair misses its WCAG 2.2 AA threshold
  tokens.py --quiet         no CSS, and only the pairs that fail
"""
from __future__ import annotations

import sys

from color import apca, oklch_hex, wcag

DEFAULT = "glacier"

# Every palette has the same token names. Page tokens first, then the 3D scene.
# paper/paper-2: page and panels. ink, ink-2, ink-3: text. rule: hairlines. rule-2: control borders (3:1).
# grid: flat chart graticule. course: the route, link underlines, focus. course-soft: selection.
# sky: horizon haze. glow: light near the sun. t-low, t-mid, t-high: terrain by elevation.
# contour: contour lines. lattice: graticule on the terrain. sun: light tint on lit slopes.
PALETTES = {
    # Navy ink, magenta course line. The site's colors until December 2026.
    "chart": {
        "light": {
            "paper": (0.985, 0.003, 268), "paper-2": (0.965, 0.006, 268),
            "ink": (0.23, 0.04, 268), "ink-2": (0.42, 0.035, 268), "ink-3": (0.52, 0.03, 268),
            "rule": (0.90, 0.012, 268), "rule-2": (0.62, 0.025, 268), "grid": (0.935, 0.008, 268),
            "course": (0.50, 0.21, 352), "course-soft": (0.95, 0.03, 352),
            "sky": (0.955, 0.014, 262), "glow": (0.94, 0.035, 340),
            "t-low": (0.972, 0.006, 268), "t-mid": (0.93, 0.016, 262), "t-high": (0.992, 0.003, 268),
            "contour": (0.70, 0.04, 264), "lattice": (0.84, 0.02, 266), "sun": (1.0, 0.0, 0),
        },
        "dark": {
            "paper": (0.175, 0.03, 268), "paper-2": (0.215, 0.035, 268),
            "ink": (0.93, 0.012, 268), "ink-2": (0.80, 0.022, 268), "ink-3": (0.69, 0.028, 268),
            "rule": (0.29, 0.035, 268), "rule-2": (0.53, 0.035, 268), "grid": (0.235, 0.032, 268),
            "course": (0.70, 0.21, 352), "course-soft": (0.30, 0.08, 352),
            "sky": (0.26, 0.055, 268), "glow": (0.36, 0.11, 325),
            "t-low": (0.185, 0.032, 268), "t-mid": (0.27, 0.05, 264), "t-high": (0.40, 0.06, 258),
            "contour": (0.56, 0.07, 262), "lattice": (0.33, 0.045, 266), "sun": (0.62, 0.08, 262),
        },
    },
    # Cockpit display at night: blue-black, cyan line work, amber route.
    "night": {
        "light": {
            "paper": (0.985, 0.004, 225), "paper-2": (0.962, 0.009, 225),
            "ink": (0.22, 0.035, 240), "ink-2": (0.41, 0.032, 238), "ink-3": (0.51, 0.03, 236),
            "rule": (0.895, 0.014, 228), "rule-2": (0.61, 0.03, 232), "grid": (0.93, 0.011, 228),
            "course": (0.55, 0.15, 52), "course-soft": (0.95, 0.045, 80),
            "sky": (0.95, 0.022, 212), "glow": (0.95, 0.05, 85),
            "t-low": (0.968, 0.01, 215), "t-mid": (0.92, 0.028, 208), "t-high": (0.99, 0.005, 215),
            "contour": (0.64, 0.085, 212), "lattice": (0.82, 0.04, 212), "sun": (1.0, 0.0, 0),
        },
        "dark": {
            "paper": (0.155, 0.022, 240), "paper-2": (0.195, 0.028, 238),
            "ink": (0.94, 0.012, 215), "ink-2": (0.81, 0.025, 218), "ink-3": (0.70, 0.03, 222),
            "rule": (0.27, 0.03, 236), "rule-2": (0.52, 0.035, 230), "grid": (0.215, 0.028, 236),
            "course": (0.80, 0.155, 72), "course-soft": (0.33, 0.07, 70),
            "sky": (0.24, 0.05, 228), "glow": (0.34, 0.075, 200),
            "t-low": (0.165, 0.025, 238), "t-mid": (0.22, 0.04, 228), "t-high": (0.31, 0.06, 218),
            "contour": (0.74, 0.115, 205), "lattice": (0.46, 0.08, 212), "sun": (0.52, 0.09, 205),
        },
    },
    # First light: navy, a warm horizon and International Orange for the route.
    "dawn": {
        "light": {
            "paper": (0.985, 0.003, 262), "paper-2": (0.964, 0.007, 262),
            "ink": (0.24, 0.05, 265), "ink-2": (0.43, 0.04, 264), "ink-3": (0.53, 0.032, 263),
            "rule": (0.90, 0.013, 262), "rule-2": (0.62, 0.026, 262), "grid": (0.935, 0.008, 262),
            "course": (0.56, 0.19, 40), "course-soft": (0.95, 0.035, 50),
            "sky": (0.945, 0.04, 65), "glow": (0.92, 0.085, 55),
            "t-low": (0.968, 0.008, 262), "t-mid": (0.915, 0.022, 268), "t-high": (0.985, 0.012, 75),
            "contour": (0.70, 0.04, 268), "lattice": (0.85, 0.018, 264), "sun": (0.975, 0.045, 70),
        },
        "dark": {
            "paper": (0.17, 0.035, 265), "paper-2": (0.21, 0.04, 264),
            "ink": (0.94, 0.01, 262), "ink-2": (0.81, 0.022, 262), "ink-3": (0.70, 0.028, 262),
            "rule": (0.29, 0.04, 264), "rule-2": (0.53, 0.04, 263), "grid": (0.235, 0.036, 264),
            "course": (0.72, 0.19, 45), "course-soft": (0.33, 0.09, 40),
            "sky": (0.29, 0.07, 285), "glow": (0.70, 0.17, 48),
            "t-low": (0.18, 0.04, 268), "t-mid": (0.25, 0.052, 272), "t-high": (0.35, 0.06, 278),
            "contour": (0.50, 0.065, 276), "lattice": (0.31, 0.05, 270), "sun": (0.70, 0.15, 48),
        },
    },
    # Engineering drawing: cobalt ground, white line work, signal yellow route.
    "blueprint": {
        "light": {
            "paper": (0.985, 0.004, 255), "paper-2": (0.957, 0.014, 258),
            "ink": (0.31, 0.15, 264), "ink-2": (0.42, 0.13, 262), "ink-3": (0.50, 0.11, 260),
            "rule": (0.88, 0.03, 258), "rule-2": (0.62, 0.08, 260), "grid": (0.925, 0.02, 258),
            "course": (0.55, 0.21, 28), "course-soft": (0.94, 0.04, 30),
            "sky": (0.945, 0.03, 258), "glow": (0.96, 0.02, 258),
            "t-low": (0.965, 0.012, 258), "t-mid": (0.945, 0.022, 258), "t-high": (0.99, 0.004, 255),
            "contour": (0.52, 0.13, 262), "lattice": (0.80, 0.05, 260), "sun": (1.0, 0.0, 0),
        },
        "dark": {
            "paper": (0.27, 0.115, 262), "paper-2": (0.31, 0.12, 262),
            "ink": (0.97, 0.008, 250), "ink-2": (0.89, 0.03, 250), "ink-3": (0.81, 0.05, 252),
            "rule": (0.38, 0.11, 262), "rule-2": (0.63, 0.09, 258), "grid": (0.33, 0.115, 262),
            "course": (0.87, 0.16, 92), "course-soft": (0.42, 0.13, 275),
            "sky": (0.34, 0.125, 260), "glow": (0.40, 0.13, 255),
            "t-low": (0.27, 0.115, 262), "t-mid": (0.295, 0.12, 262), "t-high": (0.34, 0.125, 262),
            "contour": (0.90, 0.035, 240), "lattice": (0.56, 0.10, 258), "sun": (0.50, 0.13, 258),
        },
    },
    # VFR sectional chart: terrain tinted by elevation (green, tan, brown), blue ink, magenta route.
    "sectional": {
        "light": {
            "paper": (0.985, 0.006, 95), "paper-2": (0.962, 0.012, 95),
            "ink": (0.27, 0.075, 262), "ink-2": (0.42, 0.06, 262), "ink-3": (0.51, 0.05, 262),
            "rule": (0.895, 0.016, 95), "rule-2": (0.61, 0.035, 262), "grid": (0.93, 0.012, 95),
            "course": (0.50, 0.21, 350), "course-soft": (0.95, 0.03, 350),
            "sky": (0.95, 0.022, 235), "glow": (0.965, 0.03, 95),
            "t-low": (0.945, 0.045, 138), "t-mid": (0.945, 0.05, 98), "t-high": (0.905, 0.055, 68),
            "contour": (0.62, 0.085, 58), "lattice": (0.80, 0.035, 250), "sun": (0.99, 0.02, 95),
        },
        "dark": {
            "paper": (0.17, 0.022, 215), "paper-2": (0.21, 0.026, 215),
            "ink": (0.94, 0.014, 100), "ink-2": (0.82, 0.022, 100), "ink-3": (0.71, 0.026, 100),
            "rule": (0.29, 0.026, 215), "rule-2": (0.53, 0.03, 215), "grid": (0.23, 0.024, 215),
            "course": (0.72, 0.20, 350), "course-soft": (0.31, 0.08, 350),
            "sky": (0.27, 0.04, 232), "glow": (0.40, 0.06, 90),
            "t-low": (0.215, 0.04, 152), "t-mid": (0.275, 0.045, 105), "t-high": (0.36, 0.055, 68),
            "contour": (0.60, 0.075, 75), "lattice": (0.34, 0.03, 215), "sun": (0.62, 0.08, 85),
        },
    },
    # Survey sheet: cream paper, sepia contour lines, map red for the route.
    "topo": {
        "light": {
            "paper": (0.975, 0.013, 85), "paper-2": (0.952, 0.018, 85),
            "ink": (0.24, 0.02, 60), "ink-2": (0.41, 0.026, 60), "ink-3": (0.50, 0.028, 60),
            "rule": (0.885, 0.02, 82), "rule-2": (0.60, 0.032, 70), "grid": (0.92, 0.017, 84),
            "course": (0.51, 0.19, 28), "course-soft": (0.93, 0.04, 40),
            "sky": (0.945, 0.016, 200), "glow": (0.95, 0.04, 80),
            "t-low": (0.962, 0.02, 90), "t-mid": (0.928, 0.032, 84), "t-high": (0.972, 0.014, 86),
            "contour": (0.60, 0.075, 55), "lattice": (0.84, 0.03, 76), "sun": (0.99, 0.016, 90),
        },
        "dark": {
            "paper": (0.18, 0.012, 62), "paper-2": (0.22, 0.014, 62),
            "ink": (0.93, 0.016, 85), "ink-2": (0.81, 0.022, 82), "ink-3": (0.70, 0.026, 80),
            "rule": (0.30, 0.016, 62), "rule-2": (0.54, 0.026, 70), "grid": (0.24, 0.014, 62),
            "course": (0.70, 0.19, 35), "course-soft": (0.33, 0.08, 35),
            "sky": (0.25, 0.018, 250), "glow": (0.42, 0.07, 65),
            "t-low": (0.19, 0.014, 62), "t-mid": (0.26, 0.022, 66), "t-high": (0.36, 0.03, 70),
            "contour": (0.60, 0.07, 70), "lattice": (0.33, 0.02, 66), "sun": (0.60, 0.07, 75),
        },
    },
    # Alpine map: pine green ink, meadow and snow, signal red route.
    "alpine": {
        "light": {
            "paper": (0.985, 0.004, 150), "paper-2": (0.962, 0.01, 150),
            "ink": (0.27, 0.05, 160), "ink-2": (0.42, 0.045, 160), "ink-3": (0.51, 0.04, 160),
            "rule": (0.895, 0.016, 155), "rule-2": (0.61, 0.035, 158), "grid": (0.93, 0.012, 155),
            "course": (0.54, 0.21, 27), "course-soft": (0.94, 0.04, 30),
            "sky": (0.95, 0.022, 222), "glow": (0.965, 0.03, 100),
            "t-low": (0.955, 0.032, 145), "t-mid": (0.925, 0.042, 150), "t-high": (0.992, 0.004, 220),
            "contour": (0.60, 0.06, 160), "lattice": (0.83, 0.03, 155), "sun": (1.0, 0.0, 0),
        },
        "dark": {
            "paper": (0.165, 0.025, 165), "paper-2": (0.205, 0.03, 165),
            "ink": (0.94, 0.012, 150), "ink-2": (0.81, 0.025, 152), "ink-3": (0.70, 0.03, 155),
            "rule": (0.28, 0.03, 165), "rule-2": (0.53, 0.04, 160), "grid": (0.225, 0.028, 165),
            "course": (0.72, 0.19, 32), "course-soft": (0.32, 0.08, 28),
            "sky": (0.26, 0.035, 215), "glow": (0.36, 0.06, 150),
            "t-low": (0.175, 0.028, 165), "t-mid": (0.25, 0.045, 160), "t-high": (0.40, 0.03, 200),
            "contour": (0.60, 0.08, 158), "lattice": (0.33, 0.04, 162), "sun": (0.66, 0.05, 200),
        },
    },
    # Graphite: neutral grays and one lime line.
    "graphite": {
        "light": {
            "paper": (0.985, 0.002, 100), "paper-2": (0.96, 0.002, 100),
            "ink": (0.20, 0.004, 100), "ink-2": (0.40, 0.004, 100), "ink-3": (0.50, 0.004, 100),
            "rule": (0.895, 0.003, 100), "rule-2": (0.60, 0.004, 100), "grid": (0.93, 0.003, 100),
            "course": (0.50, 0.15, 138), "course-soft": (0.94, 0.07, 128),
            "sky": (0.945, 0.003, 100), "glow": (0.96, 0.04, 125),
            "t-low": (0.968, 0.002, 100), "t-mid": (0.915, 0.003, 100), "t-high": (0.992, 0.002, 100),
            "contour": (0.66, 0.004, 100), "lattice": (0.84, 0.003, 100), "sun": (1.0, 0.0, 0),
        },
        "dark": {
            "paper": (0.16, 0.003, 260), "paper-2": (0.20, 0.003, 260),
            "ink": (0.95, 0.002, 260), "ink-2": (0.82, 0.004, 260), "ink-3": (0.70, 0.005, 260),
            "rule": (0.28, 0.004, 260), "rule-2": (0.53, 0.005, 260), "grid": (0.225, 0.003, 260),
            "course": (0.87, 0.19, 128), "course-soft": (0.34, 0.07, 128),
            "sky": (0.24, 0.004, 260), "glow": (0.34, 0.045, 128),
            "t-low": (0.175, 0.003, 260), "t-mid": (0.24, 0.004, 260), "t-high": (0.36, 0.005, 260),
            "contour": (0.60, 0.006, 260), "lattice": (0.32, 0.004, 260), "sun": (0.62, 0.01, 260),
        },
    },
    # Last light: plum shadows, a peach horizon, coral route.
    "dusk": {
        "light": {
            "paper": (0.985, 0.005, 320), "paper-2": (0.962, 0.012, 320),
            "ink": (0.25, 0.06, 310), "ink-2": (0.42, 0.05, 312), "ink-3": (0.51, 0.04, 314),
            "rule": (0.895, 0.018, 318), "rule-2": (0.61, 0.035, 316), "grid": (0.93, 0.012, 318),
            "course": (0.54, 0.19, 15), "course-soft": (0.95, 0.035, 15),
            "sky": (0.94, 0.035, 335), "glow": (0.93, 0.07, 45),
            "t-low": (0.968, 0.012, 310), "t-mid": (0.92, 0.03, 300), "t-high": (0.985, 0.014, 45),
            "contour": (0.68, 0.06, 305), "lattice": (0.84, 0.03, 310), "sun": (0.975, 0.04, 50),
        },
        "dark": {
            "paper": (0.17, 0.04, 305), "paper-2": (0.21, 0.045, 305),
            "ink": (0.94, 0.012, 320), "ink-2": (0.81, 0.025, 318), "ink-3": (0.70, 0.03, 316),
            "rule": (0.29, 0.045, 306), "rule-2": (0.53, 0.045, 310), "grid": (0.235, 0.04, 305),
            "course": (0.74, 0.17, 15), "course-soft": (0.33, 0.09, 10),
            "sky": (0.30, 0.08, 322), "glow": (0.68, 0.16, 42),
            "t-low": (0.18, 0.042, 300), "t-mid": (0.25, 0.06, 298), "t-high": (0.36, 0.07, 306),
            "contour": (0.52, 0.08, 310), "lattice": (0.31, 0.055, 304), "sun": (0.70, 0.14, 38),
        },
    },
    # Glacier: ice blue terrain, deep navy, a mint route. The live site's colors.
    "glacier": {
        "light": {
            "paper": (0.985, 0.004, 220), "paper-2": (0.96, 0.01, 220),
            "ink": (0.24, 0.04, 235), "ink-2": (0.42, 0.035, 232), "ink-3": (0.51, 0.03, 230),
            "rule": (0.895, 0.014, 222), "rule-2": (0.61, 0.03, 226), "grid": (0.93, 0.01, 222),
            "course": (0.50, 0.10, 190), "course-soft": (0.94, 0.03, 190),
            "sky": (0.94, 0.03, 215), "glow": (0.97, 0.02, 190),
            "t-low": (0.965, 0.012, 215), "t-mid": (0.91, 0.035, 215), "t-high": (0.995, 0.002, 220),
            "contour": (0.64, 0.07, 222), "lattice": (0.83, 0.03, 220), "sun": (1.0, 0.0, 0),
        },
        "dark": {
            "paper": (0.165, 0.03, 235), "paper-2": (0.205, 0.035, 235),
            "ink": (0.95, 0.01, 210), "ink-2": (0.82, 0.022, 212), "ink-3": (0.71, 0.028, 215),
            "rule": (0.28, 0.035, 232), "rule-2": (0.53, 0.04, 228), "grid": (0.225, 0.032, 234),
            "course": (0.86, 0.13, 172), "course-soft": (0.33, 0.06, 180),
            "sky": (0.27, 0.05, 225), "glow": (0.42, 0.07, 190),
            "t-low": (0.175, 0.032, 236), "t-mid": (0.26, 0.05, 230), "t-high": (0.42, 0.05, 215),
            "contour": (0.66, 0.07, 215), "lattice": (0.35, 0.05, 228), "sun": (0.72, 0.05, 205),
        },
    },
}

# (foreground, background, minimum ratio, what it is)
PAIRS = [
    ("ink", "paper", 4.5, "body text"),
    ("ink", "paper-2", 4.5, "figure titles"),
    ("ink-2", "paper", 4.5, "secondary text"),
    ("ink-2", "paper-2", 4.5, "secondary text in figures"),
    ("ink-3", "paper", 4.5, "labels and dates"),
    ("ink-3", "paper-2", 4.5, "figure labels and captions"),
    ("course", "paper", 4.5, "link text on hover, destination label"),
    ("course", "paper-2", 4.5, "destination label in figures"),
    ("paper", "ink", 4.5, "primary button label"),
    ("ink", "course-soft", 4.5, "selected text"),
    ("rule-2", "paper", 3.0, "control borders"),
    ("rule-2", "paper-2", 3.0, "control borders on panels"),
    ("course", "paper", 3.0, "focus ring, route line"),
    # Waypoint labels sit on the 3D terrain.
    ("ink", "t-low", 4.5, "scene label on low terrain"),
    ("ink", "t-mid", 4.5, "scene label on mid terrain"),
    ("ink", "t-high", 4.5, "scene label on high terrain"),
    ("ink-2", "t-low", 4.5, "scene sublabel on low terrain"),
    ("ink-2", "t-mid", 4.5, "scene sublabel on mid terrain"),
    ("ink-2", "t-high", 4.5, "scene sublabel on high terrain"),
    ("ink-2", "sky", 4.5, "scene sublabel on the horizon haze"),
    ("course", "t-mid", 3.0, "route on terrain"),
    ("course", "t-high", 3.0, "route on high terrain"),
]


def hexes(theme: dict) -> dict:
    return {k: oklch_hex(*v) for k, v in theme.items()}


def css_block(name: str) -> str:
    """The token block of docs/styles.css for one palette."""
    light, dark = hexes(PALETTES[name]["light"]), hexes(PALETTES[name]["dark"])
    out = ["/* TOKENS:BEGIN (generated by tools/tokens.py) */", ":root {", "  color-scheme: light dark;"]
    for k in light:
        out.append(f"  --{k}: light-dark({light[k]}, {dark[k]});")
    out.append("}")
    out.append(':root[data-theme="light"] { color-scheme: light; }')
    out.append(':root[data-theme="dark"] { color-scheme: dark; }')
    # Browsers without light-dark() follow the system setting and get no theme switch.
    out.append("@supports not (color: light-dark(#000, #fff)) {")
    out.append("  :root {")
    for k in light:
        out.append(f"    --{k}: {light[k]};")
    out.append("  }")
    out.append("  @media (prefers-color-scheme: dark) {")
    out.append("    :root {")
    for k in dark:
        out.append(f"      --{k}: {dark[k]};")
    out.append("    }")
    out.append("  }")
    out.append("  .theme-toggle { display: none !important; }")
    out.append("}")
    out.append("/* TOKENS:END */")
    return "\n".join(out)


def main() -> int:
    args = sys.argv[1:]
    shown = DEFAULT
    if "--only" in args:
        at = args.index("--only") + 1
        shown = args[at] if at < len(args) else ""
        if shown not in PALETTES:
            print(f"--only needs one of: {', '.join(PALETTES)}", file=sys.stderr)
            return 2
    names = list(PALETTES) if "--all" in args else [shown]
    quiet = "--quiet" in args
    if not quiet:
        print(css_block(shown))
        print()
    bad = 0
    for name in names:
        for theme in ("light", "dark"):
            t = hexes(PALETTES[name][theme])
            rows = []
            for fg, bg, need, what in PAIRS:
                r = wcag(t[fg], t[bg])
                ok = r >= need
                bad += 0 if ok else 1
                rows.append(f"  {'ok  ' if ok else 'FAIL'} {fg:12s} on {bg:12s} {r:5.2f}:1 (needs {need}) Lc {apca(t[fg], t[bg]):6.1f}  {what}")
            if quiet:
                rows = [r for r in rows if "FAIL" in r]
            print(f"# {name} / {theme}" + ("" if rows or not quiet else "  all pairs pass"))
            for r in rows:
                print(r)
    if "--check" in args and bad:
        print(f"{bad} pair(s) below threshold")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
