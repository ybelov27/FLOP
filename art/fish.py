"""Build Gordon, the alternate goldfish, from scratch in Blender 5.x. Run with:
blender --background --factory-startup --python art/fish.py [-- studio]

All exported vertices share a single model-space origin for cheap fin animation.
Blender's +Y forward is -Z in the exported glTF.
"""

import sys
import tempfile
from math import cos, exp, pi, sin, sqrt
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
TMP = Path(tempfile.gettempdir()) / 'finn3d'
TMP.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
v3 = Vector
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


def bake_scales():
    u, v = coords(768, 768)
    z = -0.94 + u * 1.39
    a = np.pi * 2 * v
    h = np.cos(a)
    lateral = np.abs(np.sin(a))
    # A hot vermilion crown fading through saturated tangerine to a creamy belly.
    skin = mix([255, 154, 28], [242, 60, 14], smooth(-0.38, 0.77, h))
    skin = mix(skin, [174, 27, 21], smooth(0.62, 1.0, h) * 0.45)
    blush = np.exp(-(((z + 0.7) / 0.205) ** 2 + ((h + 0.19) / 0.35) ** 2))
    skin = mix(skin, [255, 77, 45], blush * 0.65)
    skin = mix(skin, [255, 213, 116], smooth(-0.28, -0.78, h) * 0.90)
    wave = 0.042 * np.sin(15 * z) + 0.022 * np.cos(28 * z) + 0.011 * np.sin(67 * z + 0.9 * a)
    ivory = smooth(-0.60, -0.85, h + wave + 0.23 * smooth(0.2, 0.4, z))
    skin = mix(skin, [255, 241, 196], ivory)
    # Natural pale patches and the white blaze on Finn's forehead.
    cap = (h - 0.84 + 0.035 * np.sin(13 * z) + 0.01 * np.sin(41 * z)) / 0.20
    blaze = smooth(-0.39, -0.47, z) * smooth(0.0, 0.75, cap)
    skin = mix(skin, [255, 233, 157], blaze * 0.9)
    # Each row is offset by a half-scale. The downstream edge of a scale
    # overlaps the next one. The hand-painted rim also drives normal height.
    row = v * 34 + 0.18 * np.sin(z * 7) * np.sin(a)
    r = np.floor(row)
    rr = (row - r - 0.5) * 2
    curve = np.sqrt(1 - 0.77 * rr * rr)
    col = (z + 0.5) * 12.8 + 0.53 * z * z + 0.5 * (r % 2) + 0.36 * h * h
    n = np.floor(col - 0.56 * curve)
    f = (col - 0.56 * curve) - n
    id_ = np.sin(n * 123.77 + r * 523.328) * 0.47 + np.sin(r * 36.317 + n * 299.02) * 0.53
    outline = np.exp(-(((f - 0.065) / 0.06) ** 2))
    glint = np.exp(-(((f - 0.913) / 0.074) ** 2)) * (0.45 + 0.55 * curve)
    mask = smooth(-0.445, -0.33, z + 0.13 * h * h - 0.065 * h) * smooth(0.415, 0.30, z)
    mask *= smooth(0.0, 0.62, lateral) * (1.0 - 0.6 * ivory)
    skin += np.expand_dims(mask * (8 * id_ + 12 * (f - 0.5) + 5 * (curve - 0.88)), 2) * [0.5, 1.0, 0.42]
    skin = mix(skin, [105, 21, 20], mask * outline * 0.24)
    skin = mix(skin, [255, 233, 99], mask * glint * (0.19 + 0.07 * id_))
    fleck = np.exp(-(((f - 0.805) / 0.065) ** 2) - ((rr + 0.08 + 0.23 * id_) / 0.21) ** 2)
    skin = mix(skin, [255, 252, 216], mask * fleck * smooth(-0.10, 0.78, id_) * 0.59)
    # Curved gill seam, a contrasting lip, and a little cluster of beauty spots.
    g = z + 0.458 + 0.22 * ((h + 0.07) ** 2) - 0.023 * h
    gm = smooth(0.51, 0.15, h) * smooth(-0.63, -0.29, h)
    skin = mix(skin, [139, 32, 20], 0.57 * gm * np.exp(-(((g - 0.002) / 0.011) ** 2)))
    skin = mix(skin, [255, 221, 111], 0.6 * gm * np.exp(-(((g + 0.019) / 0.013) ** 2)))
    for x, y, s in [
        (-0.711, -0.35, 0.013),
        (-0.64, -0.29, 0.011),
        (-0.656, -0.404, 0.006),
        (-0.590, -0.343, 0.007),
        (-0.570, -0.286, 0.017),
        (-0.541, -0.18, 0.008),
    ]:
        f = np.hypot(z - x, (h - y) * 0.306)
        skin = mix(skin, [255, 224, 126], 0.88 * smooth(s, s - 0.003, f))
    # Tapered nostril dimples, painted directly on the snout.
    snout = (h - 0.45) * 0.14
    dot = np.hypot((z + 0.884) * 1.35, snout)
    spot = smooth(0.014, 0.006, dot)
    skin = mix(skin, [255, 185, 76], 0.64 * smooth(0.019, 0.010, dot))
    skin = mix(skin, [91, 21, 11], spot * 0.94)
    # Same height field in both the colour and tangent channels.
    height = mask * (0.88 * f - 0.22 * outline + 0.18 * glint + 0.28 * curve)
    height -= 0.63 * spot
    height += 0.32 * np.exp(-(((g + 0.025) / 0.025) ** 2)) * gm
    dy, dx = np.gradient(height)
    nx, ny = -dx * 0.67, -dy * 0.63
    ns = np.sqrt(nx * nx + ny * ny + 1)
    normal = np.stack([nx / ns, ny / ns, 1.0 / ns], axis=2)
    rough = 0.337 + mask * (0.075 * outline - 0.07 * glint - 0.048 * f) + 0.045 * ivory
    metal = 0.085 + mask * (0.10 * f + 0.085 * glint)
    orm = np.stack([np.ones_like(metal), rough, metal], axis=2)
    return (
        texture("Finn's scales", skin),
        texture('Scale relief', 127.5 * (normal[::2, ::2, :] + 1), False),
        texture('Scale luster', 255 * orm[::3, ::3, :], False),
    )


