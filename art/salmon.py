"""Finn, the wild salmon. Blender 5.x. Run with:
blender --background --factory-startup --python art/salmon.py [-- studio]

The body, paired and median fins, eyes, mouth and gill plates are all generated
in a shared space. The glTF model faces -Z and is 2.1 m long in game units.
"""

import sys
import tempfile
from math import cos, exp, pi, sin, sqrt
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
TMP = Path(tempfile.gettempdir()) / 'salmon3d'
TMP.mkdir(exist_ok=True)
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT / 'art'))
from fish_mesh import (
    Batch,
    axis_frame,
    cap,
    clamp,
    coords,
    export,
    material,
    mix,
    smooth,
    texture,
)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
start = -1.05
stop = 0.805
# z, half breadth, dorsal height, ventral height.
stations = [
    (-1.050, 0.000, 0.012, 0.012),
    (-1.046, 0.014, 0.024, -0.006),
    (-1.036, 0.022, 0.032, -0.015),
    (-1.015, 0.031, 0.042, -0.032),
    (-0.977, 0.044, 0.058, -0.052),
    (-0.90, 0.059, 0.086, -0.064),
    (-0.80, 0.072, 0.111, -0.087),
    (-0.69, 0.082, 0.137, -0.109),
    (-0.55, 0.096, 0.167, -0.142),
    (-0.39, 0.106, 0.191, -0.164),
    (-0.20, 0.112, 0.202, -0.181),
    (-0.03, 0.110, 0.193, -0.178),
    (0.17, 0.097, 0.164, -0.153),
    (0.32, 0.083, 0.133, -0.127),
    (0.44, 0.065, 0.105, -0.103),
    (0.56, 0.042, 0.078, -0.078),
    (0.64, 0.03, 0.064, -0.065),
    (0.701, 0.024, 0.061, -0.063),
    (0.75, 0.017, 0.061, -0.067),
    (0.791, 0.008, 0.028, -0.032),
    (0.805, 0.000, 0.000, 0.000),
]


def shape(z):
    for i in range(1, len(stations)):
        if z <= stations[i][0]:
            break
    a, b, c, d = stations[max(i - 2, 0)], stations[i - 1], stations[i], stations[min(i + 1, len(stations) - 1)]
    dz = c[0] - b[0]
    t = clamp((z - b[0]) / dz)
    f = t * t * (3 - 2 * t)

    def value(j):
        m0 = (c[j] - a[j]) / (c[0] - a[0])
        m1 = (d[j] - b[j]) / (d[0] - b[0])
        return b[j] + (c[j] - b[j]) * f + dz * (m0 * t * (1 - t) ** 2 - m1 * t * t * (1 - t))

    return value(1), value(2), value(3)


def form(z, h):
    w, hi, lo = shape(z)
    x = w * sqrt(max(0, 1 - h * h)) * (1 + 0.108 * h * h + 0.027 * h)
    y = (hi + lo) * 0.5 + h * (hi - lo) * 0.5
    return x, y


def side(z, y):
    _, hi, lo = shape(z)
    return form(z, (2 * y - hi - lo) / max(1.0e-6, hi - lo))[0]


def mouthline(z):
    t = (z - start) / 0.247
    return 0.012 - 0.039 * (1 - (1 - clamp(t)) ** 2) - 0.002 * sin(3 * pi * t) + 0.006 * clamp(t) ** 9


