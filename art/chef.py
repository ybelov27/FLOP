"""Build the hapless chef from hand-authored parametric profiles and curves.
Run: blender --background --factory-startup -P art/chef.py [-- studio]
Units are metres. The GLB faces +Z, all parts share the same origin at the shoes.
"""

import sys
import tempfile
from math import cos, exp, pi, sin, sqrt
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'art'))
from portable_blend import save_project

TMP = Path(tempfile.gettempdir()) / 'chef3d'
TMP.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene


def clamp(t):
    return min(1, max(0, t))


def blend(a, b, t):
    t = clamp(t)
    return tuple(x + t * (y - x) for x, y in zip(a, b))


def shade(rgb, v):
    return tuple(min(255, max(0, x * v)) for x in rgb)


def srgb(rgb):
    return tuple((x / 255.0 / 12.92 if x < 10.31 else ((x / 255.0 + 0.055) / 1.055) ** 2.4) for x in rgb) + (
        1.0,
    )


def catmull(rows, t):
    """Uniform cubic interpolation of any list of position + profile values."""
    k = clamp(t) * (len(rows) - 1)
    i = int(k)
    n = len(rows) - 1
    u = k - i
    a, b, c, d = rows[max(0, i - 1)], rows[i], rows[min(n, i + 1)], rows[min(n, i + 2)]
    return tuple(
        0.5 * (2 * x + (y - w) * u + (2 * w - 5 * x + 4 * y - z) * u * u + (-w + 3 * x - 3 * y + z) * u * u * u)
        for w, x, y, z in zip(a, b, c, d)
    )


class Batch:
    def __init__(self, name, rough=0.5, metal=0.0):
        self.name = name
        self.verts = []
        self.colors = []
        self.faces = []
        self.mat = bpy.data.materials.new(name)
        if not self.mat.use_nodes:
            self.mat.use_nodes = True
        nt = self.mat.node_tree
        b = nt.nodes.get('Principled BSDF')
        b.inputs['Roughness'].default_value = rough
        b.inputs['Metallic'].default_value = metal
        c = nt.nodes.new('ShaderNodeVertexColor')
        c.layer_name = 'Pigment'
        c.location = (-440, 150)
        nt.links.new(c.outputs['Color'], b.inputs['Base Color'])

    def grid(self, nu, nv, fn, flip=False):
        start = len(self.verts)
        for j in range(nv + 1):
            for i in range(nu + 1):
                p, c = fn(i / nu, j / nv)
                self.verts.append((p[0], -p[2], p[1]))
                self.colors.append(srgb(c))
                if j and i:
                    n = start + j * (nu + 1) + i
                    face = (n - nu - 2, n - nu - 1, n, n - 1)
                    self.faces.append(tuple(reversed(face)) if flip else face)

    def commit(self):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.verts, [], self.faces)
        mesh.materials.append(self.mat)
        attr = mesh.color_attributes.new(name='Pigment', type='BYTE_COLOR', domain='POINT')
        for i, rgb in enumerate(self.colors):
            attr.data[i].color = rgb
        for p in mesh.polygons:
            p.use_smooth = True
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.000001)
        bm.to_mesh(mesh)
        bm.free()
        mesh.update()
        obj = bpy.data.objects.new('Chef | ' + self.name, mesh)
        bpy.context.collection.objects.link(obj)

    def ball(self, at, rad, col, nu=16, nv=9, angle=0):
        def fn(u, v):
            a = 2 * pi * u
            h = pi * (v - 0.5)
            x, y, z = cos(h) * sin(a), sin(h), cos(h) * cos(a)
            X = x * rad[0]
            Y = y * rad[1]
            rgb = col(x, y, z) if callable(col) else col
            return (
                at[0] + X * cos(angle) - Y * sin(angle),
                at[1] + X * sin(angle) + Y * cos(angle),
                at[2] + z * rad[2],
            ), rgb

        self.grid(nu, nv, fn)

    def lathe(self, rows, col, nu=28, nv=None, warp=None):
        """Rings are y, horizontal radius, depth radius, centre z, centre x."""

        def fn(u, v):
            a = 2 * pi * u
            y, rx, rz, z, x = catmull(rows, v)
            pos = x + rx * sin(a), y, z + rz * cos(a)
            if warp:
                pos = warp(a, v, pos)
            return pos, col(a, v) if callable(col) else col

        self.grid(nu, nv or (len(rows) - 1) * 2, fn)

    def sweep(self, rows, col, nu=10, nv=None):
        """Sections perpendicular to a cubic spline with elliptical radii."""
        n = nv or (len(rows) - 1) * 2
        frames = []
        for j in range(n + 1):
            v = j / n
            x, y, z, rx, rz = catmull(rows, v)
            T = (Vector(catmull(rows, v + 0.001)[:3]) - Vector(catmull(rows, v - 0.001)[:3])).normalized()
            A = T.cross(Vector((0, 0, 1))).normalized()
            B = A.cross(T)
            frames.append((Vector((x, y, z)), A * rx, B * rz))

        def fn(u, v):
            p, X, Z = frames[round(n * v)]
            a = 2 * pi * u
            return p + X * sin(a) + Z * cos(a), col(a, v) if callable(col) else col

        self.grid(nu, n, fn)


