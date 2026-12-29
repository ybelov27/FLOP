"""Shared Blender mesh, material and export helpers for both fish."""

import sys
import tempfile
from math import cos, pi, sin
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
# The fish use the same map labels. Do not let parallel exports share scratch files.
_scratch = tempfile.TemporaryDirectory(prefix='flop-materials-')
TMP = Path(_scratch.name)
v3 = Vector


def clamp(x):
    return max(0.0, min(1.0, x))


def srgb(col):
    def channel(s):
        return s / 12.92 if s < 0.04045 else ((s + 0.055) / 1.055) ** 2.4

    return tuple(channel(x / 255.0) for x in col[:3]) + (1 if len(col) == 3 else col[3],)


def smooth(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return np.asarray(a) + (np.asarray(b) - np.asarray(a)) * np.expand_dims(t, -1)


def coords(w, h):
    return np.meshgrid((np.arange(w, dtype=np.float32) + 0.5) / w, (np.arange(h, dtype=np.float32) + 0.5) / h)


def texture(name, rgb, color=True, quality=None):
    """Create a packed 8-bit sRGB or data texture, entirely in Blender."""
    h, w = rgb.shape[:2]
    path = TMP / (name + ('.jpg' if quality else '.png'))
    tmp = bpy.data.images.new(name + ' bake', width=w, height=h, alpha=False, float_buffer=False)
    tmp.colorspace_settings.name = 'Non-Color'
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(rgb / 255.0, 0.0, 1.0)
    tmp.pixels.foreach_set(rgba.ravel())
    tmp.file_format = 'JPEG' if quality else 'PNG'
    tmp.filepath_raw = str(path)
    tmp.save(quality=quality or 0)
    bpy.data.images.remove(tmp)
    img = bpy.data.images.load(str(path), check_existing=False)
    img.name = name
    if not color:
        img.colorspace_settings.name = 'Non-Color'
    img.pack()
    return img


def material(name, roughness, metal=0, tex=None, nmap=None, orm=None, alpha=1.0, emissive=0):
    mat = bpy.data.materials.new(name)
    if not mat.use_nodes:
        mat.use_nodes = True
    nt = mat.node_tree
    b = nt.nodes.get('Principled BSDF')
    b.inputs['Roughness'].default_value = roughness
    b.inputs['Metallic'].default_value = metal
    if tex is not None:
        node = nt.nodes.new('ShaderNodeTexImage')
        node.image = tex
        node.location = (-650, 370)
        nt.links.new(node.outputs['Color'], b.inputs['Base Color'])
    else:
        node = nt.nodes.new('ShaderNodeVertexColor')
        node.layer_name = 'Pigment'
        node.location = (-400, 300)
        nt.links.new(node.outputs['Color'], b.inputs['Base Color'])
    if nmap is not None:
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nm.location = (-330, -160)
        image = nt.nodes.new('ShaderNodeTexImage')
        image.image = nmap
        image.location = (-650, -160)
        nt.links.new(image.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    if orm is not None:
        image = nt.nodes.new('ShaderNodeTexImage')
        image.image = orm
        image.location = (-650, 50)
        separate = nt.nodes.new('ShaderNodeSeparateColor')
        separate.location = (-330, 50)
        nt.links.new(image.outputs['Color'], separate.inputs['Color'])
        nt.links.new(separate.outputs['Green'], b.inputs['Roughness'])
        nt.links.new(separate.outputs['Blue'], b.inputs['Metallic'])
    if alpha < 1.0:
        mat.surface_render_method = 'BLENDED'
        b.inputs['Alpha'].default_value = alpha
    if emissive:
        b.inputs['Emission Color'].default_value = (1, 0.984, 0.933, 1)
        b.inputs['Emission Strength'].default_value = emissive
    return mat


class Batch:
    """Build UV and vertex-colour surfaces together to reduce game draw calls."""

    def __init__(self, name, mat, uv=False):
        self.name = name
        self.mat = mat
        self.uv = uv
        self.verts = []
        self.data = []
        self.faces = []

    def surface(self, nu, nv, fn, flip=False):
        start = len(self.verts)
        for j in range(nv + 1):
            v = j / nv
            for i in range(nu + 1):
                u = i / nu
                p, c = fn(u, v)
                self.verts.append((p[0], -p[2], p[1]))
                self.data.append(c if self.uv else srgb(c))
                if i > 0 and j > 0:
                    n = start + i + j * (nu + 1)
                    face = (n - nu - 2, n - nu - 1, n, n - 1)
                    self.faces.append(tuple(reversed(face)) if flip else face)

    def commit(self):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.verts, [], self.faces)
        mesh.materials.append(self.mat)
        if self.uv:
            uv = mesh.uv_layers.new(name='UV0')
            for loop in mesh.loops:
                uv.data[loop.index].uv = self.data[loop.vertex_index]
        else:
            pigment = mesh.color_attributes.new(name='Pigment', type='BYTE_COLOR', domain='POINT')
            for i, c in enumerate(self.data):
                pigment.data[i].color = c
        for poly in mesh.polygons:
            poly.use_smooth = True
        # Stitch the angular seam and poles after assigning per-loop UVs.
        import bmesh

        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.000001)
        bm.to_mesh(mesh)
        bm.free()
        mesh.update()
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)