def bake_fins():
    # U runs from root to fringe, V along the rays of each fin.
    u, v = coords(192, 384)
    ray = 13 * v
    veins = np.cos(ray * 2 * np.pi)
    groove = np.exp(-(((1 - veins) / 0.22) ** 2))
    fork = np.exp(-(((1 - np.cos(ray * 4 * np.pi)) / 0.12) ** 2))
    fringe = u + 0.02 * np.sin(6 * np.pi * v) + 0.009 * veins
    c = mix([255, 182, 43], [236, 55, 21], smooth(0.04, 0.83, u))
    c = mix(c, [173, 13, 34], (0.15 + 0.34 * np.sin(np.pi * v) ** 2) * smooth(0.13, 0.78, u))
    c = mix(c, [255, 192, 75], 0.32 * groove + fork * smooth(0.4, 0.75, u) * 0.16)
    c += (9 * veins)[:, :, None]
    side = np.abs(v - 0.5) * 2
    c = mix(c, [255, 163, 42], smooth(0.72, 0.99, side) * 0.6)
    c = mix(c, [255, 224, 156], np.maximum(smooth(0.90, 1.01, fringe), smooth(0.955, 1.0, side)) * 0.94)
    return texture('Silk rays', c)


skin, relief, orm = bake_scales()
main = Batch('Finn | scales', material('Sunset enamel', 0.325, 0.115, skin, relief, orm), True)
face = Batch('Finn | face', material('Tangerine', 0.36, 0.035))
eyes = Batch('Finn | eyes', material('Deep petrol', 0.19, 0.045))
spark = Batch('Finn | catchlights', material('Pearl', 0.2, 0.02, emissive=1.4))
silk = material('Coral voile', 0.343, 0.075, bake_fins(), alpha=0.942)
crest = Batch('Finn | crest', silk, True)
left = Batch('Finn | port fins', silk, True)
right = Batch('Finn | starboard fins', silk, True)


