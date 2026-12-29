"""FLOP! | First light at Fin & Son. Original Cycles title artwork.

Recommended Blender 5.3. Run from the project root
  blender -b --factory-startup -P art/cover.py -- draft
  blender -b --factory-startup -P art/cover.py -- final
  blender -b --factory-startup -P art/cover.py -- final phone
Append gordon or sumi to pose another fish. This preserves the Finn project.

Wet chopping block uses Rob Tuytel's CC0 Fine Grained Wood, Poly Haven
https://polyhaven.com/a/fine_grained_wood
The colour, normal and roughness textures are packed in cover.blend.
No external plugins or network requests are used.
"""

import random
import sys
import tempfile
from math import cos, exp, pi, radians, sin
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'art'))
from portable_blend import save_project

TMP = Path(tempfile.gettempdir()) / 'cover3d'
TMP.mkdir(exist_ok=True)
args = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
FINAL = 'final' in args
PROOF = 'proof' in args
PHONE = 'phone' in args
GORDON = 'gordon' in args
SUMI = 'sumi' in args
CAST = 'Gordon' if GORDON else 'Sumi' if SUMI else 'Finn'
SAVE = CAST == 'Finn' and ((FINAL and not PHONE) or 'save' in args)
rng = random.Random(7212)
random01 = rng.random
rand = rng.uniform
V = Vector
TAU = pi * 2
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
s = bpy.context.scene
s.name = 'First light • Fin & Son'
s.render.engine = 'CYCLES'
s.cycles.samples = 96 if FINAL else 20 if PROOF else 6
if FINAL and PHONE and CAST != 'Finn':
    s.cycles.samples = 64
s.cycles.use_denoising = True
s.cycles.use_adaptive_sampling = True
s.cycles.adaptive_threshold = 0.009 if FINAL else 0.03
s.cycles.max_bounces = 9
s.cycles.transmission_bounces = 7
s.cycles.diffuse_bounces = 3
s.cycles.glossy_bounces = 4
s.cycles.transparent_max_bounces = 7
s.cycles.sample_clamp_indirect = 4.0
s.cycles.caustics_reflective = False
s.cycles.caustics_refractive = False
s.render.resolution_x = 3840 if FINAL else 1920 if PROOF else 1152
s.render.resolution_y = s.render.resolution_x * 9 // 16
if PHONE:
    s.render.resolution_x = 1440 if FINAL else 864 if PROOF else 540
    s.render.resolution_y = s.render.resolution_x * 13 // 6
s.render.resolution_percentage = 100
s.render.image_settings.file_format = 'WEBP' if FINAL else 'PNG'
s.render.image_settings.quality = 93
s.render.image_settings.color_mode = 'RGB'
label = ('' if CAST == 'Finn' else '-' + CAST.lower()) + ('-phone' if PHONE else '')
s.render.filepath = str(
    ROOT / ('public' if CAST == 'Finn' else 'src/ui') / f'cover{label}.webp'
    if FINAL else TMP / (('proof' if PROOF else 'draft') + label + '.png')
)
s.view_settings.view_transform = 'AgX'
s.view_settings.look = 'AgX - High Contrast'
s.view_settings.exposure = -0.34
if 'cpu' not in args:
    p = bpy.context.preferences.addons['cycles'].preferences
    for device in ('METAL', 'OPTIX', 'HIP', 'CUDA'):
        try:
            p.compute_device_type = device
            p.refresh_devices()
            if not any(d.type == device for d in p.devices):
                continue
            for d in p.devices:
                d.use = d.type == device
            s.cycles.device = 'GPU'
            break
        except (TypeError, ValueError):
            continue


def col(x):
    if not isinstance(x, str):
        return tuple(x) + (1.0,) * (4 - len(x))

    def c(segment):
        n = int(segment, 16) / 255.0
        return n / 12.92 if n <= 0.04045 else ((n + 0.055) / 1.055) ** 2.4

    return c(x[0:2]), c(x[2:4]), c(x[4:6]), 1.0


def setv(node, key, val):
    if hasattr(val, 'is_output'):
        node.id_data.links.new(val, node.inputs[key])
    else:
        node.inputs[key].default_value = val


def shader(m):
    return m.node_tree.nodes.get('Principled BSDF')


