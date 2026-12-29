"""Create the reusable coastal meshes in Blender 5.

  python3 art/props_coast_maps.py
  blender -b --factory-startup -P art/props_coast.py [-- /tmp/coast.png]

The timber, basalt, fruit skin and shell maps stay external to the GLB so they
can be shared between the game, the Blender source and the surrounding scenery.
"""
from pathlib import Path
from math import pi, cos, sin, sqrt, exp, atan2, acos
import sys
import random
import bpy
import bmesh
from mathutils import Vector, noise

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / 'art'))
from portable_blend import save_project

assets = root / 'public' / 'models' / 'props'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
tau = 2 * pi
rng = random.Random(7319)
noise.seed_set(728)


def material(name):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    return mat


fruit = material('Citrus')
plant = material('Leaves')
shell = material('Shell')
rock = material('Granite')
wood = material('Wood')


class Model:
    def __init__(self, name, mat):
        self.name = name
        self.mat = mat
        self.p, self.f, self.uv = [], [], []

    def grid(self, n, m, fn, flip=False):
        for i in range(m + 1):
            for j in range(n + 1):
                (x, y, z), st = fn(j / n, i / m)
                k = len(self.p)
                self.p.append((x, -z, y))
                self.uv.append(st)
                if i and j:
                    f = (k - n - 2, k - n - 1, k, k - 1)
                    self.f.append(f[::-1] if flip else f)

    def finish(self, grounded=False):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.p, [], self.f)
        if grounded:
            low = min(v.co[2] for v in mesh.vertices)
            for vertex in mesh.vertices:
                vertex.co[2] -= low
        mesh.materials.append(self.mat)
        tex = mesh.uv_layers.new(name='Atlas')
        for loop in mesh.loops:
            tex.data[loop.index].uv = self.uv[loop.vertex_index]
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=.000001)
        bm.to_mesh(mesh)
        bm.free()
        for face in mesh.polygons:
            face.use_smooth = True
        mesh.update()
        obj = bpy.data.objects.new(self.name, mesh)
        scene.collection.objects.link(obj)
        return obj


def orange():
    # Flatter stem and blossom ends with radial dimples.
    m = Model('Clementine', fruit)
    def sphere(u, v):
        a = u * tau
        t = (v - .5) * pi
        r = cos(t) ** .91 * (1 + .006 * sin(7 * a) + .01 * cos(5 * a))
        h = .91 * sin(t) * (1 - .069 * exp(-38 * r * r))
        h += .009 * (cos(14 * a) + .57 * sin(a * 6)) * exp(-8 * (r - .22) ** 2)
        return (r * cos(a), h, r * sin(a)), (.504 + .491 * u, .507 + .487 * v)
    m.grid(20, 12, sphere, True)
    return m.finish()


def crown():
    m = Model('CitrusCrown', plant)
    def stem(u, v):
        a = tau * u
        r = .035 + .077 * (1 - v) ** 3
        return (.053 * v + r * cos(a), .85 + .194 * v, r * sin(a)), (.094 + u * .02, .135 + .31 * v)
    m.grid(8, 3, stem, True)
    for i in range(5):
        a = i * tau / 5
        def sepals(u, v):
            w = (u - .5) * .131 * (1 - v)
            r = v * .24
            return (r * cos(a) - w * sin(a), .924 + .014 * sin(v * pi), r * sin(a) + w * cos(a)), (.43 * u, .46 * v)
        m.grid(2, 3, sepals)
    for a, length, tilt in [(.62, 1.27, .17), (3.63, .78, .43)]:
        def leaf(u, v):
            x = (u - .5) * .44 * length * sin(v * pi) ** .83
            r = v * length
            y = (.947 + tilt * r + .134 * sin(v * pi) + .25 * abs(x)
                 + .46 * x * sin(v * pi * 1.32) - .21 * v ** 2)
            return (r * cos(a) - x * sin(a), y, r * sin(a) + x * cos(a)), (.005 + .49 * u, .497 - .49 * v)
        m.grid(4, 8, leaf)
    return m.finish()


def scallop():
    m = Model('Cockle', shell)
    def fan(u, v):
        a = (u - .5) * 2.03
        ridges = (.5 + .5 * cos(14 * tau * u)) ** 1.53
        radius = (.12 + .826 * v) * (1 + ridges * .044)
        radius *= 1 - .18 * abs(2 * u - 1) ** 2
        x = radius * sin(a)
        z = radius * cos(a) - .5
        h = .26 * sin(pi * v ** .72) * cos(a) ** 1.7
        h += .034 * ridges * (1 - abs(2 * u - 1) ** 5)
        return (x, h, z), (u, v)
    m.grid(42, 7, fan, True)
    return m.finish(True)


def whelk():
    m = Model('Whelk', shell)
    def snail(u, v):
        a = tau * 3.62 * (1 - v)
        turn = u * tau
        r = exp(3.2 * (v - 1))
        size = .437 * r * (1 + .068 * cos(a * 12 + cos(turn) * .8))
        radius = r * .395 + size * cos(turn)
        return (radius * cos(a), radius * sin(a), 1.147 * (v - .5) + size * .82 * sin(turn)), (u, v * 4)
    m.grid(10, 48, snail)
    return m.finish(True)