def pigment(w, h, seed=85):
    # Soft-edged individual flecks drawn in UV space, concentrated on the back.
    marks = np.zeros((h, w), dtype=np.float32)
    rng = np.random.default_rng(seed)
    for i in range(500):
        v = abs(rng.normal(0, 0.112))
        if v > 0.275:
            continue
        u = rng.uniform(0.042, 0.98)
        if u < 0.20 and v > 0.128:
            continue
        radius = rng.uniform(0.0011, 0.0054)
        x0, y0 = u * w, v * h * rng.choice([-1, 1])
        rx, ry = radius * w, radius * h * rng.uniform(1.35, 2.6)
        if i % 7 == 0:
            rx *= 1.6
        xx = np.arange(max(0, int(x0 - 2 * rx)), min(w, int(x0 + 2 * rx) + 1))
        yy = np.arange(int(y0 - 2 * ry), int(y0 + 2 * ry) + 1)
        x, y = np.meshgrid((xx - x0) / rx, (yy - y0) / ry)
        theta = np.arctan2(y, x)
        angle = rng.uniform(0, 2 * pi)
        d = np.hypot(x, y) * (1 + 0.19 * np.cos(4 * theta + angle) + 0.11 * np.cos(7 * theta + angle))
        p = np.ix_(yy % h, xx)
        marks[p] = np.maximum(marks[p], smooth(1.05, 0.65, d) * rng.uniform(0.65, 1.0))
    return marks