def new(m, kind, **inputs):
    nt = m.node_tree
    n = nt.nodes.new('ShaderNode' + kind)
    n.location = (-420 - 230 * ((len(nt.nodes) - 2) % 4), 280 - 290 * ((len(nt.nodes) - 2) // 4))
    for k, v in inputs.items():
        setv(n, k.replace('_', ' '), v)
    return n


def pbr(name, color, rough=0.43, metal=0, **params):
    m = bpy.data.materials.new(name)
    if not m.use_nodes:
        m.use_nodes = True
    bs = shader(m)
    for k, v in {'Base Color': col(color), 'Roughness': rough, 'Metallic': metal, **params}.items():
        setv(bs, k.replace('_', ' '), v)
    return m


def ramp(m, f, stops):
    n = new(m, 'ValToRGB', Fac=f)
    r = n.color_ramp
    r.elements.remove(r.elements[1])
    for i, (t, v) in enumerate(stops):
        e = r.elements[0] if not i else r.elements.new(t)
        e.position = t
        e.color = col(v)
    return n.outputs['Color']


def noise(m, scale, detail=3, rough=0.55, dist=0, uv=None):
    n = new(m, 'TexNoise', Scale=scale, Detail=detail, Roughness=rough, Distortion=dist)
    if uv is not None:
        setv(n, 'Vector', uv)
    return n.outputs['Fac']


def relief(m, f, strength=0.2, distance=0.01, normal=None):
    n = new(m, 'Bump', Height=f, Strength=strength, Distance=distance)
    if normal is not None:
        setv(n, 'Normal', normal)
    setv(shader(m), 'Normal', n.outputs['Normal'])
    return n.outputs['Normal']


def mul(m, f, k):
    n = new(m, 'Math')
    n.operation = 'MULTIPLY'
    setv(n, 0, f)
    setv(n, 1, k)
    return n.outputs[0]


def mix(m, f, a, b, kind='MIX'):
    n = new(m, 'MixRGB', Fac=f, Color1=a, Color2=b)
    n.blend_type = kind
    return n.outputs[0]


def vec(m, f, k):
    n = new(m, 'VectorMath')
    n.operation = 'MULTIPLY'
    setv(n, 0, f)
    setv(n, 1, k)
    return n.outputs[0]


def emit(name, color, energy):
    return pbr(name, color, 0.5, Emission_Color=col(color), Emission_Strength=energy)


def group(name):
    global folder
    folder = bpy.data.collections.new(name)
    s.collection.children.link(folder)


def obj(name, mesh, mat=None):
    o = bpy.data.objects.new(name, mesh)
    folder.objects.link(o)
    if mat:
        o.data.materials.append(mat)
    return o


def build(name, verts, faces, mat, smooth=False):
    m = bpy.data.meshes.new(name)
    m.from_pydata(verts, [], faces)
    m.update()
    if smooth:
        for p in m.polygons:
            p.use_smooth = True
    return obj(name, m, mat)


def bevel(o, w=0.008, steps=3):
    if not w:
        return o
    b = o.modifiers.new('Softened arris', 'BEVEL')
    b.width = w
    b.segments = steps
    b.harden_normals = True
    n = o.modifiers.new('Face weighted normals', 'WEIGHTED_NORMAL')
    n.keep_sharp = True
    return o


def box(name, at, dims, mat, w=0, angle=0):
    dx, dy, dz = (x * 0.5 for x in dims)
    vertices = [(x, y, z) for z in [-dz, dz] for y in [-dy, dy] for x in [-dx, dx]]
    faces = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (1, 3, 7, 5), (2, 6, 7, 3), (0, 4, 6, 2)]
    o = build(name, vertices, faces, mat)
    o.location = at
    o.rotation_euler[2] = angle
    return bevel(o, w)


def lathe(name, at, profile, mat, steps=36):
    vs = []
    fs = []
    for j, (z, r) in enumerate(profile):
        for i in range(steps):
            a = TAU * i / steps
            vs.append((r * cos(a), r * sin(a), z))
            if j:
                n = j * steps + i
                m = j * steps + (i + 1) % steps
                fs.append((n - steps, m - steps, m, n))
    o = build(name, vs, fs, mat, True)
    o.location = at
    return o


def line(name, points, mat, r=0.002, cyclic=False):
    data = bpy.data.curves.new(name, 'CURVE')
    data.dimensions = '3D'
    data.resolution_u = 3
    data.bevel_depth = r
    data.bevel_resolution = 2
    spline = data.splines.new('POLY')
    spline.points.add(len(points) - 1)
    for point, v in zip(spline.points, points):
        point.co = (*v, 1)
    spline.use_cyclic_u = cyclic
    return obj(name, data, mat)


spheres = {}


def orb(name, at, dims, mat, segments=2, rotation=None):
    key = (mat.name, segments)
    if key not in spheres:
        m = bpy.data.meshes.new(name)
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=segments, radius=1.0)
        bm.to_mesh(m)
        bm.free()
        for p in m.polygons:
            p.use_smooth = True
        m.materials.append(mat)
        spheres[key] = m
    o = obj(name, spheres[key])
    o.location = at
    o.scale = dims if hasattr(dims, '__len__') else (dims,) * 3
    if rotation:
        o.rotation_euler = rotation
    return o


def aim(o, to):
    o.rotation_euler = (V(to) - o.location).to_track_quat('-Z', 'Y').to_euler()


def rect(name, at, target, width, height, power, color, spread=150):
    d = bpy.data.lights.new(name, type='AREA')
    o = obj(name, d)
    d.shape = 'ELLIPSE' if name in ('Bounce card', 'Catchlight') else 'RECTANGLE'
    d.size = width
    d.size_y = height
    d.energy = power
    d.color = col(color)[:3]
    d.spread = radians(spread)
    o.location = at
    aim(o, target)
    return o


def spot(name, at, target, power, color, angle, size=0.11, blend=0.7):
    l = bpy.data.lights.new(name, type='SPOT')
    o = obj(name, l)
    o.location = at
    l.energy = power
    l.color = col(color)[:3]
    l.spot_size = radians(angle)
    l.spot_blend = blend
    l.shadow_soft_size = size
    aim(o, target)
    return o


# The work surface. Use the packed images if this scene has already been built.
group('01   |   The block')
wood = pbr('Oiled hardwood', '5E412B', 0.38, Coat_Weight=0.28, Coat_Roughness=0.21)
files = ['fine_grained_wood_col_4k.jpg', 'fine_grained_wood_nor_gl_2k.jpg', 'fine_grained_wood_rough_2k.jpg']
if not all((TMP / x).exists() for x in files):
    source = ROOT / 'art/cover.blend'
    with bpy.data.libraries.load(str(source), link=False) as (src, dst):
        dst.images = [x for x in src.images if x in files]
    # Imported textures are already local. Release the library handle so a
    # clean checkout can safely regenerate this same cover.blend file.
    for library in list(bpy.data.libraries):
        if Path(library.filepath) == source:
            bpy.data.libraries.remove(library)


def woodmap(i):
    name = files[i]
    image = bpy.data.images.get(name)
    if not image:
        image = bpy.data.images.load(str(TMP / name))
        image.pack()
    if i:
        image.colorspace_settings.name = 'Non-Color'
    image.filepath_raw = '//cover_textures/' + name
    n = new(wood, 'TexImage')
    n.image = image
    return n.outputs['Color']


