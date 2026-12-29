"""Sumi, the longfin koi. Run in Blender 5 with its bundled Python:
blender --background --factory-startup --python art/koi.py [-- studio]

The carp is built in a single swim space facing -Z in the game, nose first.
The Blender file retains the packed paint, normal and luster maps and studio.
"""

from math import cos, exp, pi, sin, sqrt
from pathlib import Path
import sys

import bpy
from mathutils import Vector
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
TMP = ROOT / '.cache/koi'
TMP.mkdir(parents=True, exist_ok=True)
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT / 'art'))
from fish_mesh import Batch, axis_frame, cap, clamp, coords, export, material, mix, smooth, texture

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0

# Stations through the low, rounded nose, full shoulders and narrow tailstock.
# Axial position, half breadth, upper and lower ridge in game coordinates.
STATIONS = [
    (-1.030, 0.000, -0.044, -0.044),
    (-1.027, 0.018, -0.025, -0.053),
    (-1.018, 0.039, -0.010, -0.066),
    (-0.997, 0.060, 0.005, -0.081),
    (-0.969, 0.073, 0.027, -0.094),
    (-0.914, 0.088, 0.066, -0.111),
    (-0.842, 0.107, 0.103, -0.126),
    (-0.746, 0.128, 0.138, -0.143),
    (-0.622, 0.148, 0.164, -0.161),
    (-0.490, 0.164, 0.195, -0.181),
    (-0.298, 0.175, 0.226, -0.196),
    (-0.136, 0.172, 0.226, -0.188),
    (0.022, 0.155, 0.203, -0.163),
    (0.170, 0.126, 0.170, -0.136),
    (0.303, 0.092, 0.133, -0.097),
    (0.435, 0.061, 0.099, -0.070),
    (0.553, 0.042, 0.079, -0.061),
    (0.615, 0.034, 0.077, -0.063),
    (0.659, 0.027, 0.081, -0.070),
    (0.697, 0.016, 0.065, -0.056),
    (0.734, 0.000, 0.005, 0.005),
]
START, END = STATIONS[0][0], STATIONS[-1][0]


def section(z):
    """Interpolate the three contours through each station, matching slopes."""
    i = next((i for i in range(1, len(STATIONS)) if STATIONS[i][0] >= z), len(STATIONS) - 1)
    a, b, c, d = STATIONS[max(0, i - 2)], STATIONS[i - 1], STATIONS[i], STATIONS[min(i + 1, len(STATIONS) - 1)]
    length = c[0] - b[0]
    t = clamp((z - b[0]) / length)

    def cubic(j):
        entry = (c[j] - a[j]) / (c[0] - a[0])
        exit = (d[j] - b[j]) / (d[0] - b[0])
        return (
            b[j] + (c[j] - b[j]) * t * t * (3 - 2 * t)
            + length * t * (1 - t) * (entry * (1 - t) - exit * t)
        )

    return cubic(1), cubic(2), cubic(3)


def girth(h):
    return sqrt(max(0, 1 - h * h)) * (1 + 0.052 * h - 0.071 * h**3)


def side(z, y):
    width, top, base = section(z)
    return width * girth((2 * y - top - base) / max(top - base, 1e-7))


def mouth(z):
    t = clamp((z - START) / 0.105)
    return -0.044 - 0.039 * (1 - (1 - t) ** 2) + 0.008 * t**5 + 0.003 * sin(2 * pi * t)


def gill(y):
    return -0.569 - 0.125 * ((y - 0.011) / 0.161) ** 2 - 0.007 * np.sin(y * 37)


