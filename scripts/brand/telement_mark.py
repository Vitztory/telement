#!/usr/bin/env python3
"""
Telement mark generator: four interlocking rings (with an over/under weave) around a
two-tone four-point compass star. Writes every vector asset from one geometry:

  python3 scripts/brand/telement_mark.py

- src/components/brand/marks.ts   inline markup for <TelementMark> (colors from --mark-* CSS vars)
- src/app/icon.svg                  favicon (simplified mark, light/dark aware)
- public/brand/*.svg                standalone marks (auto, light, dark, small)

Then `node scripts/brand/render-icons.mjs` renders favicon.ico, apple-icon.png and the PNG marks.
"""

import json, math
from pathlib import Path

C = 50.0
# Palette (light). Deep stops darken toward navy on the inner side of each ring.
LIGHT = {
    "teal": "#2FAEB7", "tealDeep": "#1D6F7B",
    "coral": "#EE6B4F", "coralDeep": "#C2493B",
    "violet": "#8A55B3", "violetDeep": "#563B93",
    "sea": "#22808B", "seaDeep": "#1B2E4E",       # left ring: teal → navy
    "navy": "#1B2E4E",
}
DARK = {
    "teal": "#46C6CE", "tealDeep": "#2D98A3",
    "coral": "#FF8366", "coralDeep": "#E2604C",
    "violet": "#A97AD4", "violetDeep": "#8466C9",
    "sea": "#3AA3AE", "seaDeep": "#5B78B0",
    "navy": "#7F9BD0",
}
RINGS = [  # clockwise from the top: (name, center offset direction, base, deep)
    ("top", (0, -1), "teal", "tealDeep"),
    ("right", (1, 0), "coral", "coralDeep"),
    ("bottom", (0, 1), "violet", "violetDeep"),
    ("left", (-1, 0), "sea", "seaDeep"),
]
QUAD = {"nw": "teal", "ne": "coral", "se": "violet", "sw": "navy"}

def f(x): return f"{x:.2f}".rstrip("0").rstrip(".")

def circle_intersections(c1, c2, r):
    (x1, y1), (x2, y2) = c1, c2
    dx, dy = x2 - x1, y2 - y1
    d = math.hypot(dx, dy)
    a = d / 2
    h = math.sqrt(r * r - a * a)
    mx, my = x1 + dx / 2, y1 + dy / 2
    return [(mx + h * dy / d, my - h * dx / d), (mx - h * dy / d, my + h * dx / d)]

def arc(cx, cy, r, a0, a1):
    x0, y0 = cx + r * math.cos(a0), cy + r * math.sin(a0)
    x1, y1 = cx + r * math.cos(a1), cy + r * math.sin(a1)
    large = 1 if abs(a1 - a0) > math.pi else 0
    return f"M{f(x0)} {f(y0)}A{f(r)} {f(r)} 0 {large} 1 {f(x1)} {f(y1)}"