color, normal, smooth = (woodmap(i) for i in range(3))
setv(shader(wood), 'Base Color', mix(wood, 0.6, color, col((1.04, 0.99, 0.86)), 'MULTIPLY'))
setv(shader(wood), 'Roughness', mul(wood, smooth, 0.74))
wet = noise(wood, 3.9, 4, 0.57, 0.22)
setv(
    shader(wood),
    'Coat Weight',
    ramp(wood, wet, [(0.29, (0.067,) * 3), (0.51, (0.349,) * 3), (0.65, (0.746,) * 3)]),
)
setv(shader(wood), 'Coat Roughness', ramp(wood, wet, [(0.38, (0.43,) * 3), (0.565, (0.074,) * 3)]))
nm = new(wood, 'NormalMap', Color=normal, Strength=0.62)
setv(shader(wood), 'Normal', nm.outputs['Normal'])
wn = new(wood, 'NormalMap', Color=normal, Strength=0.23)
setv(shader(wood), 'Coat Normal', wn.outputs['Normal'])
block = box('Knife-marked board', (0.29, 0, -0.097), (4.45, 2.826, 0.194), wood, 0.043, 0.074)
uv = block.data.uv_layers.new(name='Long grain')
for loop in block.data.loops:
    x, y, z = block.data.vertices[loop.vertex_index].co
    uv.data[loop.index].uv = (0.5 + y / 3.31 + z * 0.14, 0.5 - x / 3.32)
stone = pbr('Slate', '162026', 0.54)
relief(stone, noise(stone, 62), 0.34, 0.0012)
box('Station', (0, 0.4, -0.272), (9, 5, 0.15), stone, 0.019)
water = pbr('Spring water', 'EFFFFF', 0.031, Transmission_Weight=1.0, IOR=1.333)
film = pbr('Brine', 'E8FFFF', 0.087, Transmission_Weight=1.0, IOR=1.333)
fn = relief(film, noise(film, 14, 3), 0.16, 0.00056)


def ripple(x, y, rx, ry, a):
    vs = []
    fs = []
    rings = [(0.0, 0.0026), (0.45, 0.0025), (0.91, 0.0025), (0.98, 0.0021), (1.0, 0.001), (0.999, -0.0008)]
    for j, (scl, h) in enumerate(rings):
        for i in range(140):
            t = TAU * i / 140
            r = scl * (
                1
                + 0.12 * sin(5 * t + x * 21)
                + 0.084 * sin(8 * t - 0.65)
                + 0.056 * cos(17 * t + y * 42)
                + 0.043 * sin(22 * t + x * 5)
            )
            vs.append((cos(t) * rx * r, sin(t) * ry * r, h))
            if j:
                n = j * 140 + i
                m = j * 140 + (i + 1) % 140
                fs.append((n - 140, n, m, m - 140))
    o = build('Pool', vs, fs, film, True)
    o.location = (x, y, 0)
    o.rotation_euler[2] = a
    o.visible_shadow = False


for pool in [
    (0.70, -0.063, 0.968, 0.284, 0.35),
    (0.0, -0.39, 0.265, 0.16, 0.21),
    (0.53, -0.33, 0.266, 0.053, -0.09),
    (0.14, 0.16, 0.24, 0.098, 0.4),
    (1.37, 0.206, 0.37, 0.084, 0.42),
    (0.82, -0.56, 0.21, 0.042, 0.17),
]:
    ripple(*pool)
for i in range(300):
    x, y = rand(-0.37, 1.84), rand(-0.94, 0.79)
    r = 0.002 + 0.026 * random01() ** 4
    o = orb(
        'Bead',
        (x, y, 0.0015),
        (r, r * rand(0.67, 1.0), r * rand(0.17, 0.54)),
        water,
        2 if r < 0.009 else 3,
        (0, 0, rand(0, TAU)),
    )
    o.visible_shadow = False

# Use the actual game fish. Mould its lower flank around the block and give
# the wet skin a physically separate, microscopically rippled clear layer.
group('02   |   ' + CAST)
source = 'fish' if GORDON else 'koi' if SUMI else 'salmon'
with bpy.data.libraries.load(str(ROOT / 'art' / (source + '.blend')), link=False) as (src, dst):
    # The goldfish predates Finn's salmon model and uses the Finn node prefix.
    prefix = 'Sumi |' if SUMI else 'Finn |'
    dst.objects = [n for n in src.objects if n.startswith(prefix) and not n.endswith('catchlights')]
for image in bpy.data.images:
    if image.packed_file:
        image.filepath_raw = '//cover_textures/' + Path(image.filepath).name
fish = dst.objects


def pose(pos):
    x, y, z = pos
    rear = max(0, -y - (0.277 if GORDON else 0.294))
    twist = 0.58 - 0.29 * rear - 0.123 * y
    if GORDON:
        twist = 0.33 - 0.21 * rear - 0.072 * y
    elif SUMI:
        twist = 0.54 - 0.36 * rear - 0.074 * y
    else:
        z *= 1.115
    Y = y
    X = x * cos(twist) + z * sin(twist)
    Z = -x * sin(twist) + z * cos(twist)
    angle = 1.57 + (0.395 if GORDON else 0.442)
    curl = 1.54 if GORDON else 2.06 if SUMI else 2.02
    arc = rear * curl
    Y += rear - sin(arc) / curl + Z * sin(arc) + 0.128 * rear * rear
    Z *= cos(arc)
    if GORDON:
        zbase = 0.073 + 0.251 * exp(-(((y - 0.30) / 0.591) ** 2))
    elif SUMI:
        zbase = 0.069 + 0.120 * exp(-(((y - 0.26) / 0.625) ** 2))
    else:
        zbase = 0.042 + 0.140 * exp(-(((y - 0.2) / 0.637) ** 2))
    zbase += (1 - cos(arc)) / curl
    scale = 0.885 if GORDON else 1.0
    xworld = (0.693 if GORDON else 0.737) + scale * (X * cos(angle) - Y * sin(angle) - 0.102 * rear**2)
    yworld = 0.014 + scale * (Y * cos(angle) + X * sin(angle) - 0.06 * rear * rear + 0.026 * sin(4 * y))
    zworld = scale * (zbase + Z)
    if zworld < 0.012:
        zworld = 0.0008 + 0.0112 * exp((zworld - 0.012) * 89.0)
    return V((xworld, yworld, zworld))