def paint():
    u, v = coords(1216, 784)
    z = START + (END - START) * u
    angle = 2 * pi * v
    h = np.cos(angle)
    _, top, base = np.array([section(t) for t in z[0]], dtype=np.float32).T
    y = 0.5 * (top + base + (top - base) * h)
    s = np.sin(angle)

    # Staggered scales follow the narrowing cross section. Each carries its
    # own reflectance, picked-out edge, and small offset in the pigment mask.
    bands = 36 * v + 0.27 * np.sin(4.6 * z + h) * s
    row = np.floor(bands)
    lateral = 2 * (bands - row) - 1
    arc = np.sqrt(1 - 0.885 * lateral**2)
    advance = 20 * z + 2.6 * z**2 + 0.5 * (row % 2) + 0.4 * h * h + 0.97 * h - 0.60 * arc
    column = np.floor(advance)
    phase = advance - column
    seed = np.sin(column * 23.57 + row * 1.91) * np.cos(column * 3.27 + row * 9.68)
    glint = np.sin(119.79 * column + 5.23 * row)
    shaft = np.sin(57.11 * column + 20.03 * row)
    joint = z - gill(y)
    scales = smooth(0.0, 0.044, joint) * smooth(0.703, 0.602, z)
    scales *= 1 - 0.32 * smooth(-0.64, -0.98, h)
    border = np.exp(-((phase - 0.067) / 0.084) ** 2)
    bevel = np.exp(-((phase - 0.908) / 0.094) ** 2) * (0.51 + 0.49 * arc)
    speck = np.exp(-((phase - 0.808) / 0.091) ** 2 - ((lateral - 0.38 * shaft) / 0.29) ** 2)

    # Hand-placed islands of hi and sumi wrap from one flank over the spine.
    # Warping uses only periodic harmonics so no colour seam appears on top.
    warp = (
        0.022 * np.sin(26 * z + 3 * angle)
        + 0.012 * np.cos(49 * z - 8 * angle)
        + 0.006 * np.sin(86 * z + 15 * angle)
        + 0.003 * np.cos(197 * z - 26 * angle)
    )
    dz = z + warp * (0.34 + 0.68 * scales) + scales * (seed * 0.008 + 0.002 * glint)
    da = angle + 0.087 * np.sin(22 * z + 6 * angle) + 0.032 * np.cos(75 * z - 4 * angle)

    def islands(contours):
        field = np.zeros_like(z)
        for center, a, radius, spread, skew in contours:
            x = (dz - center + skew * np.sin(da - a)) / radius
            b = np.sin(0.5 * (da - a)) / sin(spread * 0.5)
            mark = 1 - x * x - b * b
            field = np.maximum(field, smooth(-0.088, 0.121, mark))
        return field

    hi = islands([
        (-0.796, -0.13, 0.158, 1.165, 0.033),
        (-0.427, -0.26, 0.205, 1.405, -0.064),
        (-0.429, 1.07, 0.094, 0.839, 0.058),
        (-0.271, -1.12, 0.146, 0.800, 0.023),
        (0.026, 0.318, 0.163, 1.44, 0.097),
        (0.127, -0.964, 0.104, 0.691, -0.117),
        (0.454, -0.304, 0.132, 1.523, 0.071),
        (0.373, 1.335, 0.062, 0.409, 0.023),
    ])
    ink = islands([
        (-0.554, -1.20, 0.057, 0.433, 0.042),
        (-0.506, 0.527, 0.068, 0.633, -0.066),
        (-0.354, -0.259, 0.041, 0.404, -0.042),
        (-0.138, 1.239, 0.077, 0.723, -0.026),
        (-0.123, 1.738, 0.052, 0.243, -0.030),
        (-0.108, -1.349, 0.064, 0.529, -0.019),
        (-0.044, -1.623, 0.025, 0.287, -0.056),
        (0.134, -0.506, 0.071, 0.596, 0.032),
        (0.072, -0.079, 0.036, 0.289, 0.014),
        (0.254, 1.116, 0.068, 0.61, 0.031),
        (0.398, -1.681, 0.038, 0.425, -0.055),
        (0.531, -0.048, 0.047, 0.68, -0.027),
    ])
    pearl = mix([254, 242, 223], [221, 234, 239], smooth(-0.85, 0.9, h))
    pearl = mix(pearl, [255, 244, 217], 0.47 * smooth(0.40, 0.98, h))
    pearl = mix(pearl, [237, 175, 145], 0.55 * smooth(-0.51, -0.9, z) * smooth(-0.08, -0.71, h))
    red = mix([251, 66, 22], [207, 15, 22], smooth(-0.6, 0.98, h + warp))
    coal = mix([16, 19, 25], [32, 43, 53], smooth(-0.5, 1, h))
    rgb = mix(mix(pearl, red, hi), coal, ink)
    rgb = mix(rgb, [208, 133, 130], 0.39 * np.exp(-((z + 0.691) / 0.103) ** 2 - ((y + 0.052) / 0.071) ** 2))
    # Vary hue across the edges of individual nacreous scales.
    rgb += (scales * (10 * seed + 4 * glint + 3 * shaft + 8 * (phase - 0.5)))[:, :, None] * [1, 0.96, 0.84]
    rgb += (scales * shaft * (1 - hi) * (1 - ink))[:, :, None] * [6.5, 1.3, -7.8]
    rgb = mix(rgb, [22, 29, 42], 0.21 * scales * border)
    rgb = mix(rgb, [253, 254, 250], (0.145 + 0.049 * glint) * scales * bevel)
    rgb = mix(rgb, [249, 249, 255], 0.53 * scales * speck * smooth(0.55, 0.97, seed))

    # Slit, operculum, cheek plates and paired nostrils, with physical relief.
    slit = np.array([mouth(t) for t in z[0]], dtype=np.float32)
    crease = np.exp(-((y - slit) / 0.0046) ** 2) * smooth(-0.908, -0.956, z)
    cheek = smooth(-0.142, -0.083, y) * smooth(0.132, 0.081, y)
    ridge = cheek * np.exp(-((joint + 0.010) / 0.0073) ** 2)
    rgb = mix(rgb, [72, 34, 41], crease)
    rgb = mix(rgb, [79, 54, 51], 0.74 * cheek * np.exp(-(joint / 0.005) ** 2))
    rgb = mix(rgb, [254, 215, 162], 0.50 * ridge)
    for i in range(2):
        bone = z + 0.68 + i * 0.07 + 0.125 * ((y + 0.005) / 0.137) ** 2
        under = cheek * smooth(0.041, -0.043, y)
        rgb = mix(rgb, [154, 112, 96], 0.38 * np.exp(-(bone / 0.005) ** 2) * under)
        rgb = mix(rgb, [254, 240, 219], 0.65 * np.exp(-((bone + 0.009) / 0.006) ** 2) * under)
    eye = np.hypot(z + 0.823, (y - 0.027) * 1.063)
    rgb = mix(rgb, [88, 72, 67], smooth(0.064, 0.031, eye) * 0.69)
    nose = np.hypot(z + 0.941, (y - 0.009) * 1.21)
    pore = smooth(0.010, 0.004, nose)
    rgb = mix(rgb, [216, 159, 118], smooth(0.018, 0.008, nose) * 0.69)
    rgb = mix(rgb, [58, 39, 41], pore)
    canal = y - 0.014 * np.cos(6 * z + 1.2)
    rgb = mix(rgb, [58, 67, 85], scales * 0.27 * np.exp(-(canal / 0.002) ** 2))
    rgb = mix(rgb, [255, 247, 222], scales * 0.34 * np.exp(-((canal - 0.0035) / 0.002) ** 2))

    height = scales * (0.45 * phase + 0.15 * arc - 0.09 * border + 0.05 * bevel + 0.08 * seed)
    height += ridge * 0.49 - 0.68 * crease - 0.61 * pore
    dy, dx = np.gradient(height)
    nx, ny = -1.24 * dx, -1.07 * dy
    magnitude = np.sqrt(1 + nx * nx + ny * ny)
    normal = np.stack([nx / magnitude, ny / magnitude, 1 / magnitude], axis=2)
    rough = 0.304 + scales * (0.067 * border - 0.072 * bevel + 0.034 * glint - 0.04 * phase) + 0.016 * ink
    metal = 0.104 + scales * (0.15 + 0.083 * bevel + 0.041 * glint) - 0.046 * ink
    orm = np.stack([np.ones_like(rough), rough, metal], axis=2)
    return (
        texture('Silk and lacquer', rgb, quality=95),
        texture('Overlapping scales', 127.5 * (1 + normal[::2, ::2]), False),
        texture('Ginrin luster', 255 * orm[::4, ::4], False),
    )