cloth = Batch('Twill', 0.721)
skin = Batch('Peach', 0.468)
hair = Batch('Espresso', 0.432)
glass = Batch('Glaze', 0.216, 0.05)
brass = Batch('Brass', 0.27, 0.72)
porcelain = (247, 246, 238)
seam = (196, 199, 206)
stripe = (201, 32, 31)
scarlet = (223, 39, 39)
garnet = (130, 13, 26)
peach = (249, 169, 109)
tan = (195, 98, 63)
rose = (251, 117, 82)
coffee = (48, 24, 25)
ink = (30, 32, 49)
shoe = (42, 30, 38)
gold = (240, 172, 53)
cream = (255, 252, 230)
for s in [-1, 1]:
    x = s * 0.223

    # Leather brogues and pressed trousers.
    def foot(a, v, p):
        X, Y, Z = p
        return X + s * 0.18 * Z, Y, Z

    glass.lathe(
        [
            (0, 0.0, 0.0, 0.073, x),
            (0.012, 0.145, 0.236, 0.073, x),
            (0.035, 0.165, 0.255, 0.073, x),
            (0.062, 0.164, 0.252, 0.073, x),
            (0.070, 0.144, 0.228, 0.073, x),
        ],
        lambda a, v: blend((24, 21, 32), (67, 46, 41), 0.7 * v),
        20,
        8,
        foot,
    )
    hair.lathe(
        [
            (0.052, 0.153, 0.246, 0.079, x),
            (0.083, 0.164, 0.248, 0.077, x),
            (0.15, 0.147, 0.228, 0.075, x),
            (0.202, 0.135, 0.164, 0.021, x),
            (0.249, 0.112, 0.113, -0.012, x),
            (0.252, 0.0, 0.0, -0.012, x),
        ],
        lambda a, v: blend(shoe, (73, 47, 46), sin(pi * v) * 0.62),
        24,
        11,
        foot,
    )
    cloth.lathe(
        [
            (0.179, 0.116, 0.128, -0.019, x),
            (0.211, 0.157, 0.145, -0.022, x),
            (0.24, 0.163, 0.147, -0.024, x),
            (0.285, 0.144, 0.14, -0.027, x),
            (0.36, 0.159, 0.165, -0.025, x),
            (0.57, 0.188, 0.176, -0.015, x * 0.96),
            (0.744, 0.206, 0.201, -0.038, x * 0.93),
            (0.79, 0.18, 0.16, -0.04, x * 0.93),
        ],
        lambda a, v: shade(ink, 0.87 + 0.22 * v + 0.13 * cos(5 * a + v * 2.0) - 0.09 * cos(10 * pi * v)),
        20,
        14,
    )
    for y, z in [(0.145, 0.306), (0.165, 0.29), (0.182, 0.268)]:
        cx = x + s * 0.18 * z
        cloth.sweep(
            [
                (cx - 0.072, y - 0.011, z - 0.035, 0.005, 0.006),
                (cx, y + 0.005, z, 0.007, 0.007),
                (cx + 0.072, y - 0.011, z - 0.035, 0.005, 0.006),
            ],
            (128, 86, 60),
            7,
            6,
        )