def build(detail="full", pid="tlm", colors="vars"):
    small = detail == "small"
    r, d = (25.5, 15.0) if not small else (26.5, 15.0)
    sw = 5.0 if not small else 8.0
    gap = 1.7
    R = 33.0 if not small else 36.0          # star arm length
    k = 2.2 if not small else 3.4            # concavity control (bigger = fatter arms)
    centers = {n: (C + dx * d, C + dy * d) for n, (dx, dy), *_ in RINGS}

    def col(key):
        return f"var(--mark-{key})" if colors == "vars" else (LIGHT[key] if colors == "light" else DARK[key])

    # Four-point star: one quadrant piece per color. Slim arms: straight sides from each tip
    # to an inner corner on the diagonal, slightly bowed inward.
    tips = {"n": (C, C - R), "e": (C + R, C), "s": (C, C + R), "w": (C - R, C)}
    pieces = {"ne": ("n", "e", (1, -1)), "se": ("e", "s", (1, 1)), "sw": ("s", "w", (-1, 1)), "nw": ("w", "n", (-1, -1))}
    w = R * (0.2 if not small else 0.26)       # inner corner offset along each axis
    bow = 0.12                                 # inward bow of the arm edges
    star_d = {}
    for q, (a, b, (sx, sy)) in pieces.items():
        ta, tb = tips[a], tips[b]
        ix, iy = C + sx * w, C + sy * w
        def ctrl(t):
            mx, my = (t[0] + ix) / 2, (t[1] + iy) / 2
            return mx + (C - mx) * bow, my + (C - my) * bow
        c1, c2 = ctrl(ta), ctrl(tb)
        star_d[q] = f"M{f(C)} {f(C)}L{f(ta[0])} {f(ta[1])}Q{f(c1[0])} {f(c1[1])} {f(ix)} {f(iy)}Q{f(c2[0])} {f(c2[1])} {f(tb[0])} {f(tb[1])}Z"
    # Rings stop short of the star with a clean gap (as in the reference): the star, widened, is cut from every ring.
    sgap = gap * (1.1 if not small else 0.9)
    star_cut = "".join(f'<path d="{d_}" fill="#000" stroke="#000" stroke-width="{f(2 * sgap)}" stroke-linejoin="round"/>' for d_ in star_d.values())

    defs, body = [], []
    # Ring gradients: bright on the outer side, deep toward the middle.
    for n, (dx, dy), base, deep in RINGS:
        cx, cy = centers[n]
        x0, y0 = cx + dx * r, cy + dy * r
        x1, y1 = cx - dx * r, cy - dy * r
        defs.append(f'<linearGradient id="{pid}-g-{n}" gradientUnits="userSpaceOnUse" x1="{f(x0)}" y1="{f(y0)}" x2="{f(x1)}" y2="{f(y1)}">'
                    f'<stop offset="0.35" stop-color="{col(base)}"/><stop offset="1" stop-color="{col(deep)}"/></linearGradient>')
    # Weave: at each adjacent pair's outer crossing ring i goes over ring i+1; at the inner crossing, under.
    under = {n: [] for n, *_ in RINGS}
    if not small:
        names = [n for n, *_ in RINGS]
        for i, a in enumerate(names):
            b = names[(i + 1) % 4]
            pts = sorted(circle_intersections(centers[a], centers[b], r), key=lambda p: -math.hypot(p[0] - C, p[1] - C))
            outer, inner = pts
            under[b].append((a, outer))   # a over b at the outer crossing
            under[a].append((b, inner))   # b over a at the inner crossing
        for n, cuts in under.items():
            segs = []
            for over, (px, py) in cuts:
                ox, oy = centers[over]
                ang = math.atan2(py - oy, px - ox)
                da = (sw * 1.25) / r
                segs.append(f'<path d="{arc(ox, oy, r, ang - da, ang + da)}" stroke="#000" stroke-width="{f(sw + 2 * gap)}" fill="none"/>')
            under[n] = segs
    for n, *_ in RINGS:
        segs = under[n] if not small else []
        defs.append(f'<mask id="{pid}-m-{n}" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100"><rect width="100" height="100" fill="#fff"/>{"".join(segs)}{star_cut}</mask>')
    for n, *_ in RINGS:
        cx, cy = centers[n]
        m = f' mask="url(#{pid}-m-{n})"'
        body.append(f'<circle cx="{f(cx)}" cy="{f(cy)}" r="{f(r)}" fill="none" stroke="url(#{pid}-g-{n})" stroke-width="{f(sw)}"{m}/>')

    # Diagonal minor points (full detail only).
    if not small:
        for q, (sx, sy) in {"ne": (1, -1), "se": (1, 1), "sw": (-1, 1), "nw": (-1, -1)}.items():
            ux, uy = sx / math.sqrt(2), sy / math.sqrt(2)
            tip = (C + ux * 25, C + uy * 25)
            base = 7.5
            px, py = -uy, ux
            b1 = (C + ux * base + px * 2.2, C + uy * base + py * 2.2)
            b2 = (C + ux * base - px * 2.2, C + uy * base - py * 2.2)
            body.append(f'<path d="M{f(b1[0])} {f(b1[1])}L{f(tip[0])} {f(tip[1])}L{f(b2[0])} {f(b2[1])}Z" fill="{col(QUAD[q])}" opacity="0.9"/>')

    star = [f'<path d="{d_}" fill="{col(QUAD[q])}"/>' for q, d_ in star_d.items()]
    if not small:
        h, hk = R * 0.24, R * 0.035  # hollow centre, cut out with a mask so it works on any background
        hole = f'M{f(C)} {f(C - h)}Q{f(C + hk)} {f(C - hk)} {f(C + h)} {f(C)}Q{f(C + hk)} {f(C + hk)} {f(C)} {f(C + h)}Q{f(C - hk)} {f(C + hk)} {f(C - h)} {f(C)}Q{f(C - hk)} {f(C - hk)} {f(C)} {f(C - h)}Z'
        defs.append(f'<mask id="{pid}-m-star" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100"><rect width="100" height="100" fill="#fff"/><path d="{hole}" fill="#000"/></mask>')
        body.append(f'<g mask="url(#{pid}-m-star)">{"".join(star)}</g>')
    else:
        body.append("".join(star))
    return f'<defs>{"".join(defs)}</defs>{"".join(body)}'

def standalone(detail, colors="auto"):
    if colors == "auto":
        css = ":root{" + "".join(f"--mark-{k}:{v};" for k, v in LIGHT.items()) + "}@media (prefers-color-scheme: dark){:root{" + "".join(f"--mark-{k}:{v};" for k, v in DARK.items()) + "}}"
        return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><style>{css}</style>{build(detail, "tlm", "vars")}</svg>\n'
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">{build(detail, "tlm", colors)}</svg>\n'


def ts_module():
    css_light = "".join(f"  --mark-{k}: {v};\n" for k, v in LIGHT.items())
    css_dark = "".join(f"    --mark-{k}: {v};\n" for k, v in DARK.items())
    return (
        "// Generated by scripts/brand/telement_mark.py. Do not edit by hand.\n"
        "// Colors come from the --mark-* CSS variables (light and dark values in globals.css).\n"
        '// "__ID__" is replaced with a per-instance id so masks and gradients never collide.\n\n'
        f"export const MARK_FULL = {json.dumps(build('full', '__ID__', 'vars'))};\n\n"
        f"export const MARK_SMALL = {json.dumps(build('small', '__ID__', 'vars'))};\n\n"
        f"/* Matching tokens in globals.css:\n:root {{\n{css_light}}}\n@media (prefers-color-scheme: dark) {{\n  :root {{\n{css_dark}  }}\n}}\n*/\n"
    )


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[2]
    (root / "src/components/brand/marks.ts").write_text(ts_module())
    (root / "src/app/icon.svg").write_text(standalone("small"))
    brand = root / "public/brand"
    brand.mkdir(parents=True, exist_ok=True)
    (brand / "telement-mark.svg").write_text(standalone("full"))
    (brand / "telement-mark-light.svg").write_text(standalone("full", "light"))
    (brand / "telement-mark-dark.svg").write_text(standalone("full", "dark"))
    (brand / "telement-mark-small.svg").write_text(standalone("small"))
    (brand / "telement-mark-small-light.svg").write_text(standalone("small", "light"))
    print("Wrote marks.ts, icon.svg and public/brand/*.svg")