seen_materials = set()
for o in fish:
    folder.objects.link(o)
    uv = {}
    if 'fins' in o.name:
        data = o.data.uv_layers.active.data
        uv = {loop.vertex_index: tuple(data[loop.index].uv) for loop in o.data.loops}
    for v in o.data.vertices:
        x, y, z = v.co
        if CAST == 'Finn' and 'fins' in o.name and 0.231 < y < 0.635 and z < -0.02 and abs(x) > 0.029:
            u, t = uv[v.index]
            a = t * 2.0 - 1.0
            k = -1.0 if x < 0 else 1.0
            y = 0.624 - 0.018 * t - u * (0.29 - 0.079 * a * a - 0.043 * a**8 + 0.016 * a)
            z = (
                -0.077
                + 0.018 * a
                - u * (0.071 - 0.051 * a + 0.021 * (1 - a * a))
                - 0.0027 * sin(32 * pi * t) * u
            )
            x = k * (0.054 + 0.147 * u**0.747 - 0.049 * u * u + 0.0024 * cos(32 * pi * t) * u)
        if SUMI and 'fins' in o.name and 0.12 < y < 0.57 and z < -0.025 and abs(x) > 0.069:
            # Let the two broad pectorals lie against the block.
            u, t = uv[v.index]
            z -= 0.082 * u ** 1.44
            x *= 1 + 0.062 * u
        if GORDON and 'fins' in o.name and y > -0.29:
            u, t = uv[v.index]
            z -= 0.108 * u ** 1.76
        v.co = pose((x, y, z))
    o.data.update()
    mat = o.data.materials[0]
    # The dorsal and paired fins of the goldfish share a material.
    if mat.name in seen_materials:
        continue
    seen_materials.add(mat.name)
    bs = shader(mat)
    if 'scales' in o.name or 'carp' in o.name:
        skin = o
        setv(bs, 'Coat Weight', 0.66)
        setv(bs, 'Coat Roughness', 0.123)
        setv(bs, 'Coat IOR', 1.353)
        bristle = noise(mat, 148, 3, 0.57)
        alt = noise(mat, 43, 3, 0.63, 0.18)
        old = bs.inputs['Base Color'].links[0].from_socket
        mult = ramp(
            mat, alt, [(0.22, (0.51, 0.46, 0.48)), (0.54, (0.87, 0.87, 0.88)), (0.76, (1.35, 1.37, 1.35))]
        )
        fine = noise(mat, 79, 4, 0.53, 0.47)
        grit = noise(mat, 241, 3, 0.64, 0.87)
        tint = ramp(
            mat,
            fine,
            [
                (0.16, (0.21, 0.25, 0.29)),
                (0.39, (0.63, 0.65, 0.71)),
                (0.55, (0.91, 0.88, 0.87)),
                (0.79, (1.27, 1.3, 1.3)),
            ],
        )
        skin_color = mix(mat, 0.785, old, mult, 'MULTIPLY')
        irid = mix(mat, 0.67, skin_color, tint, 'MULTIPLY')
        setv(bs, 'Base Color', mix(mat, 0.26, irid, grit, 'MULTIPLY'))
        oldnm = bs.inputs['Normal'].links[0].from_socket
        micro = relief(mat, bristle, 0.43, 0.00106, oldnm)
        shallow = new(mat, 'Bump', Height=alt, Strength=0.14, Distance=0.0021, Normal=oldnm)
        setv(bs, 'Coat Normal', shallow.outputs['Normal'])
        setv(bs, 'Thin Film Thickness', 207)
        setv(bs, 'Thin Film IOR', 1.369)
        setv(bs, 'Coat Roughness', ramp(mat, bristle, [(0.29, (0.061,) * 3), (0.62, (0.194,) * 3)]))
        ss = o.modifiers.new('Wet skin', 'SUBSURF')
        ss.levels = 1
        ss.render_levels = 1
    elif 'eyes' in o.name:
        eye_color = bs.inputs['Base Color'].links[0].from_socket
        setv(bs, 'Base Color', mix(mat, 0.76, eye_color, col((0.46, 0.436, 0.256)), 'MULTIPLY'))
        setv(bs, 'Roughness', 0.113)
        setv(bs, 'Coat Weight', 1.0)
        setv(bs, 'Coat Roughness', 0.071)
        ss = o.modifiers.new('Lens', 'SUBSURF')
        ss.levels = 1
        ss.render_levels = 2
    elif 'face' in o.name or 'lips' in o.name:
        setv(bs, 'Coat Weight', 0.59)
        setv(bs, 'Coat Roughness', 0.101)
        relief(mat, noise(mat, 99, 3), 0.31, 0.0018)
    else:
        finbase = bs.inputs['Base Color'].links[0].from_socket
        setv(bs, 'Base Color', mix(mat, 0.53, finbase, noise(mat, 89, 3, 0.54), 'MULTIPLY'))
        setv(bs, 'Transmission Weight', 0.295)
        setv(bs, 'Coat Weight', 0.24)
        relief(mat, noise(mat, 124, 3), 0.43, 0.00121)
eye = pose((-0.272, 0.813, 0.098) if GORDON else (-0.125, 0.827, 0.033) if SUMI else (-0.074, 0.89, 0.04))
for i in range(1072):
    p = rng.choice(skin.data.polygons)
    if p.normal.z < -0.12 or (eye - p.center).length < (0.183 if GORDON else 0.046):
        continue
    c = p.center.lerp(rng.choice([skin.data.vertices[n].co for n in p.vertices]), random01())
    r = 0.00205 + 0.012 * random01() ** 4.21
    o = orb(
        'Cold drops',
        c + p.normal * 0.00096,
        (r, r * rand(0.89, 1.0), r * rand(0.45, 0.92)),
        water,
        2 if r < 0.006 else 3,
    )
    o.rotation_euler = p.normal.to_track_quat('Z', 'Y').to_euler()
    o.visible_shadow = False