# Jacket with lightly shaded placket, rounded shoulders and double brass buttons.
belly = [
    (0.47, 0.32, 0.23, 0.0, 0),
    (0.51, 0.425, 0.334, 0.0, 0),
    (0.64, 0.463, 0.382, 0.011, 0),
    (0.81, 0.496, 0.409, 0.037, 0),
    (0.948, 0.481, 0.399, 0.029, 0),
    (1.103, 0.453, 0.371, 0.015, 0),
    (1.30, 0.427, 0.339, -0.004, 0),
    (1.425, 0.427, 0.286, -0.023, 0),
    (1.505, 0.328, 0.234, -0.026, 0),
    (1.536, 0.168, 0.149, -0.028, 0),
]


def jacket(a, v):
    dark = 0.15 * (0.5 + 0.5 * cos(7 * a + 1.3 * v)) ** 3 + 0.62 * (1 - clamp(v * 3.5))
    return blend(porcelain, (146, 157, 182), dark)


cloth.lathe(belly, jacket, 36, 22)


def profile(rows, y):
    lo, hi = 0.0, 1.0
    for _ in range(12):
        mid = (lo + hi) * 0.5
        if catmull(rows, mid)[0] > y:
            hi = mid
        else:
            lo = mid
    return catmull(rows, mid)


def torsofront(x, y):
    _, rx, rz, z, _ = profile(belly, y)
    return z + rz * sqrt(max(0.0, 1.0 - (x / rx) ** 2))


placket = []
for i in range(10):
    y = 0.919 + 0.054 * i
    x = 0.219 + 0.021 * i / 9
    placket.append((x, y, torsofront(x, y) + 0.003, 0.008, 0.008))
cloth.sweep(placket, (111, 108, 112), 7, 12)
for x in [-0.144, 0.144]:
    for y in [1.028, 1.18, 1.33]:
        z = torsofront(x, y)
        hair.ball((x, y, z), (0.041, 0.041, 0.019), ink, 14, 7)
        brass.ball((x, y, z + 0.014), (0.027, 0.027, 0.012), gold, 12, 6)


# A teal pinstriped apron tied at the hip, with a stitched hem.
def apron(u, v):
    a = (u - 0.5) * (2.78 + 0.05 * v)
    hem = 0.369 + 0.06 * abs(u - 0.5) + 0.021 * sin(4 * u + 0.14)
    y = hem + v * (0.943 - hem)
    _, rx, rz, z, _ = profile(belly, max(y, 0.62))
    folds = (0.5 + 0.5 * cos(8 * a + 3 * v)) * (1 - v) ** 1.3
    depth = 0.014 + 0.025 * folds + 0.024 * (1 - v)
    x = (rx + depth) * sin(a)
    z = z + (rz + depth) * cos(a)
    cloth_color = blend((31, 76, 96), (51, 111, 125), 0.37 + 0.63 * folds)
    if abs(((u * 20) % 1) - 0.5) < 0.095:
        cloth_color = blend(cloth_color, (142, 180, 185), 0.59)
    if 0.049 < v < 0.063:
        cloth_color = (153, 193, 185)
    return (x, y, z), cloth_color


cloth.grid(120, 18, apron)


# Patch pocket with stitched folded edge and two antique brass rivets.
def pocket(u, v):
    U = 0.5 + (u - 0.5) * (0.294 - 0.051 * (1 - v) ** 8)
    V = 0.176 + 0.528 * v + 0.021 * (2 * u - 1) ** 2
    (x, y, z), _ = apron(U, V)
    seam = min(u, 1 - u, v)
    c = blend((26, 65, 87), (45, 101, 116), v * 0.67 + 0.23 * cos(3 * u))
    if seam < 0.041 or 0.895 < v < 0.948:
        c = (100, 151, 150)
    return (x, y, z + 0.012 + 0.008 * sin(pi * u) * v), c


cloth.grid(28, 16, pocket)
for u in [0.1, 0.90]:
    (x, y, z), _ = pocket(u, 0.86)
    brass.ball((x, y, z), (0.014, 0.015, 0.008), gold, 10, 6)