def bake_flank():
    w, hh = 1280, 768
    u, v = coords(w, hh)
    z = start + (stop - start) * u
    a = v * 2 * pi
    h = np.cos(a)
    q = np.array([shape(t) for t in z[0]], dtype=np.float32)
    y = 0.5 * (q[:, 1] + q[:, 2] + h * (q[:, 1] - q[:, 2]))
    streak = np.sin(31 * z + 3 * a) * 0.025 + 0.015 * np.cos(91 * z + 23 * a) + 0.012 * np.sin(71 * z - 17 * a)
    dorsal = h + streak
    rgb = mix((227, 231, 217), (145, 190, 202), smooth(-0.59, 0.48, dorsal))
    rgb = mix(rgb, (47, 132, 147), smooth(0.29, 0.78, dorsal))
    rgb = mix(rgb, (15, 54, 74), smooth(0.65, 1, dorsal))
    rgb = mix(rgb, (10, 30, 54), smooth(0.925, 0.996, dorsal) * 0.45)
    rgb = mix(rgb, (212, 199, 130), 0.20 * np.exp(-(((h - 0.64 + 0.016 * np.sin(z * 18)) / 0.116) ** 2)))
    rgb = mix(rgb, (255, 249, 228), smooth(-0.31, -0.96, h) * 0.85)
    # The operculum catches pink iridescence and a brass-coloured rim along its lower edge.
    chin = smooth(-0.64, -0.84, z)
    cheek = np.exp(-(((z + 0.697) / 0.121) ** 2) - ((y + 0.009) / 0.069) ** 2)
    rgb = mix(rgb, (110, 137, 128), chin * smooth(-0.42, 0.49, h) * 0.76)
    rgb = mix(rgb, (53, 85, 89), chin * smooth(0.23, 0.79, h))
    rgb = mix(rgb, (233, 196, 134), np.exp(-(((z + 0.739) / 0.161) ** 2) - ((y + 0.06) / 0.054) ** 2) * 0.75)
    # Pink river-phase blush, with a narrow silvery lateral line.
    line = 0.003 + 0.013 * np.exp(-(((z + 0.429) / 0.34) ** 2)) - 0.008 * z
    ribbon = y - line + 0.008 * np.sin(z * 11) + streak * 0.15
    blush = (
        np.exp(-((ribbon / (0.017 + 0.035 * np.sin(pi * u))) ** 2))
        * smooth(-0.849, -0.565, z)
        * smooth(0.813, 0.426, z)
    )
    rgb = mix(rgb, (220, 65, 85), 0.95 * blush)
    rgb = mix(
        rgb,
        (252, 135, 98),
        np.exp(-(((ribbon + 0.039) / 0.039) ** 2)) * 0.46 * smooth(-0.88, -0.63, z) * smooth(0.72, 0.32, z),
    )
    rgb = mix(rgb, (229, 100, 101), 0.61 * cheek)
    plate = z + 0.627 + 0.078 * ((y - 0.015) / 0.106) ** 2 + 0.014 * np.sin(y * 25)
    gill = smooth(-0.115, -0.065, y) * smooth(0.118, 0.041, y)
    rgb = mix(rgb, (30, 49, 68), 0.88 * gill * np.exp(-((plate / 0.0045) ** 2)))
    rgb = mix(rgb, (251, 240, 210), 0.76 * gill * np.exp(-(((plate + 0.009) / 0.005) ** 2)))
    for i in range(2):
        p = (
            z
            + 0.696
            + i * 0.059
            + 0.028 * ((y + 0.002) / 0.083) ** 2
            + 0.010 * np.sin(y * 35)
            + 0.017 * i * np.cos(y * 29)
        )
        gg = smooth(-0.109, -0.048, y) * smooth(0.055, 0.011, y)
        rgb = mix(rgb, (53, 64, 65), 0.42 * gg * np.exp(-((p / 0.0027) ** 2)))
        rgb = mix(rgb, (253, 232, 197), 0.36 * gg * np.exp(-(((p + 0.005) / 0.004) ** 2)))
    # Overlapping rows of scales, UV compressed towards the peduncle.
    row = v * 74 + 0.22 * np.sin(6 * z) * np.sin(a)
    r = np.floor(row)
    local = (row - r - 0.5) * 2
    arc = np.sqrt(1.0 - 0.91 * local * local)
    col = (z + 0.5) * 52 + 2 * z * z + 0.5 * (r % 2) + 0.77 * h * h + 1.9 * h
    c = np.floor(col - 0.40 * arc)
    s = (col - 0.40 * arc) - c
    grain = np.sin(r * 277.37 + c * 213.51 + np.sin(r * c * 20.26))
    sheen = np.sin(r * 178.91 + c * 13.29) * np.cos(r * 71.19 - 0.79 * c)
    mask = smooth(0.004, 0.048, plate) * smooth(0.786, 0.677, z) * (0.89 + 0.11 * (1 - h * h))
    edge = np.exp(-(((s - 0.145) / 0.112) ** 2))
    rim = np.exp(-(((s - 0.847) / 0.135) ** 2)) * (0.55 + 0.45 * arc)
    rgb += np.expand_dims(mask * (11 * grain + 11 * sheen + 3 * s + 3 * (arc - 0.7)), 2) * [1, 0.91, 0.84]
    rgb = mix(rgb, (5, 22, 41), 0.255 * mask * edge)
    rgb = mix(rgb, (239, 250, 255), (0.17 + 0.059 * grain) * mask * rim)
    # Lateral line and dark stellate spots over the upper flanks.
    lateral = np.exp(-(((y - line) / 0.00195) ** 2)) * smooth(-0.622, -0.56, z) * smooth(0.754, 0.672, z)
    rgb = mix(rgb, (57, 49, 70), 0.48 * lateral)
    rgb = mix(rgb, (247, 236, 202), 0.57 * np.exp(-(((y - line + 0.0032) / 0.002) ** 2)) * mask)
    spots = pigment(w, hh)
    rgb = mix(rgb, (7, 17, 29), spots)
    # Mottled translucent jaw bones beneath the metallic sheen.
    fleck = (
        0.50
        + 0.18 * np.cos(113 * z + 22 * a)
        + 0.11 * np.cos(89 * z + 44 * a)
        + 0.11 * np.cos(217 * z + 43 * a)
    )
    opal = np.sin(53 * z + 7 * a + fleck) * np.cos(60 * y + 0.4 * np.sin(17 * a))
    rgb = mix(rgb, (223, 230, 194), fleck * cheek * 0.23)
    rgb = mix(
        rgb, (33, 62, 78), smooth(0.44, 0.89, opal) * 0.11 * smooth(-0.53, -0.84, z) * smooth(-0.73, -0.35, h)
    )
    rgb = mix(
        rgb, (247, 223, 189), 0.23 * np.exp(-(((z + 0.85 + 0.019 * np.cos(15 * a)) / 0.028) ** 2)) * cheek
    )
    eyebrow = np.hypot(z + 0.889, (y - 0.04) * 1.03)
    rgb = mix(rgb, (21, 42, 45), smooth(0.060, 0.038, eyebrow) * 0.82)
    nostril = np.hypot(z + 0.979, (y - 0.028) * 1.4)
    rgb = mix(rgb, (244, 210, 155), smooth(0.013, 0.007, nostril) * 0.8)
    rgb = mix(rgb, (28, 37, 34), smooth(0.008, 0.005, nostril))
    # Lower jaw contour and maxillary crease.
    jaw = np.array([mouthline(t) for t in z[0]], dtype=np.float32)
    slit = np.exp(-(((y - jaw) / 0.0046) ** 2)) * smooth(-0.788, -0.819, z)
    rgb = mix(rgb, (25, 18, 28), slit)
    rgb = mix(rgb, (213, 175, 128), np.exp(-(((y - jaw + 0.015) / 0.007) ** 2)) * smooth(-0.773, -0.821, z))
    rgb = mix(rgb, (31, 53, 71), 0.51 * np.exp(-(((y - jaw - 0.009) / 0.004) ** 2)) * smooth(-0.781, -0.837, z))
    caudal = mix([171, 89, 70], [57, 73, 81], smooth(-0.81, 0.75, h))
    rgb = mix(rgb, caudal, 0.92 * smooth(0.673, 0.805, z) + 0.035 * smooth(0.022, 0.09, y))
    height = mask * (0.34 * s + 0.11 * rim - 0.06 * edge + 0.07 * grain)
    height += 0.76 * gill * np.exp(-(((plate + 0.013) / 0.011) ** 2)) - 0.62 * slit
    dy, dx = np.gradient(height)
    nx, ny = -dx, -dy
    ns = np.sqrt(nx * nx + ny * ny + 1.0)
    normal = np.stack([nx / ns, ny / ns, 1.0 / ns], axis=2)
    rough = 0.302 + mask * (0.07 * edge - 0.072 * rim + 0.041 * sheen) + 0.022 * h
    metal = 0.24 + mask * (0.16 + 0.12 * rim + 0.041 * sheen) - 0.088 * spots
    orm = np.stack([np.ones_like(rough), rough, metal], axis=2)
    # Reduced maps keep the mobile payload small.
    return (
        texture('Wild chrome', rgb, quality=96),
        texture('Scale relief', 127.5 * (1 + normal[::2, ::2, :]), False),
        texture('Scale luster', 255 * orm[::4, ::4, :], False),
    )