# Chef's gyuto. A satin ground face, mirror cutting bevel, octagonal wood handle.
group('03   |   The last order')
steel = pbr('Aogami steel', '647078', 0.345, 0.869, Anisotropic=0.47)
abrasion = vec(steel, new(steel, 'TexCoord').outputs['Generated'], (1.1, 83, 1))
marks = noise(steel, 9, 4, 0.54, 0.21, abrasion)
setv(shader(steel), 'Roughness', ramp(steel, marks, [(0.24, (0.35,) * 3), (0.74, (0.484,) * 3)]))
relief(steel, marks, 0.21, 0.00022)
edge = pbr('Honed bevel', 'DBE4E6', 0.11, 0.99)
carbon = pbr('Blackened spine', '313D40', 0.44, 0.78)
pits = new(carbon, 'TexVoronoi', Scale=31)
relief(carbon, pits.outputs['Distance'], 0.23, 0.0019)
irregular = noise(carbon, 21, 6, 0.74)
setv(
    shader(carbon),
    'Base Color',
    ramp(carbon, irregular, [(0.21, '182027'), (0.52, '3E4D53'), (0.74, '566469')]),
)

handle = pbr('Smoked oak', '412420', 0.47)
setv(
    shader(handle),
    'Base Color',
    ramp(handle, noise(handle, 32, 3, 0.55, 0.37), [(0.24, '150E0B'), (0.77, '673B29')]),
)
collar = pbr('Horn', '0E1111', 0.24)
copper = pbr('Copper', 'EC9861', 0.214, 0.94)


def knife(at, angle):
    basis = Matrix.Rotation(angle, 3, 'Z')

    def point(x, y, z):
        return V(at) + basis @ V((x, y, z))

    rows = []
    for i in range(66):
        t = i / 65
        x = t * 1.03
        spine = 0.062 + 0.058 * (1 - (1 - t) ** 2.2)
        cutting = -0.121 + 0.183 * (1 - t) ** 3.6
        z = 0.006 + 0.027 * t
        thickness = 0.0016 + 0.014 * t**0.69
        rows.append(
            [
                point(x, cutting, z - 0.006),
                point(x, cutting + 0.09 * (spine - cutting), z + 0.001),
                point(
                    x,
                    cutting + (0.63 + 0.015 * cos(t * 24) + 0.006 * sin(t * 77)) * (spine - cutting),
                    z + 0.84 * thickness,
                ),
                point(x, spine, z + thickness),
                point(x, spine, z - 0.48 * thickness),
                point(x, cutting + 0.08 * (spine - cutting), z - 0.005 - 0.19 * thickness),
            ]
        )
    vs = [p for row in rows for p in row]
    fs = []
    slots = []
    for j in range(len(rows) - 1):
        for i in range(6):
            a = j * 6 + i
            b = j * 6 + (i + 1) % 6
            fs.append((a, a + 6, b + 6, b))
            slots.append([1, 0, 2, 1, 0, 1][i])
    fs.append(tuple(range(len(vs) - 6, len(vs))))
    slots.append(1)
    o = build('Forged carbon knife', vs, fs, steel)
    o.data.materials.append(edge)
    o.data.materials.append(carbon)
    for i, p in enumerate(o.data.polygons):
        p.material_index = slots[i]
    bevel(o, 0.0012, 2)
    for i, (start, end, r, m) in enumerate(
        [
            (1.0, 1.137, 0.068, collar),
            (1.137, 1.15, 0.069, copper),
            (1.15, 1.83, 0.075, handle),
            (1.83, 1.845, 0.076, copper),
        ]
    ):
        o = lathe(
            'Octagonal grip',
            point(start, 0.037, 0.075),
            [(0, 0), (0, r), (end - start, r), (end - start, 0)],
            m,
            8,
        )
        for p in o.data.polygons:
            p.use_smooth = False
        o.rotation_euler = (0, pi * 0.5, angle)
        bevel(o, 0.0042)
    rng2 = random.Random(58)
    for i in range(64):
        u = rng2.uniform(0.19, 0.941)
        v = rng2.uniform(0.18, 0.87)
        mix = rows[round(u * 65)][0].lerp(rows[round(u * 65)][3], v)
        r = 0.0019 + 0.008 * rng2.random() ** 3
        o = orb('Water bead', mix + V((0, 0, 0.0019)), (r, r * 0.96, r * 0.72), water, 3)
        o.visible_shadow = False


knife((0.196, -0.690, 0.0), -0.268)

# Citrus, herbs, and crystals. The lemon is built around a cut longitudinal face.
group('04   |   Salt, shiso and lemon')
rind = pbr('Citron', 'ECAE09', 0.41, Subsurface_Weight=0.056, Subsurface_Scale=0.003)
setv(
    shader(rind),
    'Base Color',
    ramp(rind, noise(rind, 84, 3), [(0.20, 'B77D03'), (0.51, 'F2B316'), (0.785, 'FFD617')]),
)
pores = new(rind, 'TexVoronoi', Scale=96).outputs['Distance']
relief(rind, pores, 0.37, 0.0028)
pith = pbr('Albedo', 'FFF0BD', 0.55, Subsurface_Weight=0.16, Subsurface_Scale=0.004)
relief(pith, noise(pith, 151), 0.31, 0.002)
pulp = []
for c in ['FCCD38', 'FFD948', 'FFB91C', 'FFE283']:
    m = pbr(
        'Lemon pulp',
        c,
        0.253,
        Transmission_Weight=0.18,
        Subsurface_Weight=0.11,
        Subsurface_Scale=0.005,
        Coat_Weight=0.27,
    )
    relief(m, noise(m, 49), 0.33, 0.001)
    pulp.append(m)