def voile():
    """Fin atlas, with each ray bifurcating as it reaches the fringe."""
    u, v = coords(192, 768)
    band = np.floor(3 * v)
    a = 3 * v - band
    f = a * np.where(band == 0, 20, np.where(band == 1, 15, 24))
    split = smooth(0.27, 0.94, u) * 0.28
    lines = np.exp(-((1 - np.cos(2 * pi * (f + split))) / 0.38) ** 2)
    lines += np.exp(-((1 - np.cos(2 * pi * (f - split))) / 0.38) ** 2)
    lines = np.minimum(1, lines)
    flare = 0.02 * np.cos(22 * a + 5 * u) + 0.04 * np.sin(9 * a - u * 2)
    base = mix([225, 164, 110], [202, 213, 216], smooth(0.11, 0.85, u + flare))
    base = mix(base, [252, 241, 211], 0.55 * smooth(0.71, 0.99, u + flare))
    marks = np.where(
        band == 0,
        smooth(0.46, 0.18, u + np.abs(a - 0.39) * 0.48 + flare),
        np.where(band == 1, smooth(0.48, 0.29, u + (a - 0.52) ** 2 + flare), 0),
    )
    base = mix(base, [44, 50, 59], marks * 0.93)
    base = mix(base, [231, 48, 26], (band == 2) * smooth(0.46, 0.09, u + flare) * 0.86)
    base = mix(base, [254, 243, 219], (0.59 - marks * 0.35) * lines)
    base = mix(base, [253, 244, 218], 0.86 * smooth(0.91, 0.984, u + flare * 0.3))
    base = mix(base, [255, 248, 224], 0.83 * smooth(0.067, 0.004, np.minimum(a, 1 - a)))
    return texture('Forked silk rays', base)