def bake_rays():
    u, v = coords(192, 384)
    lines = np.cos(2 * pi * v * 16)
    forks = np.cos(2 * pi * v * 32)
    ridge = np.exp(-(((1 - lines) / 0.37) ** 2))
    base = mix([176, 135, 115], [100, 78, 78], smooth(0.08, 0.81, u))
    base = mix(base, [32, 74, 83], smooth(0.28, 0.98, v) * 0.69)
    base = mix(base, [233, 103, 74], smooth(0.65, 0.12, v) * 0.79)
    base = mix(base, [255, 200, 138], 0.31 * ridge + 0.057 * forks * smooth(0.46, 0.94, u))
    mottled = (
        0.5
        + 0.23 * np.cos(66 * v + u * 5) * np.sin(16 * u + v * 17)
        + 0.16 * np.cos(61 * v + u * 19)
        + 0.11 * np.cos(107 * v - u * 21)
    )
    base = mix(base, [26, 42, 58], smooth(0.58, 0.9, mottled) * 0.41 * smooth(0.38, 0.81, v))
    base = mix(base, [197, 65, 47], smooth(0.62, 0.2, v) * 0.35 * (1 - 0.55 * ridge))
    base = mix(base, [40, 62, 71], smooth(0.025, 0.003, v) * 0.83)
    base = mix(base, [210, 215, 197], 0.69 * smooth(0.922, 1.0, u + 0.008 * lines))
    base = mix(base, [46, 56, 65], 0.69 * smooth(0.97, 0.99, v))
    return texture('Coldwater rays', base)