def wedge(at, size, rot):
    R = Euler(rot).to_matrix()

    def pos(x, y, z):
        return V(at) + R @ V((x * size, y * size, z * size))

    vs = []
    fs = []
    for i in range(37):
        a = pi * i / 36
        for j in range(25):
            t = j * pi * 0.48 / 24
            x = 0.263 * cos(a)
            r = 0.171 * sin(a) * (1 + 0.09 * sin(a) ** 2)
            vs.append(pos(x, r * sin(t), -r * cos(t)))
            if i and j:
                k = len(vs) - 1
                fs.append((k - 26, k - 25, k, k - 1))
    build('Lemon peel', vs, fs, rind, True)
    for angle in [0, pi * 0.48]:

        def P(x, r, ofs=0):
            f = 1 if angle else -1
            return pos(x, r * sin(angle) + ofs * f * cos(angle), -r * cos(angle) + ofs * f * sin(angle))

        edge = [P(0.262 * cos(pi * i / 50), 0.184 * sin(pi * i / 50)) for i in range(51)]
        build('Lemon pith', edge, [tuple(range(len(edge)))], pith)
        intervals = [0.01, 0.49, 0.969, 1.51, 2.09, 2.61, 3.137]
        for j, (a, b) in enumerate(zip(intervals, intervals[1:])):
            verts = []
            for i in range(17):
                t = a + 0.016 + (b - a - 0.032) * i / 16
                r = sin(i * pi / 16) ** 0.24
                verts.append(P(0.216 * cos(t), 0.16 * sin(t) * (0.88 + 0.105 * r), 0.003))
            verts.extend([P(0.147 * cos(b), 0.019, 0.003), P(0.147 * cos(a), 0.019, 0.003)])
            build('Citrus segment', verts, [tuple(range(len(verts)))], pulp[j % 3])
            for i in range(108):
                t = rand(a + 0.035, b - 0.035)
                q = rand(0.13, 0.97)
                x = 0.15 * cos(t) + (0.218 - 0.15) * q * cos(t)
                r = 0.019 + q * (0.153 * sin(t) - 0.019)
                if r < 0.023:
                    continue
                ray = (P(0.218 * cos(t), 0.15 * sin(t)) - P(0.146 * cos(t), 0.019)).normalized()
                o = orb('Juice sac', P(x, r, 0.0039), (0.0031, 0.003, rand(0.005, 0.013)), rng.choice(pulp), 1)
                o.rotation_euler = ray.to_track_quat('Z', 'Y').to_euler()


wedge((0.081, 0.376, 0.211), 1.14, (-0.29, 0.034, -0.53))
leaf = pbr('Fresh shiso', '274E1D', 0.462, Subsurface_Weight=0.06, Subsurface_Scale=0.002)
vein = pbr('Leaf rib', '7F9230', 0.45)
leafn = noise(leaf, 61, 4)
setv(shader(leaf), 'Base Color', ramp(leaf, leafn, [(0.28, '18391D'), (0.69, '5A8024')]))
relief(leaf, leafn, 0.27, 0.005)


def shiso(at, length, rot):
    R = Euler(rot).to_matrix()

    def P(u, v):
        t = v * 2 - 1
        scale = 1 - 0.045 * cos(u * 34 * pi)
        w = 0.331 * sin(pi * u**0.80) ** 0.78 * scale
        return V(at) + R @ V(
            (
                length * u,
                w * t * length,
                (0.14 * sin(u * 3.3) + 0.044 * t * t + 0.018 * sin(14 * u + t)) * length,
            )
        )

    vs = []
    fs = []
    for i in range(65):
        for j in range(9):
            vs.append(P(i / 64, j / 8))
            if i and j:
                n = len(vs) - 1
                fs.append((n - 10, n - 1, n, n - 9))
    build('Shiso', vs, fs, leaf, True)
    line('Central rib', [P(i / 32, 0.5) for i in range(33)], vein, 0.0016)
    for k in range(1, 6):
        for q in [-1, 1]:
            line(
                'Vein',
                [P(0.12 * k + 0.20 * (i / 7), 0.5 + 0.392 * q * (i / 7)) for i in range(8)],
                vein,
                0.0007,
            )


for x, y, length, rot in [
    (0.15, 0.305, 0.541, 2.97),
    (0.376, 0.27, 0.44, 0.32),
    (0.35, 0.359, 0.348, 1.32),
    (0.21, 0.368, 0.373, 2.1),
]:
    shiso((x, y, 0.014), length, (0, -0.14, rot))
salt = pbr(
    'Sea salt', 'E6E1D2', 0.246, Transmission_Weight=0.4, Subsurface_Weight=0.04, Subsurface_Scale=0.0004
)
pepper = pbr('Peppercorn', '2E180E', 0.511)
relief(pepper, noise(pepper, 6, 3, 0.6), 0.66, 0.0041)
for i in range(101):
    x = rand(-0.32, 1.39)
    y = rand(-0.65, 0.48)
    r = 0.0016 + 0.008 * random01() ** 1.8
    o = box('Flake', (x, y, r * 0.56), (r * 1.79, r * 1.29, r), salt, 0.12 * r, rand(0, 6))
    o.rotation_euler[0] = rand(-0.38, 0.38)
for i in range(21):
    x = rand(-0.37, 1.9)
    y = rand(-0.580, 0.774)
    r = rand(0.009, 0.016)
    orb('Cracked pepper', (x, y, r), r, pepper, 2)

# Back room, deliberately out of focus.
group('05   |   Fin & Son')
ebony = pbr('Walnut trim', '211611')
enamel = pbr('Tenmoku glaze', '1B393B', 0.16, Coat_Weight=0.35)
porcelain = pbr('White porcelain', 'E0E0CE', 0.225, Coat_Weight=0.47)
indigo = pbr('Indigo', '112D32')
tile = pbr('Jade tile', '245054', 0.24)
soya = pbr('Shoyu', '311510', 0.18, Coat_Weight=0.66)
jade = pbr('Green glass', '103027', 0.19, Coat_Weight=0.65)
shoji = emit('Morning through rice paper', '8DCDDF', 0.63)
setv(
    shader(shoji),
    'Emission Color',
    ramp(shoji, noise(shoji, 2.3, 6, 0.57, 0.4), [(0.19, '143C47'), (0.52, '53838D'), (0.82, 'C8EBEA')]),
)

flame = emit('Warm sake lantern', 'FF8C34', 2.81)
filament = emit('Filament', 'FFB867', 7.28)
box('Kitchen wall', (0, 4, 1), (16, 0.19, 8), indigo)
for i in range(8):
    for j in range(5):
        box('Backsplash', (-2.4 + 0.735 * i, 3.89, 0.03 + 0.368 * j), (0.728, 0.023, 0.361), tile, 0.008)