# A rounded forehead with an egg-shaped body and a tapering caudal peduncle.
def shape(z):
    u = clamp((z + 0.94) / 1.39)
    r = sqrt(1 - (1 - u) ** 4) * (1 - 0.83 * u**3.3) * (0.74 + 0.30 * sin(pi * u) - 0.28 * u * u)
    r *= sqrt(max(0, 1 - clamp((u - 0.952) / 0.048) ** 2))
    w = r * 0.354
    h = r * 0.39
    baseline = -0.025 + 0.048 * sin(u * pi) + 0.039 * u
    return w, h, baseline


def body(u, v):
    z = -0.94 + 1.39 * u
    w, h, base = shape(z)
    t = 2 * pi * v
    return (w * sin(t) * (1 - 0.053 * cos(t)), base + h * cos(t), z), (u, v)


main.surface(64, 52, body)
for k in [-1, 1]:
    origin = v3((k * 0.184, 0.085, -0.683))
    d, h, up = axis_frame((k * 0.765, 0.109, -0.748))
    R = 0.151
    # A small profiled ridge completely surrounds each eye.
    ring = [
        (0.131, 0.071, (179, 42, 9)),
        (0.14, 0.065, (255, 178, 53)),
        (0.151, 0.046, (252, 103, 16)),
        (0.161, 0.014, (246, 78, 9)),
        (0.168, -0.027, (238, 72, 14)),
        (0.13, -0.105, (216, 48, 9)),
    ]

    def eyelid(u, v):
        phi = 2 * pi * v
        r, depth, c = ring[round(u * (len(ring) - 1))]
        upper = max(0, sin(phi))
        color = (c[0], c[1] + 30 * (1 - upper), c[2] + 6)
        return origin + (h * cos(phi) + up * sin(phi)) * r + d * (depth + upper * 0.011), color

    face.surface(len(ring) - 1, 44, eyelid)
    # Slight binocular tilt. Teal sunburst irises edge a dark, round pupil.
    front, across, vertical = axis_frame((k * 0.584, 0.085, -0.873))
    hues = [
        (0, (1, 4, 15)),
        (0.25, (1, 4, 15)),
        (0.50, (3, 7, 19)),
        (0.545, (4, 11, 25)),
        (0.552, (16, 43, 54)),
        (0.57, (22, 96, 110)),
        (0.626, (32, 169, 181)),
        (0.68, (17, 125, 149)),
        (0.728, (7, 65, 97)),
        (0.75, (8, 27, 50)),
        (0.78, (19, 30, 39)),
        (0.802, (46, 29, 18)),
        (0.812, (235, 224, 201)),
        (0.91, (255, 251, 236)),
        (1.02, (255, 250, 229)),
        (1.12, (255, 246, 216)),
        (1.22, (250, 239, 208)),
        (1.32, (246, 224, 197)),
        (1.42, (236, 211, 183)),
        (1.53, (233, 204, 179)),
        (1.68, (232, 201, 176)),
    ]

    def iris(u, v):
        phi = 2 * pi * v
        theta, c = hues[round(u * (len(hues) - 1))]
        strength = 1 + (sin(phi * 19) + sin(phi * 47)) * 0.09 - 0.52 * sin(phi) if theta < 0.81 else 1
        return origin + (R + 0.0009) * (
            front * cos(theta) + (across * cos(phi) + vertical * sin(phi)) * sin(theta)
        ), tuple(min(255, x * strength) for x in c)

    eyes.surface(len(hues) - 1, 64, iris)
    for px, py, r in [(0.239, 0.286, 0.020), (-0.238, -0.217, 0.009)]:
        n = (front + across * px + vertical * py).normalized()
        cap(spark, origin + n * (R - 0.0015), n, r, (255, 255, 255), nu=7, nv=14)