skin, relief, orm = bake_flank()
body_mesh = Batch('Finn | scales', material('River chrome', 0.302, 0.24, skin, relief, orm), True)
eye_mesh = Batch('Finn | eyes', material('Amber and jet', 0.159, 0.096))
detail = Batch('Finn | face', material('Gills and jaw', 0.335, 0.169))
shine = Batch('Finn | catchlights', material('Pearl', 0.244, 0.04, emissive=0.91))
fin_mesh = Batch('Finn | fins', material('Amber ray', 0.355, 0.136, bake_rays(), alpha=0.929), True)


def body(u, v):
    u = 0.5 - 0.5 * cos(pi * u)
    z = start + (stop - start) * u
    t = 2 * pi * v
    x, y = form(z, cos(t))
    return (x * (1 if sin(t) > 0 else -1), y, z), (u, v)


body_mesh.surface(128, 44, body)

# Both eyes use a single continuous wet cornea with a gold ring and a black pupil.
for k in [-1, 1]:
    z = -0.889
    y = 0.04
    C = Vector((k * (side(z, y) - 0.002), y, z))
    d, h, up = axis_frame((k * 0.93, 0.245, -0.223))
    rings = [
        (0, 0.017, (5, 10, 17)),
        (0.016, 0.016, (5, 10, 19)),
        (0.023, 0.014, (7, 15, 22)),
        (0.024, 0.0138, (89, 63, 31)),
        (0.025, 0.013, (253, 191, 79)),
        (0.03, 0.012, (202, 147, 58)),
        (0.034, 0.010, (213, 194, 125)),
        (0.038, 0.008, (224, 220, 167)),
        (0.04, 0.006, (73, 83, 64)),
        (0.042, 0.004, (15, 31, 38)),
        (0.044, 0.000, (19, 36, 38)),
        (0.047, -0.013, (47, 79, 71)),
    ]

    def eye(u, v):
        a = 2 * pi * v
        r, depth, col = rings[round(u * (len(rings) - 1))]
        f = 1 - 0.21 * sin(a) + (0.082 * cos(23 * a) + 0.108 * cos(42 * a)) * (1 if 0.024 < r < 0.041 else 0.0)
        p = C + d * depth + r * 0.82 * (h * cos(a) + up * sin(a))
        pt = clamp((r - 0.028) / 0.019)
        p.x = p.x * (1 - pt) + k * (side(p.z, p.y) + 0.003 - 0.004 * pt**3) * pt
        return p, tuple(min(255, x * f) for x in col)

    eye_mesh.surface(len(rings) - 1, 56, eye)
    cap(shine, C + 0.0157 * d + 0.007 * h + 0.007 * up, d, 0.0042, (252, 255, 246), nu=6, nv=12)
    cap(shine, C + 0.0151 * d - 0.009 * h - 0.011 * up, d, 0.0017, (252, 255, 246), nu=5, nv=8)
    # An incised jaw line with a bony silvery edge.
    edges = [
        (-0.014, (191, 182, 148)),
        (-0.008, (228, 210, 177)),
        (-0.004, (140, 108, 91)),
        (-0.003, (34, 20, 30)),
        (0.002, (28, 31, 36)),
        (0.005, (94, 119, 117)),
        (0.009, (132, 150, 147)),
        (0.011, (68, 88, 88)),
    ]

    def lip(u, v):
        z = -1.05 + u**1.93 * 0.247
        off, c = edges[round(v * (len(edges) - 1))]
        amount = (sin(u * pi) + 0.057 * (1 - u) ** 7) ** 0.42
        y = mouthline(z) + amount * off
        x = side(z, y) + (0.001 + 0.003 * sin(pi * v)) * amount
        x *= min(1, 50 * u)
        z -= 0.0012 * exp(-((u / 0.085) ** 2))
        return (k * x, y, z), c

    detail.surface(56, len(edges) - 1, lip, flip=k > 0)
    # Raised operculum curling into the base of the pectoral fin.
    lipcols = [
        (-0.024, 0, (192, 157, 119)),
        (-0.014, 0.002, (244, 215, 173)),
        (-0.009, 0.0035, (241, 211, 177)),
        (-0.005, 0.002, (130, 105, 93)),
        (0, -0.001, (60, 75, 78)),
    ]

    def plate(u, v):
        y = -0.094 + 0.184 * u
        off, depth, c = lipcols[round(v * (len(lipcols) - 1))]
        f = sin(u * pi) ** 0.77
        z = -0.627 - 0.078 * ((y - 0.015) / 0.106) ** 2 - 0.014 * sin(y * 25) + off * f
        x = side(z, y) + depth * f
        return (k * x, y, z), tuple(i * (1 - 0.39 * u) for i in c)

    detail.surface(32, len(lipcols) - 1, plate, flip=k < 0)

    # Pectoral and pelvic fins radiate away from the flanks, then sweep aft.
    def pec(u, v):
        z = -0.612 + 0.028 * v + u * (0.289 - 0.116 * (1 - v) ** 1.2 - 0.081 * v**9)
        y = -0.047 - 0.043 * (1 - v) - u * (0.121 - 0.062 * v - 0.021 * (1 - v) ** 7 - 0.016 * sin(v * pi))
        x = side(-0.612 + 0.028 * v, -0.047 - 0.043 * (1 - v)) - 0.004
        x += 0.109 * u**0.69 - 0.022 * u * u + 0.002 * cos(32 * pi * v) * u
        return (k * x, y, z), (u, v)

    fin_mesh.surface(9, 48, pec, flip=k > 0)

    def pelvis(u, v):
        x = 0.035 + 0.016 * v + u * (0.063 + 0.034 * v) + 0.0014 * u * cos(32 * pi * v)
        y = -0.147 - u * (0.091 - 0.024 * v - 0.013 * (1 - v) ** 10)
        z = 0.02 + 0.057 * v + u * (0.151 - 0.041 * v - 0.057 * (1 - v) ** 5)
        return (k * x, y, z), (u, v)

    fin_mesh.surface(8, 40, pelvis, flip=k > 0)


