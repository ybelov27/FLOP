"""Build the chef's garnishes in Blender 5.x.

  python3 art/props_textures.py
  python3 art/props_garnish_maps.py
  blender -b --factory-startup -P art/props_garnish.py [-- /tmp/garnish.png]

The runtime GLB contains reusable mesh parts and UVs. The matching WebP maps
are shared by Blender and Three instead of embedding another copy in the GLB.
"""
from pathlib import Path
from math import pi, sin, cos, sqrt, exp
import random
import sys
import bpy
import bmesh
from mathutils import Vector

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / 'art'))
from portable_blend import save_project

assets = root / 'public' / 'models' / 'props'
rng = random.Random(22411)
tau = pi * 2
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
atlas = bpy.data.materials.new('Garnish')
atlas.use_nodes = True


def coord(p):
    return (p[0], -p[2], p[1])


def uv(tile, u, v):
    return (.5 * ((tile % 2) + .005 + .99 * u),
            1 - .5 * ((tile // 2) + .005 + .99 * v))


class Model:
    def __init__(self, name):
        self.name = name
        self.xyz = []
        self.faces = []
        self.uv = []

    def grid(self, cols, rows, fn, reverse=False):
        for i in range(rows + 1):
            for j in range(cols + 1):
                p, st = fn(j / cols, i / rows)
                k = len(self.xyz)
                self.xyz.append(coord(p))
                self.uv.append(st)
                if i and j:
                    f = (k - cols - 2, k - cols - 1, k, k - 1)
                    self.faces.append(f[::-1] if reverse else f)

    def finish(self):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.xyz, [], self.faces)
        low = min(v.co[2] for v in mesh.vertices)
        for v in mesh.vertices:
            v.co[2] -= low
        mesh.materials.append(atlas)
        tex = mesh.uv_layers.new(name='Atlas')
        for loop in mesh.loops:
            tex.data[loop.index].uv = self.uv[loop.vertex_index]
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=.000001)
        bm.to_mesh(mesh)
        bm.free()
        mesh.update()
        for p in mesh.polygons:
            p.use_smooth = True
        obj = bpy.data.objects.new(self.name, mesh)
        scene.collection.objects.link(obj)
        return obj


def lemon(name, angle, cut):
    model = Model(name)

    def lean(x, y, z):
        return x, y * cos(angle) - z * sin(angle), y * sin(angle) + z * cos(angle)

    def shape(a):
        return 1 + .012 * sin(a * 3) + .009 * sin(a * 5 + 4) + .004 * sin(a * 17 - .5)

    def body(u, v):
        a = u * tau
        if cut:
            rad = .49 + .009 * sin(v * .6 * pi)
            y = .11 * (v - 1)
            r = rad + .001 * sin(3 * pi * v + 17 * a)
        else:
            t = v * pi / 2
            r = .5 * sin(t) ** .82
            y = -.57 * cos(t) - .072 * exp(-86 * t * t)
            r *= 1 + .04 * cos(3 * t) + .012 * sin(a * 9 - 3 * t) * cos(t)
        r *= shape(a)
        y += .005 * sin(4 * a) * v
        return lean(r * cos(a), y, r * sin(a)), uv(1, u, v if not cut else .71 + v * .22)

    model.grid(56, 5 if cut else 14, body, True)

    def flesh(u, v):
        a = tau * u
        edge = .499 if cut else .5
        r = v * edge * shape(a)
        y = (.0035 * sin(a * 10 + .9 * v) + .0015 * sin(28 * a + v * 7)) * sin(v * pi)
        y += .005 * sin(4 * a) * v
        y += .002 * exp(-((v - .92) * 25) ** 2)
        return lean(r * cos(a), y, r * sin(a)), uv(0, .5 + .499 * v * cos(a), .5 + .499 * v * sin(a))

    model.grid(56, 9, flesh)
    if cut:
        def bottom(u, v):
            a = tau * u
            r = .49 * v * shape(a)
            return lean(r * cos(a), -.11, r * sin(a)), uv(0, .5 + .499 * v * cos(a), .5 + .499 * v * sin(a))
        model.grid(56, 1, bottom, True)
    # Two seeds pressed into the fruit instead of painted white dots.
    for a, off in [(.765, .139), (4.166, .114)]:
        def seed(u, v):
            t = (v - .5) * pi
            r = .021 * (1 + .21 * sin(t)) * cos(t)
            x, z = .043 * sin(t) + off, r * cos(tau * u)
            p = lean(x * cos(a) - z * sin(a), .003 + .49 * r * sin(tau * u),
                     x * sin(a) + z * cos(a))
            return p, uv(0, .508 + .022 * u, .455 + .039 * v)
        model.grid(8, 6, seed)
    return model.finish()


def stalk(model, path, r0, r1, n):
    def fn(u, v):
        p = Vector(path(v))
        direction = (Vector(path(v + .001)) - Vector(path(v - .001))).normalized()
        a = direction.cross(Vector((0, 1, 0))).normalized()
        b = direction.cross(a)
        d = (a * cos(u * tau) + b * sin(u * tau)) * (r0 + v * (r1 - r0))
        return p + d, uv(2, .461 + u * .078, v)
    model.grid(7, n, fn)


def blade(model, base, yaw, length, width, rise, twist, curl, needle=False):
    seed = rng.uniform(-pi, pi)
    bend = rng.uniform(-.14, .14)

    def leaf(u, v):
        axis = u * 2 - 1
        shape = sin(pi * v ** .86) ** (.48 if needle else .76)
        w = width * .5 * axis * shape
        w *= 1 + .071 * sin(v * tau * 2 + seed + axis)
        w *= 1 + .026 * sin(v * tau * 11 + seed) * abs(axis)
        offset = width * bend * sin(pi * v)
        rib = .11 * abs(axis) - .057 * axis ** 2
        wave = .045 * sin(14 * v + 2 * axis + seed) * abs(axis)
        roll = width * shape * (rib + wave + twist * axis * (v - .26))
        h = rise * v + length * curl * sin(pi * v ** .94) + roll
        x, z = offset + w, -v * length
        p = (base[0] + x * cos(yaw) + z * sin(yaw), base[1] + h,
             base[2] - x * sin(yaw) + z * cos(yaw))
        return p, uv(2, .37 + .26 * u if needle else u, v)

    model.grid(3 if needle else 8, 5 if needle else 20, leaf)


def basil():
    model = Model('Basil')
    def root(t):
        return (.06 * sin(pi * t), .018 + .064 * t ** 1.21 if t >= 0 else .018, -.69 * t)
    stalk(model, root, .016, .007, 11)
    for i, (a, t, length, w, h) in enumerate([
            (1.38, .255, .46, .31, .026), (-1.21, .296, .505, .36, .017),
            (1.08, .633, .52, .287, .054), (-.76, .649, .41, .279, .091),
            (.31, .952, .37, .26, .029), (-.34, .99, .306, .183, .16)]):
        start = root(t)
        def link(s):
            return (start[0] - .07 * sin(a) * s, start[1] + .014 * s,
                    start[2] - .07 * cos(a) * s)
        stalk(model, link, .009, .005, 3)
        blade(model, link(1), a, length, w, h, (-1) ** i * rng.uniform(.2, .56), rng.uniform(.08, .19))
    return model.finish()


def rosemary():
    model = Model('Rosemary')
    def path(t):
        return (-.028 * sin(tau * t) - .034 * t, .035 + .041 * sin(pi * t), -.893 * t)
    stalk(model, path, .012, .005, 14)
    for j in range(34):
        t = .122 + .87 * j / 34
        yaw = (-1) ** j * rng.uniform(.21, .82)
        blade(model, path(t), yaw, (.31 - .125 * t) * rng.uniform(.78, 1.12), rng.uniform(.022, .037),
              rng.uniform(-.028, .132), rng.uniform(-.68, .68), rng.uniform(.012, .097), True)
    return model.finish()


def pepper():
    model = Model('Peppercorn')

    def sphere(u, v):
        a, t = tau * u, pi * (v - .5)
        r = 1 + .056 * sin(3 * a + 4 * t) + .036 * cos(5 * a + 3 * t)
        return (r * cos(t) * cos(a), .98 * sin(t), r * cos(t) * sin(a)), uv(3, u, v)

    model.grid(10, 6, sphere, True)
    return model.finish()


half = lemon('CitrusHalf', .68, False)
slice_ = lemon('CitrusSlice', .022, True)
herb = basil()
sprig = rosemary()
corn = pepper()

target = assets / 'garnish.glb'
bpy.ops.export_scene.gltf(filepath=str(target), export_format='GLB', export_yup=True,
                          export_animations=False, export_texcoords=True, export_tangents=False)
print('Wrote', target, target.stat().st_size)


def maps(mat, basename):
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    links = mat.node_tree.links
    for i, (suffix, slot) in enumerate([('', 'Base Color'), ('-r', 'Roughness'), ('-n', 'Normal')]):
        path = assets / (basename + suffix + '.webp')
        img = bpy.data.images.load(str(path))
        if suffix:
            img.colorspace_settings.name = 'Non-Color'
        node = mat.node_tree.nodes.new('ShaderNodeTexImage')
        node.image = img
        node.location = (-815, 520 - i * 346)
        source = node.outputs['Color']
        if suffix == '-n':
            normal = mat.node_tree.nodes.new('ShaderNodeNormalMap')
            normal.location = (-416, -312)
            links.new(source, normal.inputs['Color'])
            source = normal.outputs['Normal']
        links.new(source, bsdf.inputs[slot])


maps(atlas, 'garnish')
board = bpy.data.materials.new('Oiled walnut')
maps(board, 'butcher')
bpy.ops.mesh.primitive_plane_add(size=4.4, location=(0, 0, -.002))
bpy.context.object.data.materials.append(board)
half.location = (-.46, .28, 0)
half.rotation_euler[2] = .34
slice_.location = (.14, -.37, 0)
slice_.rotation_euler[2] = -.62
herb.location = (.64, .076, 0)
herb.rotation_euler[2] = -.2
sprig.location = (-.77, -.68, 0)
sprig.rotation_euler[2] = -.7
corn.location = (-.31, -.81, 0)
corn.scale = (.046,) * 3
world = scene.world = bpy.data.worlds.new('Window daylight')
world.use_nodes = True
world.node_tree.nodes.get('Background').inputs[0].default_value = (.135, .168, .2, 1)


def aim(obj):
    obj.rotation_euler = (Vector((0, 0, .216)) - obj.location).to_track_quat('-Z', 'Y').to_euler()


for pos, power, rgb in [((-1.42, 1.85, 3.08), 152, (1, .87, .72)), ((3, .15, 1.4), 38, (.68, .87, 1))]:
    bpy.ops.object.light_add(type='AREA', location=pos)
    area = bpy.context.object
    area.data.shape = 'DISK'
    area.data.energy = power
    area.data.color = rgb
    area.data.size = 2.08
    aim(area)
bpy.ops.object.camera_add(location=(.89, -3.37, 2.17))
cam = scene.camera = bpy.context.object
aim(cam)
scene.render.engine = 'CYCLES'
scene.cycles.samples = 12
scene.cycles.use_denoising = True
scene.render.resolution_percentage = 100
scene.render.resolution_x, scene.render.resolution_y = 1120, 760
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
save_project(root / 'art' / 'props_garnish.blend')
if '--' in sys.argv:
    scene.render.filepath = sys.argv[sys.argv.index('--') + 1]
    bpy.ops.render.render(write_still=True)