# Window visible over the right of the board.
box('Window', (2.1, 3.58, 1.221), (2.91, 0.075, 2.8), shoji, 0.01)
for j in range(9):
    box('Shoji stile', (0.696 + 0.38 * j, 3.51, 1.24), (0.028, 0.05, 2.78), ebony, 0.001)
for j in range(6):
    box('Shoji rail', (2.15, 3.5, 0.2 + 0.49 * j), (2.946, 0.075, 0.027), ebony, 0.001)
box('Rear counter', (0, 2.55, -0.116), (10, 1.75, 0.32), ebony, 0.02)
for j in range(3):
    box('Shelf', (-1.0, 3.43, 0.449 + 0.53 * j), (3.29, 0.6, 0.054), handle, 0.009)
for i in range(10):
    x = -1.18 + 0.171 * i
    mat = rng.choice([soya, jade, porcelain, enamel])
    h = rand(0.207, 0.416)
    lathe(
        'Sake',
        (x, 3.31, 0.478),
        [
            (0, 0.051),
            (0.025, 0.078),
            (0.51 * h, 0.073),
            (0.64 * h, 0.059),
            (0.78 * h, 0.025),
            (h, 0.027),
            (h + 0.007, 0.029),
        ],
        mat,
    )
for x, y, z, count in [(-0.42, 2.25, 0.128, 3), (-0.13, 1.913, 0.125, 2), (2.315, 2.71, 0.126, 6)]:
    for i in range(count):
        mat = porcelain if (i + 1) % 3 else enamel
        lathe(
            'Rice bowl',
            (x, y, z + i * 0.047 - 0.078),
            [
                (0, 0),
                (0, 0.077),
                (0.027, 0.081),
                (0.046, 0.124),
                (0.103, 0.18),
                (0.168, 0.205),
                (0.176, 0.205),
                (0.171, 0.197),
                (0.106, 0.17),
                (0.048, 0.10),
                (0.034, 0),
            ],
            mat,
            48,
        )
for x, y, z, r in [(0.225, 2.91, 0.594, 0.116), (-1.2, 3.17, 1.37, 0.224), (2.683, 3.14, 0.601, 0.214)]:
    lathe(
        'Chochin',
        (x, y, z),
        [(r * 1.34 * sin(t), r * cos(t)) for t in [(-pi / 2 + i * pi / 28) for i in range(29)]],
        flame,
        32,
    )
    for i in range(-8, 9):
        t = i * 0.147
        lathe(
            'Bamboo fillet',
            (x, y, z + r * 1.34 * sin(t)),
            [(0, r * cos(t) + 0.001), (0.003, r * cos(t) + 0.001)],
            ebony,
            24,
        )
    line('Cord', [(x, y, z), (x, y, z + 3)], ebony, 0.007)
for i in range(17):
    x = rand(-0.512, 1.87)
    orb('Copper kitchen glow', (x, 3.31, rand(0.303, 0.871)), rand(0.008, 0.021), filament, 2)

# A thin curved sheet breaks away from the tail, collapsing into beads.
group('05b   |   Fresh out of water')
spray = pbr('Flying brine', 'D7F1FF', 0.065, Transmission_Weight=0.966, IOR=1.333, Coat_Weight=0.26)
rim = new(spray, 'LayerWeight', Blend=0.42)
setv(shader(spray), 'Emission Color', col('C3ECFF'))
setv(shader(spray), 'Emission Strength', mul(spray, rim.outputs['Fresnel'], 0.32))


def splash(at, width, height, angle, back):
    basis = Matrix.Rotation(angle, 3, 'Z')

    def point(u, v):
        h = (
            height
            * (0.68 + 0.21 * cos(4 * u + 0.6))
            * (0.24 + 0.13 * cos(6 * u + 0.2) + 0.102 * sin(13 * u) + 0.098 * sin(27 * u - 0.119))
        )
        for t, d in [(0.14, 0.39), (0.45, 0.79), (0.524, 0.52), (0.81, 0.57), (0.961, 0.21)]:
            h += height * d * exp(-(((u - t) / (0.028 + 0.008 * sin(t * 37))) ** 2))
        h *= max(0, sin(pi * u)) ** 0.5
        z = 0.003 + h * (v + 0.03 * sin(21 * v + 27 * u) * v)
        x = width * (u - 0.5) + v * h * 0.438
        y = back * (0.044 * sin(13 * u) + 0.033 * cos(19 * u + 4 * v) + 0.055 * v * v)
        return V(at) + basis @ V((x, y, z))

    vs = []
    fs = []
    N, M = 92, 26
    for i in range(N + 1):
        for j in range(M + 1):
            vs.append(point(i / N, j / M))
            if i and j:
                k = len(vs) - 1
                if ((i / N - 0.5) / 0.027) ** 2 + ((j / M - 0.61) / 0.17) ** 2 > 1:
                    fs.append((k - M - 2, k - 1, k, k - M - 1))
    spl = build('Meniscus', vs, fs, spray, True)
    mod = spl.modifiers.new('Surface tension', 'SOLIDIFY')
    mod.thickness = 0.0057
    mod = spl.modifiers.new('Water film', 'SUBSURF')
    mod.levels = 1
    mod.render_levels = 1
    spl.visible_shadow = False
    line('Ridge', [point(i / N, 1) for i in range(N + 1)], spray, 0.0035)
    for i in range(179):
        u = rand(0, 1)
        p = point(u, 1)
        r = 0.00245 + 0.012 * random01() ** 2.29
        a = rand(0.0, 1.0)
        p += V((rand(-0.15, 0.123) + 0.178 * a, rand(-0.21, 0.158), height * a * rand(0.09, 1.804)))
        o = orb('Free drop', p, (r, r, r * rand(1.0, 1.83)), spray, 3 if r > 0.005 else 2)
        o.rotation_euler = (rand(-0.3, 0.37), rand(-0.45, 1.28), rand(-0.1, 0.52))
        o.visible_shadow = False