def tail(u, v):
    q = v * 2 - 1
    # Small concave notch and rounded tips at the ends of the marginal rays.
    z = 0.641 + u * (0.314 + 0.135 * q * q - 0.066 * q**14)
    y = 0.059 * q + u * (0.189 * q - 0.034 * q**14 * q) + 0.005 * u * sin(4 * v)
    x = 0.005 * u * sin(4 * pi * v + 0.5) + 0.002 * cos(32 * pi * v) * u
    return (x, y, z), (u, v)


fin_mesh.surface(14, 80, tail)


def ridge(u, v):
    z = -0.221 + v * 0.302
    _, hi, _ = shape(z)
    x = 0.0014 * u * cos(32 * pi * v)
    y = hi - 0.019 + u * (0.17 - 0.108 * v - 0.046 * v * v - 0.022 * (1 - v) ** 9)
    z += u * (0.112 - 0.076 * v)
    return (x, y, z), (u, 1 - v)


fin_mesh.surface(9, 64, ridge)


def adipose(u, v):
    z = 0.489 + 0.128 * v
    _, hi, _ = shape(z)
    x = 0.002 * cos(2 * pi * v) * u
    y = hi - 0.009 + u * (0.009 + 0.052 * sin(v * pi) ** 0.6)
    z += u * 0.043 * sin(v * pi) ** 0.5
    return (x, y, z), (u, 0.56 + 0.33 * v)


fin_mesh.surface(7, 21, adipose)


def anal(u, v):
    z = 0.312 + 0.211 * v
    _, _, lo = shape(z)
    x = 0.0013 * cos(32 * pi * v) * u
    y = lo + 0.012 - u * (0.099 - 0.076 * v**2 - 0.021 * (1 - v) ** 11)
    z += u * (0.102 - 0.05 * v)
    return (x, y, z), (u, v)


fin_mesh.surface(9, 48, anal, flip=True)

for m in (body_mesh, eye_mesh, detail, shine, fin_mesh):
    m.commit()
export('salmon', TMP)