cloth.lathe(
    [
        (0.879, 0.484, 0.397, 0.026, 0),
        (0.892, 0.51, 0.422, 0.032, 0),
        (0.941, 0.503, 0.418, 0.029, 0),
        (0.968, 0.491, 0.411, 0.029, 0),
        (0.979, 0.463, 0.389, 0.024, 0),
    ],
    lambda a, v: blend((20, 46, 70), (39, 99, 120), sin(v * pi)),
    32,
    8,
)
cloth.ball((-0.486, 0.920, 0.13), (0.089, 0.071, 0.084), (29, 71, 83))
for s in [-1, 1]:
    f = []
    for i in range(8):
        t = i / 7
        f.append(
            (
                -0.51 - s * 0.053 * t - 0.051 * sin(pi * 0.61 * t),
                0.93 - t * (0.265 - 0.05 * s),
                0.134 + s * 0.082 * t + 0.032 * sin(5 * t),
                0.037 + 0.025 * t,
                0.014,
            )
        )
    cloth.sweep(f, (38, 91, 105), 8, 10)

# Shoulders, rolled cuffs, bare forearms and expressive five-fingered hands.
for s in [-1, 1]:

    def arm(x, y, z):
        t = clamp((x - 0.336) / 0.77)
        return s * (x + 0.044 * t * s), y - 0.054 * s * t, z + 0.056 * s * t

    def arm_path(p):
        return [(*arm(x, y, z), rx, rz) for x, y, z, rx, rz in p]

    sleeve = [
        (0.27, 1.376, -0.03, 0.088, 0.103),
        (0.384, 1.374, -0.031, 0.153, 0.165),
        (0.539, 1.427, -0.057, 0.166, 0.156),
        (0.65, 1.533, -0.08, 0.154, 0.153),
        (0.723, 1.66, -0.059, 0.126, 0.132),
        (0.766, 1.724, -0.055, 0.132, 0.131),
    ]
    cloth.sweep(
        arm_path(sleeve),
        lambda a, v: blend((209, 208, 207), porcelain, 0.44 + 0.34 * v + 0.16 * cos(4 * a + v)),
        16,
        16,
    )
    cuff = [
        (0.652, 1.54, -0.078, 0.14, 0.14),
        (0.658, 1.564, -0.075, 0.175, 0.168),
        (0.684, 1.611, -0.069, 0.179, 0.176),
        (0.739, 1.697, -0.05, 0.156, 0.158),
        (0.763, 1.739, -0.041, 0.158, 0.152),
        (0.776, 1.756, -0.038, 0.133, 0.128),
        (0.776, 1.756, -0.038, 0.10, 0.10),
    ]
    cloth.sweep(
        arm_path(cuff), lambda a, v: blend((162, 166, 184), porcelain, 0.13 + 0.83 * sin(pi * v) ** 0.6), 18, 12
    )
    forearm = [
        (0.737, 1.688, -0.071, 0.119, 0.122),
        (0.8, 1.79, -0.036, 0.115, 0.112),
        (0.921, 1.975, 0.029, 0.086, 0.085),
        (0.967, 2.042, 0.061, 0.087, 0.072),
        (0.993, 2.085, 0.070, 0.043, 0.038),
    ]
    skin.sweep(arm_path(forearm), lambda a, v: blend(tan, peach, 0.14 + 0.85 * sin(pi * 0.85 * v)), 14, 10)
    palm = arm(1.009, 2.09, 0.07)
    skin.ball(
        palm,
        (0.141, 0.157, 0.089),
        lambda x, y, z: blend(peach, rose, 0.11 + 0.17 * y + 0.18 * z),
        18,
        11,
        -s * 0.41,
    )
    # The thumb follows a lower arc. Rounded tips are part of each finger profile.
    fingers = [
        ((0.929, 2.079, 0.074), (0.842, 2.10, 0.124), (0.783, 2.143, 0.149), 0.052),
        ((0.924, 2.147, 0.071), (0.909, 2.266, 0.082), (0.884, 2.350, 0.109), 0.042),
        ((0.992, 2.178, 0.064), (1.015, 2.295, 0.073), (1.045, 2.405, 0.097), 0.043),
        ((1.061, 2.16, 0.064), (1.135, 2.262, 0.073), (1.196, 2.323, 0.112), 0.040),
        ((1.103, 2.106, 0.068), (1.19, 2.168, 0.078), (1.259, 2.188, 0.099), 0.036),
    ]
    for start, knee, end, r in fingers:
        p = Vector(start)
        q = Vector(knee)
        e = Vector(end)
        d = (e - q).normalized()
        finger = [
            (*p, r * 1.12, r),
            (*q, r, r * 0.95),
            (*e, r * 0.92, r * 0.93),
            (*(e + d * r * 0.62), r * 0.62, r * 0.67),
            (*(e + d * r * 0.87), 0, 0),
        ]
        skin.sweep(arm_path(finger), lambda a, v: blend(peach, rose, 0.48 * v**1.4), 10, 9)