def boulder(name, detail, index):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=detail, radius=1)
    offset = Vector((index * 5 + 3, -index * 2 + 1, index * .22 - 3))
    planes = []
    for i in range(12):
        a, t = rng.uniform(0, tau), rng.uniform(-1.42, 1.42)
        n = Vector((cos(a) * cos(t), sin(a) * cos(t), sin(t))).normalized()
        planes.append((n, rng.uniform(.62, .928)))
    for vert in bm.verts:
        v = vert.co.copy()
        # Start with a broken ellipsoid and cleave away planes. The residual
        # fractures remain sharp enough to catch the low evening sunlight.
        p = v * (1 + .23 * noise.fractal(v * 1.43 + offset, .89, 2.15, 4))
        p += noise.noise_vector(v * 2.23 + offset, noise_basis='PERLIN_NEW') * .089
        for n, cut in planes:
            p -= n * max(0, p.dot(n) - cut)
        v = p + noise.noise_vector(p * 3.26 + offset, noise_basis='PERLIN_NEW') * .044
        vert.co = v
    bm.normal_update()
    tex = bm.loops.layers.uv.new('Rock')
    for f in bm.faces:
        f.smooth = f.normal.z > .51 or index == 2
        axis = max(range(3), key=lambda i: abs(f.normal[i]))
        for loop in f.loops:
            p = loop.vert.co
            loop[tex].uv = (.5 + p[(axis + 1) % 3] * .61, .5 + p[(axis + 2) % 3] * .61)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(rock)
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    return obj


orange_body = orange()
leaves = crown()
clam = scallop()
snail = whelk()
stone_a = boulder('Granite', 3, 0)
stone_b = boulder('Shale', 3, 1)
stone_c = boulder('Pebble', 2, 2)
target = assets / 'coast.glb'
bpy.ops.export_scene.gltf(filepath=str(target), export_format='GLB', export_yup=True,
                          export_animations=False, export_texcoords=True, export_tangents=False)
print('Wrote', target, target.stat().st_size)


def apply_maps(mat, basename, tint=None):
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    links = mat.node_tree.links
    for i, (suffix, slot) in enumerate([('', 'Base Color'), ('-r', 'Roughness'), ('-n', 'Normal')]):
        path = assets / (basename + suffix + '.webp')
        img = bpy.data.images.load(str(path), check_existing=True)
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
        if not suffix and tint:
            mix = mat.node_tree.nodes.new('ShaderNodeMixRGB')
            mix.location = (-420, 460)
            mix.blend_type = 'MULTIPLY'
            mix.inputs[0].default_value = 1
            mix.inputs[2].default_value = (*tint, 1)
            links.new(source, mix.inputs[1])
            source = mix.outputs[0]
        links.new(source, bsdf.inputs[slot])


apply_maps(fruit, 'garnish', (1, .34, .38))
apply_maps(plant, 'garnish')
apply_maps(rock, '../world/basalt')
apply_maps(shell, 'shell')
apply_maps(wood, 'timber')
for obj in [orange_body, leaves]:
    obj.location = (-.63, .19, .456)
    obj.scale = (.51,) * 3
    obj.rotation_euler[1] = .14
clam.location = (.127, -.44, 0)
clam.scale = (.52,) * 3
snail.location = (-.56, -.618, 0)
snail.scale = (.36,) * 3
stone_a.location = (.86, .72, .126)
stone_a.scale = (.94, .71, .72)
stone_b.location = (.825, -.135, .046)
stone_b.scale = (.53, .39, .39)
stone_c.location = (.681, -.523, .016)
stone_c.scale = (.235, .18, .146)
bpy.ops.mesh.primitive_plane_add(size=5, location=(0, 0, -.002))
bpy.context.object.data.materials.append(wood)
world = scene.world = bpy.data.worlds.new('Sky')
world.use_nodes = True
world.node_tree.nodes.get('Background').inputs[0].default_value = (.144, .19, .244, 1)


def aim(obj):
    obj.rotation_euler = (Vector((0, 0, .296)) - obj.location).to_track_quat('-Z', 'Y').to_euler()


for pos, power, rgb in [((-1.42, 1.85, 3.08), 169, (1, .81, .59)), ((3, .15, 1.4), 38, (.68, .87, 1))]:
    bpy.ops.object.light_add(type='AREA', location=pos)
    area = bpy.context.object
    area.data.shape = 'DISK'
    area.data.energy = power
    area.data.color = rgb
    area.data.size = 2.08
    aim(area)
bpy.ops.object.camera_add(location=(1.16, -3.67, 2.53))
cam = scene.camera = bpy.context.object
aim(cam)
scene.render.engine = 'CYCLES'
scene.cycles.samples = 8
scene.cycles.use_denoising = True
scene.render.resolution_percentage = 100
scene.render.resolution_x, scene.render.resolution_y = 1080, 740
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
save_project(root / 'art' / 'props_coast.blend')
if '--' in sys.argv:
    scene.render.filepath = sys.argv[sys.argv.index('--') + 1]
    bpy.ops.render.render(write_still=True)