# Sculpt a puckered mouth as a section from the throat to the outer lip.
lip = [
    (0, -0.025, (31, 7, 20)),
    (0.45, -0.025, (39, 8, 25)),
    (0.58, -0.036, (65, 8, 21)),
    (0.63, -0.045, (135, 28, 31)),
    (0.7, -0.053, (255, 125, 83)),
    (0.84, -0.054, (255, 156, 86)),
    (0.98, -0.043, (240, 103, 55)),
    (1.06, -0.027, (244, 103, 42)),
    (1.1, -0.006, (249, 103, 34)),
    (1.15, 0.036, (255, 127, 41)),
    (1.1, 0.08, (248, 151, 35)),
]


def mouth(u, v):
    r, d, c = lip[round(u * (len(lip) - 1))]
    theta = 2 * pi * v
    x = 0.083 * r * cos(theta)
    y = -0.056 + 0.062 * r * sin(theta) + 0.009 * r * cos(theta) ** 2
    z = -0.94 + d + 0.026 * (r * cos(theta)) ** 2
    return (x, y, z), c


face.surface(len(lip) - 1, 36, mouth, True)

# A double veil tail, ruffled crest, and paired side fins.
for k, batch in [(-1, left), (1, right)]:

    def caudal(u, v):
        a = 2 * v - 1
        spread = 0.067 + 0.334 * u
        tips = 1.0 - 0.34 * exp(-a * a * 7) - 0.14 * a**8
        wavy = 0.009 * sin(26 * pi * v) * u
        x = k * (0.013 + 0.173 * u**1.55 + 0.034 * sin(v * 5.8 + u * 2.9) * u + wavy * u)
        y = (
            0.04
            + spread * a * (1.0 + u * 0.15 * (0.95 - 1.32 * a**10))
            + 0.023 * sin(5 * u + v * 3) * u
            + 0.013 * sin(5 * u + v * 3) * u * u
        )
        z = 0.318 + u * (0.706 * tips + 0.008 * sin(8 * pi * v) - 0.026 * (1 - a * a))
        return (x, y, z), (u, v)

    batch.surface(12, 65, caudal, flip=k > 0)

    def pectoral(u, v):
        a = v * 2 - 1
        frill = 0.004 * cos(26 * pi * v) * u
        tip = 1.0 - 0.25 * a * a - 0.31 * a**6 + 0.07 * a + 0.009 * sin(v * 8 * pi)
        x = k * (0.23 + 0.163 * (u**0.85) + 0.019 * sin(5 * u + v * 2) * u + frill)
        y = (
            -0.064
            + 0.061 * a
            + u * (-0.067 + 0.095 * a + 0.04 * a * a - 0.024 * a**9)
            + 0.031 * sin(v * 3.3 + u * pi)
        )
        z = -0.446 + 0.031 * a + u * (0.387 * tip + 0.038)
        return (x, y, z), (u, v)

    batch.surface(10, 52, pectoral, flip=k > 0)

    def pelvic(u, v):
        a = 2 * v - 1
        x = k * (0.067 + u * (0.132 + 0.031 * a) + 0.004 * cos(26 * pi * v) * u)
        y = -0.205 + 0.027 * a - u * (0.098 - 0.088 * a + 0.024 * sin(v * pi) + 0.02 * a**9)
        z = -0.234 + u * (0.36 - 0.109 * a * a - 0.10 * a**8 + 0.067 * a)
        return (x, y, z), (u, v)

    batch.surface(8, 39, pelvic, flip=k > 0)


def dorsal(u, v):
    z0 = -0.48 + 0.74 * v
    w, h, b = shape(z0)
    height = 0.029 + 0.216 * sin(v * pi) ** 0.87 + 0.045 * sin(5.2 * v)
    x = u * (0.018 * sin(4 * v) + 0.007 * cos(26 * pi * v))
    y = b + h - 0.047 + u * height
    z = z0 + (0.183 - 0.125 * v) * u * sin(pi * v) ** 0.52
    return (x, y, z), (u, 1 - v)


crest.surface(11, 65, dorsal)
for batch in (main, face, eyes, spark, left, right, crest):
    batch.commit()

export('fish', TMP)