# Knotted red silk neckerchief.
skin.ball((0, 1.548, -0.014), (0.242, 0.217, 0.222), tan, 20, 11)
cloth.lathe(
    [
        (1.397, 0.25, 0.253, 0.01, 0),
        (1.438, 0.326, 0.308, 0.012, 0),
        (1.502, 0.323, 0.309, 0.011, 0),
        (1.545, 0.308, 0.29, 0.011, 0),
        (1.567, 0.248, 0.211, 0.012, 0),
    ],
    lambda a, v: blend(garnet, scarlet, 0.22 + 0.77 * sin(pi * v) ** 0.73),
    24,
    12,
    lambda a, v, p: (p[0], p[1] - 0.041 * cos(a), p[2] + 0.022 * cos(a * 4)),
)
for s in [-1, 1]:
    sash = []
    for i in range(7):
        u = i / 6
        x = s * (0.02 + 0.095 * u)
        y = 1.418 - u * (0.177 + s * 0.03)
        sash.append(
            (
                x,
                y,
                torsofront(x, y) + 0.056 + 0.016 * sin(5 * u),
                0.054 * (1 - u**4) + 0.002,
                0.025 * (1 - u * u),
            )
        )
    cloth.sweep(sash, lambda a, v: blend(garnet, scarlet, 0.3 + 0.57 * cos(a) ** 2), 10, 13)
cloth.ball((0, 1.418, 0.371), (0.086, 0.082, 0.069), stripe, 18, 9, 0.16)

# A broad pear-shaped face. Reddish blush and socket shadows are baked into vertex colours.
cy = 1.963
ry = 0.464
cz = 0.045


def head_profile(h):
    f = sqrt(max(0, 1 - h * h))
    return 0.491 * f * (1 - 0.155 * h), 0.417 * f * (1 - 0.045 * h)


def head_front(x, y):
    rx, rz = head_profile((y - cy) / ry)
    return cz + rz * sqrt(max(0, 1 - (x / max(0.001, rx)) ** 2))


def head(u, v):
    h = sin(pi * (v - 0.5))
    a = 2 * pi * u
    rx, rz = head_profile(h)
    x = rx * sin(a)
    z = cz + rz * cos(a)
    y = cy + h * ry
    blush = exp(-(((abs(x) - 0.292) / 0.14) ** 2) - ((y - 1.924) / 0.118) ** 2) * clamp((z - 0.13) * 5)
    eye = exp(-(((abs(x) - 0.164) / 0.145) ** 2) - ((y - 2.111) / 0.136) ** 2) * clamp((z - 0.13) * 5)
    c = blend(peach, (220, 122, 72), 0.38 * h * h + 0.23 * (1 - cos(a)))
    c = blend(c, rose, 0.81 * blush)
    c = blend(c, (165, 68, 42), 0.7 * eye)
    return (x, y, z), c


skin.grid(64, 32, head)
for s in [-1, 1]:
    # Ears with helix and flushed inner ear.
    skin.ball(
        (s * 0.489, 1.995, 0.041),
        (0.115, 0.139, 0.083),
        lambda x, y, z: blend(peach, rose, 0.38 + 0.24 * x * s),
        19,
        12,
        -s * 0.29,
    )
    skin.ball((s * 0.516, 1.995, 0.108), (0.058, 0.081, 0.016), (200, 88, 57), 14, 8, -s * 0.27)
    skin.ball((s * 0.497, 1.969, 0.123), (0.036, 0.043, 0.016), (246, 141, 91), 12, 8, -s * 0.27)