skin, relief, luster = paint()
glaze = material('Porcelain and sumi', 0.29, 0.15, skin, relief, luster)
bsdf = glaze.node_tree.nodes.get('Principled BSDF')
bsdf.inputs['Coat Weight'].default_value = 0.21
bsdf.inputs['Coat Roughness'].default_value = 0.18
body = Batch('Sumi | carp', glaze, True)
face = Batch('Sumi | lips, barbels and gills', material('Gold and coral', 0.34, 0.093))
eyes = Batch('Sumi | eyes', material('Amber and obsidian', 0.147, 0.082))
lights = Batch('Sumi | catchlights', material('Dew', 0.217, 0.035, emissive=0.85))
fins = Batch('Sumi | flowing fins', material('Ivory silk', 0.33, 0.109, voile(), alpha=0.79), True)


def flank(u, v):
    u = 0.5 - 0.5 * cos(pi * u)
    z = START + (END - START) * u
    width, top, base = section(z)
    h = cos(2 * pi * v)
    x = width * girth(h) * (1 if v <= 0.5 else -1)
    y = (top + base + h * (top - base)) * 0.5
    return (x, y, z), (u, v)


body.surface(104, 44, flank)


def appendage(batch, curve, thickness, pigment, segments=17, ring=8):
    """A tapered swept tube with a smooth turn at its free end."""
    def sample(u, v):
        tangent = Vector(curve(min(1, u + 0.003))) - Vector(curve(max(0, u - 0.003)))
        _, a, b = axis_frame(tangent)
        d = 2 * pi * v
        point = Vector(curve(u)) + thickness(u) * (cos(d) * a + sin(d) * b)
        return point, pigment(u, v)
    batch.surface(segments, ring, sample, flip=True)