def axis_frame(d):
    d = v3(d).normalized()
    radial = v3((d.z, 0, -d.x)).normalized()
    return d, radial, d.cross(radial)


def cap(batch, center, d, r, col, max_theta=pi, nu=10, nv=18):
    d, h, up = axis_frame(d)

    def fn(u, v):
        t = 2 * pi * v
        return v3(center) + r * (d * cos(max_theta * u) + (h * cos(t) + up * sin(t)) * sin(max_theta * u)), col

    batch.surface(nu, nv, fn)


def export(filename, tempdir):
    scene = bpy.context.scene
    target = ROOT / f'public/models/{filename}.glb'
    target.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(target),
        export_format='GLB',
        export_animations=False,
        export_vertex_color='MATERIAL',
        export_tangents=False,
        export_image_format='AUTO',
        export_yup=True,
    )
    print('Wrote', target, target.stat().st_size, 'bytes')

    # Studio lights and camera stay in the .blend file, outside the runtime GLB.
    world = bpy.data.worlds.new('Studio')
    if not world.use_nodes:
        world.use_nodes = True
    world.node_tree.nodes.get('Background').inputs['Color'].default_value = (0.14, 0.22, 0.31, 1.0)
    world.node_tree.nodes.get('Background').inputs['Strength'].default_value = 0.55
    scene.world = world

    def aim(obj, point=(0, 0, 0)):
        obj.rotation_euler = (v3(point) - obj.location).to_track_quat('-Z', 'Y').to_euler()

    def area(name, at, power, size, rgb):
        bpy.ops.object.light_add(type='AREA', location=at)
        light = bpy.context.object
        light.name = name
        light.data.energy = power
        light.data.shape = 'DISK'
        light.data.size = size
        light.data.color = rgb
        aim(light)

    area('Daylight', (-3, 3, 4), 320, 3.6, (1, 0.82, 0.6))
    area('Bounce', (3, 3, 1), 130, 4, (0.6, 0.82, 1))
    area('Rim', (-1, -3, 2), 220, 2, (1, 0.92, 0.68))
    area('Ground fill', (0, 0.5, -3), 60, 4, (0.58, 0.76, 1))
    bpy.ops.object.camera_add(location=(2.3, 1.92, 0.55))
    cam = scene.camera = bpy.context.object
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = 2.32
    aim(cam, (0, 0, 0.04))
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 9
    scene.cycles.use_denoising = True
    scene.render.resolution_percentage = 100
    scene.render.resolution_x = 840
    scene.render.resolution_y = 620
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    # Keep the source portable, including the unpack paths on another computer.
    for image in bpy.data.images:
        if image.packed_file:
            image.filepath_raw = f'//{filename}_textures/' + Path(image.filepath).name
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / f'art/{filename}.blend'), relative_remap=False)
    if 'studio' in sys.argv:
        for name, at, scale in [
            ('three', (2.3, 1.92, 0.55), 2.32),
            ('side', (3.8, 0.2, 0.23), 2.4),
            ('front', (0, 3.8, 0), 1.75),
            ('back', (-0.9, -3.8, 1.85), 2.2),
        ]:
            cam.location = at
            cam.data.ortho_scale = scale
            aim(cam, (0, 0, 0.04))
            scene.render.filepath = str(tempdir / (name + '.png'))
            bpy.ops.render.render(write_still=True)
            print('Preview', scene.render.filepath)