# Sideburns and a scalloped ring of hair.
hair.ball((0, 2.107, -0.072), (0.49, 0.347, 0.407), coffee, 24, 16)
for i in range(11):
    a = pi * 0.397 + i * (pi * 1.206) / 10
    x = 0.415 * sin(a)
    z = 0.35 * cos(a) - 0.003
    y = 2.104 + 0.034 * cos(a * 2.15)
    hair.ball(
        (x, y, z),
        (0.101, 0.173, 0.117),
        lambda x, y, z: blend((31, 19, 27), (87, 39, 28), 0.4 + 0.18 * y + 0.28 * z),
        13,
        8,
        0.24 * sin(a),
    )


# An open mouth over the curved jaw, with lower lip, tongue and visible front teeth.
def jaw(u, v):
    a = 2 * pi * v
    x = 0.155 * u * cos(a)
    y = 1.782 + 0.115 * u * sin(a) - 0.024 * (x / 0.155) ** 2
    raise_z = 0.012 + 0.016 * exp(-(((u - 0.94) / 0.06) ** 2))
    c = blend((47, 11, 26), (103, 18, 32), u**2)
    c = blend(c, (194, 68, 49), clamp((u - 0.82) * 11.0))
    c = blend(c, (249, 140, 92), clamp((u - 0.9) * 10.0))
    return (x, y, head_front(x, y) + raise_z), c


skin.grid(13, 42, jaw)


def tongue(u, v):
    a = 2 * pi * v
    x = 0.084 * u * cos(a)
    y = 1.716 + 0.031 * u * sin(a)
    return (x, y, head_front(x, y) + 0.022 + 0.006 * (1 - u)), blend(
        (226, 61, 67), (248, 109, 100), 0.5 + 0.5 * sin(a)
    )


skin.grid(4, 24, tongue)
for s in [-1, 1]:
    glass.ball((s * 0.044, 1.854, 0.473), (0.05, 0.05, 0.019), cream, 14, 8, s * 0.096)
# Wide eyes, green irises, a single warm highlight and thick worried eyebrows.
for s in [-1, 1]:
    x = s * 0.17
    y = 2.089 + 0.006 * s
    z = head_front(x, y) + 0.002
    # Blend the orbital rim into the cheeks with a thin darker crease.
    rings = [
        (0.944, 0.033, (137, 63, 39)),
        (0.972, 0.027, (185, 82, 50)),
        (1.0, 0.023, (236, 134, 87)),
        (1.038, 0.013, (254, 171, 105)),
        (1.09, -0.013, (245, 147, 89)),
        (1.13, -0.058, (222, 114, 69)),
        (1.052, -0.127, (199, 104, 64)),
    ]

    def lids(u, v):
        a = 2 * pi * v
        r, depth, c = rings[round(u * (len(rings) - 1))]
        return (x + 0.133 * r * cos(a), y + 0.136 * r * sin(a), z + depth), shade(c, 0.935 + 0.068 * cos(a))

    skin.grid(len(rings) - 1, 36, lids)
    glass.ball(
        (x, y, z), (0.133, 0.136, 0.092), lambda x, y, z: blend((233, 217, 191), cream, 0.74 + 0.21 * y), 32, 18
    )
    eye_x = x - s * 0.031
    iris = [
        (0, (10, 12, 20)),
        (0.48, (11, 15, 20)),
        (0.62, (6, 12, 22)),
        (0.65, (18, 53, 57)),
        (0.78, (46, 129, 119)),
        (0.93, (28, 85, 79)),
        (1, (18, 28, 34)),
    ]

    def pupil(u, v):
        a = 2 * pi * v
        r, c = iris[round(u * (len(iris) - 1))]
        px = eye_x + 0.067 * r * cos(a)
        py = y - 0.029 + 0.071 * r * sin(a)
        pz = (
            z
            + 0.092 * sqrt(max(0, 1 - ((px - x) / 0.133) ** 2 - ((py - y) / 0.136) ** 2))
            + 0.004
            + 0.005 * (1 - r * r)
        )
        return (px, py, pz), shade(c, 1.0 - 0.24 * sin(a))

    glass.grid(len(iris) - 1, 28, pupil)
    glass.ball((eye_x + 0.016, y - 0.007, z + 0.099), (0.013, 0.013, 0.009), (255, 255, 255), 10, 6)
    brow = [
        (0.04, 2.151, 0.489, 0, 0),
        (0.068, 2.174, 0.491, 0.045, 0.041),
        (0.144, 2.204, 0.478, 0.049, 0.045),
        (0.222, 2.234, 0.426, 0.041, 0.037),
        (0.302, 2.247, 0.368, 0.035, 0.031),
        (0.361, 2.207, 0.292, 0.023, 0.021),
        (0.383, 2.175, 0.257, 0, 0),
    ]
    hair.sweep(
        [(s * px, py + 0.012 * s, pz, r, q) for px, py, pz, r, q in brow],
        lambda a, v: shade(coffee, 1 + 0.18 * cos(a * 4 + v)),
        13,
        20,
    )