for sign in [-1, 1]:
    z_eye, y_eye = -0.823, 0.027
    center = Vector((sign * (side(z_eye, y_eye) - 0.001), y_eye, z_eye))
    d, right, up = axis_frame((sign * 0.91, 0.315, -0.282))
    rings = [
        (0.000, 0.019, (3,  7, 13)),
        (0.013, 0.018, (5, 11, 18)),
        (0.020, 0.015, (9, 13, 19)),
        (0.021, 0.015, (99, 56, 23)),
        (0.022, 0.014, (247, 170, 71)),
        (0.026, 0.013, (168, 122, 65)),
        (0.030, 0.012, (235, 203, 124)),
        (0.033, 0.010, (252, 226, 176)),
        (0.035, 0.008, (71, 63, 57)),
        (0.037, 0.006, (19, 27, 33)),
        (0.039, 0.004, (67, 56, 50)),
        (0.042, -0.004, (167, 142, 125)),
        (0.046, -0.012, (233, 209, 194)),
    ]

    def cornea(u, v):
        r, depth, col = rings[round(u * (len(rings) - 1))]
        a = 2 * pi * v
        fleck = (0.113 * sin(22 * a) + 0.13 * sin(37 * a)) if 0.02 < r < 0.034 else 0
        f = 1 - 0.26 * sin(a) + fleck
        p = center + d * depth + r * (right * cos(a) + up * sin(a))
        edge = clamp((r - 0.032) / 0.014)
        p.x = p.x * (1 - edge) + sign * (side(p.z, p.y) + 0.005 - 0.007 * edge**3) * edge
        return p, tuple(min(255, c * f) for c in col)

    eyes.surface(len(rings) - 1, 48, cornea)
    cap(lights, center + d * 0.0178 + right * 0.007 + up * 0.009, d, 0.0046, (255, 253, 241), nu=5, nv=11)
    cap(lights, center + d * 0.016 - right * 0.011 - up * 0.007, d, 0.0018, (251, 254, 249), nu=5, nv=9)

    # Fleshy underslung mouth with a narrow dark aperture.
    profile = [
        (-0.013, 0.000, (227, 169, 138)),
        (-0.009, 0.003, (248, 180, 135)),
        (-0.006, 0.004, (233, 129, 99)),
        (-0.003, 0.002, (111, 55, 51)),
        (-0.002, 0.001, (48, 32, 33)),
        (0.002, 0.001, (43, 29, 34)),
        (0.004, 0.002, (136, 76, 68)),
        (0.007, 0.005, (246, 164, 122)),
        (0.012, 0.002, (240, 197, 171)),
        (0.016, -0.001, (238, 212, 181)),
    ]

    def lip(u, v):
        z = START + u**1.84 * 0.105
        off, raise_by, color = profile[round(v * (len(profile) - 1))]
        f = (1 - u**3) ** 0.47
        y = mouth(z) + f * off
        x = side(z, y) + f * raise_by * min(1, u * 6)
        z -= 0.0051 * exp(-((u / 0.277) ** 2))
        return (sign * x, y, z), color

    face.surface(34, len(profile) - 1, lip, flip=sign > 0)
    edge_colors = [
        (-0.016, -0.001, (238, 191, 153)),
        (-0.011, 0.002, (248, 212, 166)),
        (-0.006, 0.003, (253, 221, 178)),
        (-0.003, 0.002, (188, 120, 85)),
        (0.002, -0.001, (83, 57, 46)),
    ]

    def operculum(u, v):
        y = -0.129 + 0.219 * u
        off, depth, pigment = edge_colors[round(v * (len(edge_colors) - 1))]
        t = sin(u * pi) ** 0.74
        z = gill(y) + off * t
        return (sign * (side(z, y) + depth * t), y, z), tuple(i * (1 - 0.22 * u) for i in pigment)

    face.surface(25, len(edge_colors) - 1, operculum, flip=sign < 0)

    # The outer barbel reaches past the lips, the inner one curls underneath.
    for inner in [False, True]:
        def barbel(u):
            if inner:
                return (sign * (0.052 + 0.041 * u + 0.007 * sin(4.6 * u)),
                        -0.067 - 0.088 * u, -0.983 - 0.03 * sin(pi * u) + 0.046 * u)
            return (sign * (0.066 + 0.073 * u + 0.017 * sin(4.5 * u)),
                    -0.075 - 0.050 * sin(pi * 0.86 * u) - 0.048 * u,
                    -0.946 - 0.023 * sin(1.83 * pi * u) + 0.115 * u)

        def tint(u, v):
            light = 0.9 + 0.092 * sin(2 * pi * v)
            return tuple((a + (b - a) * u) * light for a, b in zip((239, 154, 111), (255, 239, 191)))

        appendage(face, barbel, lambda u: (0.0061 if inner else 0.0074) * (1 - u) ** 0.73, tint)

    # Paired soft rays fan aft with a rounded leading edge and scalloped trim.
    def pectoral(u, v):
        base_z = -0.551 + 0.035 * v
        base_y = -0.053 - 0.060 * (1 - v)
        reach = 0.133 + 0.195 * sin(pi * v * 0.77) ** 0.62 - 0.047 * v**11
        z = base_z + u * (reach + 0.003 * cos(30 * pi * v))
        y = base_y - u * (0.135 - 0.084 * v - 0.040 * (1 - v) ** 6) + 0.044 * u * u
        x = side(base_z, base_y) - 0.007 + 0.077 * sin(u * 2.03) + 0.0021 * u * cos(30 * pi * v)
        return (sign * x, y, z), (u, (1.01 + 0.98 * v) / 3)

    fins.surface(10, 45, pectoral, flip=sign > 0)

    def ventral(u, v):
        z = -0.037 + 0.058 * v + u * (0.185 - 0.111 * (1 - v) ** 4 - 0.042 * v**4)
        y = -0.134 - u * (0.096 - 0.052 * v - 0.014 * (1 - v) ** 9)
        x = 0.047 + 0.016 * v + u * (0.066 + 0.022 * v) + 0.0018 * u * cos(24 * pi * v)
        return (sign * x, y, z), (u, 0.73 + 0.165 * v)

    fins.surface(7, 36, ventral, flip=sign > 0)