splash((1.284, 0.301, 0), 0.437, 0.39, 0.29, 1.0)
splash((1.139, 0.12, 0), 0.334, 0.109, 0.36, -1.0)


# Light sources are arranged to bounce in the cornea and the meniscus.
group('06   |   The morning shift')
world = bpy.data.worlds.new('Before service')
if not world.use_nodes:
    world.use_nodes = True
bg = world.node_tree.nodes.get('Background')
bg.inputs['Color'].default_value = col('5F7982')
bg.inputs['Strength'].default_value = 0.117
s.world = world
rect('Clouds through the shoji', (0.72, 2.146, 1.137), (0.7, -0.11, 0.09), 1.192, 0.422, 25, '80D0FF', 93)
rect('Bounce card', (0.118, -2.1, 1.52), (0.31, 0, 0.14), 1.811, 1.272, 31, 'B9E1FB', 112)
rect('Hot edge', (2.89, 1.16, 0.788), (0.79, 0.13, 0.27), 1.28, 0.115, 44, 'FFAB57', 108)
rect('Catchlight', (-0.647, -0.855, 1.324), (0.041, -0.36, 0.109), 0.145, 0.423, 5 if SUMI else 8, 'DDF3FF', 38)
spot('Break in the cloud', (2.91, 0.83, 2.44), (0.311, -0.106, 0.168), 288 if SUMI else 365, 'FFDAA1', 17, 0.073, 0.81)
rect('Lantern spill', (0.11, 2.35, 1.02), (0.3, 2.6, 0.32), 0.46, 0.29, 9, 'FF9444')
spot('Lemon', (-0.15, 0.6, 1.56), (0.055, 0.358, 0.124), 51, 'FFCD73', 32, 0.068, 0.61)
spot('Spray', (2.25, 0.8, 1.041), (1.29, 0.31, 0.25), 26, 'B2D4EF', 36, 0.042, 0.75)
rect('Kitchen bounce', (1.12, 2.63, 0.775), (0.74, 2.0, 0.22), 0.58, 0.24, 4, '63C0E1', 117)
rect('Sash glint', (1.441, 0.856, 0.948), (1.261, 0.309, 0.418), 0.628, 0.128, 3.2, 'FFC176', 72)
rect('Sliver of light', (2.21, 0.99, 0.665), (1.0, 0.32, 0.14), 0.045, 0.62, 13, 'E9FAFF', 76)
dust = emit('Motes', 'FFCAA3', 2.1)
for i in range(117):
    x = rand(0.102, 2.42)
    y = rand(0.28, 2.87)
    z = rand(0.125, 1.39)
    o = orb('Dust', (x, y, z), rand(0.00093, 0.0032), dust, 1)
    o.visible_shadow = False
atmo = bpy.data.materials.new('Kitchen haze')
if not atmo.use_nodes:
    atmo.use_nodes = True
nt = atmo.node_tree
nt.nodes.remove(shader(atmo))
volume = new(atmo, 'VolumeScatter', Color=col('E3EDFF'), Density=0.016, Anisotropy=0.31)
nt.links.new(volume.outputs[0], nt.nodes.get('Material Output').inputs['Volume'])
box('Backlit haze', (0.63, 1.34, 0.82), (3.884, 2.584, 1.76), atmo)
cam = obj('Title camera', bpy.data.cameras.new('65 mm macro'))
cam.location = (0, -4.92, 1.784)
aim(cam, (0, 0.0, 0.224))
cam.rotation_euler.rotate_axis('Z', -0.053)
cam.data.lens = 56.25
cam.data.dof.use_dof = True
cam.data.dof.aperture_fstop = 0.91 if GORDON else 0.72
cam.data.dof.aperture_blades = 8
cam.data.dof.focus_distance = (cam.location - eye).dot(cam.rotation_euler.to_matrix() @ V((0, 0, 1)))
print('Focus', eye, cam.data.dof.focus_distance)
mobile = obj('Phone camera', bpy.data.cameras.new('Phone portrait'))
# Pull back to keep Gordon's taller crest clear of the portrait title.
phone_x = 0.693 if GORDON else 0.58 if SUMI else 0.458
mobile.location = (phone_x + 0.003, -4.8, 1.821)
aim(mobile, (phone_x, 0, 0.344 if GORDON else 0.184 if SUMI else 0.217))
mobile.rotation_euler.rotate_axis('Z', -0.048)
mobile.data.lens = 35.24 if GORDON else 42.44 if SUMI else 47.32
mobile.data.dof.use_dof = True
mobile.data.dof.aperture_fstop = 0.48 if GORDON else 0.53 if SUMI else 0.63
mobile.data.dof.aperture_blades = 8
mobile.data.dof.focus_distance = (mobile.location - eye).dot(mobile.rotation_euler.to_matrix() @ V((0, 0, 1)))
s.camera = mobile if PHONE else cam
# Soft, thresholded optical bloom.
nt = s.compositing_node_group = bpy.data.node_groups.new('First light', 'CompositorNodeTree')
nt.interface.new_socket(name='Image', in_out='OUTPUT', socket_type='NodeSocketColor')
layers = nt.nodes.new('CompositorNodeRLayers')
glare = nt.nodes.new('CompositorNodeGlare')
glare.location = (300, 0)
glare.inputs['Type'].default_value = 'Fog Glow'
glare.inputs['Threshold'].default_value = 1.67
glare.inputs['Size'].default_value = 0.38
glare.inputs['Strength'].default_value = 0.184
out = nt.nodes.new('NodeGroupOutput')
out.location = (580, 0)
nt.links.new(layers.outputs['Image'], glare.inputs['Image'])
nt.links.new(glare.outputs['Image'], out.inputs['Image'])
if SAVE:
    outfile = s.render.filepath
    s.render.filepath = '//../public/cover.webp'
    save_project(ROOT / 'art/cover.blend')
    s.render.filepath = outfile
if 'setup' not in args:
    bpy.ops.render.render(write_still=True)
    print('Rendered', s.render.filepath)