# Large handlebar moustache with jaunty curled tips.
for s in [-1, 1]:
    whiskers = [
        (0.004, 1.93, 0.495, 0.036, 0.042),
        (0.073, 1.89, 0.51, 0.078, 0.079),
        (0.157, 1.851, 0.484, 0.077, 0.068),
        (0.236, 1.832, 0.447, 0.062, 0.058),
        (0.317, 1.832, 0.427, 0.05, 0.047),
        (0.39, 1.87, 0.404, 0.036, 0.034),
        (0.422, 1.93, 0.384, 0.021, 0.023),
        (0.409, 1.984, 0.37, 0.011, 0.012),
        (0.381, 1.994, 0.372, 0, 0),
    ]
    hair.sweep(
        [(s * x, y, z, r, q) for x, y, z, r, q in whiskers],
        lambda a, v: shade(
            blend((34, 18, 22), (83, 39, 23), 0.45 * v + 0.21 * cos(a)), 1 + 0.18 * sin(7 * a + 3 * v)
        ),
        18,
        26,
    )
skin.ball((0, 2.051, 0.469), (0.072, 0.14, 0.076), peach, 17, 10)
for s in [-1, 1]:
    skin.ball(
        (s * 0.104, 1.966, 0.535),
        (0.069, 0.054, 0.064),
        lambda x, y, z: blend(rose, peach, 0.4 + 0.17 * y),
        15,
        8,
    )
skin.ball(
    (0, 1.986, 0.56),
    (0.151, 0.117, 0.141),
    lambda x, y, z: blend(peach, (246, 105, 75), 0.31 + 0.53 * z - 0.12 * y),
    28,
    16,
)

# Fluted toque. Alternating folds catch key light along the undulating crown.
band = [
    (2.275, 0.374, 0.318, 0.027, 0),
    (2.28, 0.419, 0.368, 0.027, 0),
    (2.301, 0.428, 0.372, 0.027, 0),
    (2.316, 0.425, 0.371, 0.027, -0.001),
    (2.42, 0.435, 0.373, 0.022, -0.012),
    (2.44, 0.456, 0.398, 0.021, -0.014),
    (2.466, 0.458, 0.398, 0.021, -0.014),
    (2.48, 0.434, 0.386, 0.021, -0.014),
]


def tilt(a, v, p):
    return p[0], p[1] + 0.047 * p[0], p[2]


def band_color(a, v):
    d = 0.9 - 0.34 * exp(-(((v - 0.4) / 0.079) ** 2)) - 0.51 * exp(-(((v - 0.709) / 0.061) ** 2))
    return blend((151, 156, 174), porcelain, d)


cloth.lathe(band, band_color, 44, 21, tilt)
hat = [
    (2.394, 0.344, 0.302, 0.018, -0.014),
    (2.466, 0.455, 0.396, 0.014, -0.019),
    (2.515, 0.548, 0.45, 0.0, -0.036),
    (2.615, 0.603, 0.488, -0.013, -0.045),
    (2.748, 0.581, 0.472, -0.021, -0.058),
    (2.869, 0.515, 0.42, -0.025, -0.066),
    (2.938, 0.391, 0.318, -0.026, -0.086),
    (2.983, 0.208, 0.168, -0.025, -0.092),
    (2.991, 0.0, 0.0, -0.021, -0.089),
]