def caudal(u, v):
    q = 2 * v - 1
    reach = 0.265 + 0.262 * abs(q)**1.57 - 0.096 * q**14 + 0.012 * q
    ripple = 0.004 * cos(40 * pi * v) - 0.011 * sin(8 * pi * v)
    z = 0.624 + u * (reach + ripple)
    y = 0.008 + 0.069 * q + u * (0.212 * q - 0.034 * q**10 * q) + 0.017 * u**2 * sin(2 * pi * v)
    y += 0.032 * q * sin(pi * u) + 0.015 * u * q**2 * cos(4.81 * u)
    x = 0.030 * u**2 * sin(3 * pi * v + 1.17 * u) + 0.0023 * cos(40 * pi * v) * u
    return (x, y, z), (u, (0.006 + v * 0.988) / 3)


def dorsal(u, v):
    base = -0.274 + 0.697 * v
    _, top, _ = section(base)
    x = u * (0.0019 * cos(48 * pi * v) + 0.008 * sin(3 * pi * v))
    y = top - 0.016 + u * (
        0.156 - 0.099 * (1 - exp(-6.5 * v)) - 0.027 * v**12 - 0.042 * (1 - v)**14
        + 0.017 * sin(3 * pi * v + 0.2)
        + 0.0019 * cos(48 * pi * v)
    )
    z = base + u * (0.169 - 0.096 * v + 0.008 * sin(3 * pi * v)) - 0.034 * (1 - v) * sin(pi * u)
    return (x, y, z), (u, (2.007 + 0.985 * v) / 3)


def anal(u, v):
    z = 0.227 + 0.193 * v
    _, _, base = section(z)
    x = u * (0.0015 * cos(30 * pi * v) + 0.0045 * sin(2 * pi * v))
    y = base + 0.013 - u * (0.119 - 0.095 * v**1.12 - 0.024 * (1 - v) ** 10)
    z += u * (0.116 - 0.046 * v)
    return (x, y, z), (u, 0.723 + 0.201 * v)


fins.surface(13, 80, caudal)
fins.surface(8, 72, dorsal)
fins.surface(7, 45, anal, flip=True)

for part in [body, face, eyes, lights, fins]:
    part.commit()
export('koi', TMP)