def folds(a, v):
    return (0.5 + 0.5 * cos(10 * a + 1.16 * v + 0.39 * sin(a * 3))) ** 0.47


def puff(a, v, p):
    x, y, z = p
    f = folds(a, v) - 0.6
    offset = 0.139 * (sin(pi * v) ** 0.8) * f
    return x + sin(a) * offset, y + 0.047 * x + v * 0.076 * f * sin(pi * v), z + cos(a) * offset


def canvas(a, v):
    return blend((151, 157, 178), (255, 254, 248), 0.44 + 0.51 * folds(a, v) + 0.06 * v)


cloth.lathe(hat, canvas, 96, 22, puff)
# Fin & Son medallion. This echoes the lantern crest in the restaurant.
teal = (16, 49, 59)


def crest(u, v):
    a = 2 * pi * v
    rings = [
        (0, 0.426, teal),
        (0.87, 0.424, teal),
        (0.89, 0.424, gold),
        (0.97, 0.423, gold),
        (1, 0.419, teal),
        (0.99, 0.395, teal),
    ]
    r, z, c = rings[round(u * (len(rings) - 1))]
    return (r * 0.089 * cos(a), 2.371 + r * 0.089 * sin(a), z), c


cloth.grid(5, 40, crest)
brass.ball((-0.011, 2.371, 0.426), (0.049, 0.032, 0.006), gold, 20, 10)


def badge_tail(u, v):
    return (0.022 + 0.038 * u, 2.371 + 0.025 * (2 * v - 1) * u, 0.427), gold


brass.grid(2, 2, badge_tail)
cloth.ball((-0.039, 2.377, 0.431), (0.0055, 0.0055, 0.003), teal, 9, 5)
gill = []
for j in range(7):
    a = -0.9 + 1.8 * j / 6
    gill.append((-0.043 + 0.027 * cos(a), 2.372 + 0.027 * sin(a), 0.432, 0.0024, 0.0018))
cloth.sweep(gill, teal, 6, 6)
for b in [skin, cloth, hair, glass, brass]:
    b.commit()
out = ROOT / 'public/models/chef.glb'
bpy.ops.export_scene.gltf(
    filepath=str(out),
    export_format='GLB',
    export_animations=False,
    export_vertex_color='MATERIAL',
    export_yup=True,
)
print('Wrote', out, out.stat().st_size, 'bytes')

# Artist's preview lighting for the editable .blend file.
world = bpy.data.worlds.new('Studio')
if not world.use_nodes:
    world.use_nodes = True
world.node_tree.nodes.get('Background').inputs['Color'].default_value = (0.12, 0.22, 0.31, 1.0)
world.node_tree.nodes.get('Background').inputs['Strength'].default_value = 0.6
scene.world = world


def aim(obj):
    obj.rotation_euler = (Vector((0, 0, 1.52)) - obj.location).to_track_quat('-Z', 'Y').to_euler()


def area(name, p, power, col):
    bpy.ops.object.light_add(type='AREA', location=p)
    l = bpy.context.object
    l.name = name
    l.data.energy = power
    l.data.shape = 'DISK'
    l.data.size = 4
    l.data.color = col
    aim(l)


area('Daylight', (3, -4, 6), 470, (1, 0.82, 0.64))
area('Bounce', (-4, -3, 3), 210, (0.6, 0.82, 1.0))
area('Rim', (-1, 3, 5), 390, (1, 0.92, 0.7))
bpy.ops.object.camera_add(location=(1.2, -4.5, 2.1))
cam = scene.camera = bpy.context.object
cam.data.type = 'ORTHO'
cam.data.ortho_scale = 3.35
aim(cam)
scene.render.engine = 'CYCLES'
scene.cycles.samples = 9
scene.cycles.use_denoising = True
scene.render.resolution_percentage = 100
scene.render.resolution_x = 760
scene.render.resolution_y = 860
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
save_project(ROOT / 'art/chef.blend')
if 'studio' in sys.argv:
    scene.render.filepath = str(TMP / 'front.png')
    bpy.ops.render.render(write_still=True)
