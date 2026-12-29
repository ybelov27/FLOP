"""Render transparent thumbnails using the actual FLOP character files.

From the game root, launch Blender 5.3 in background mode with this script.
  blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P art/portraits.py -- final
Pass any combination of finn, gordon, sumi, medal to limit the render set.
"""
from math import sin, cos, radians
from pathlib import Path
import sys
import bpy
from mathutils import Vector as V

ROOT = Path.cwd().resolve()
HERE = ROOT / '.cache' / 'cast-ui'
ARGS = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
FINAL = 'final' in ARGS
OUT = HERE / ('final' if FINAL else 'proof')
OUT.mkdir(exist_ok=True, parents=True)
ASSETS = {'finn': 'salmon', 'sumi': 'koi', 'gordon': 'fish', 'medal': 'hardware'}


def studio(name):
    path = ROOT / 'art' / (ASSETS[name] + '.blend')
    bpy.ops.wm.open_mainfile(filepath=str(path), load_ui=False, use_scripts=False)
    s = bpy.context.scene
    for obj in list(s.objects):
        if name == 'medal':
            keep = obj.name == 'Minted medal' or (obj.parent and obj.parent.name == 'Minted medal')
        else:
            keep = obj.type == 'MESH'
        if not keep:
            bpy.data.objects.remove(obj, do_unlink=True)

    s.render.engine = 'CYCLES'
    s.render.film_transparent = True
    s.render.image_settings.file_format = 'PNG'
    s.render.image_settings.color_mode = 'RGBA'
    s.render.image_settings.color_depth = '8'
    s.render.image_settings.compression = 45
    s.render.resolution_percentage = 100
    s.render.resolution_x, s.render.resolution_y = (640, 640) if name == 'medal' else (1152, 600)
    if not FINAL:
        s.render.resolution_percentage = 75
    s.render.filepath = str(OUT / (name + '.png'))
    s.view_settings.view_transform = 'AgX'
    s.view_settings.look = 'AgX - High Contrast'
    s.view_settings.exposure = {'medal':-0.42, 'sumi':-0.39, 'finn':-0.18, 'gordon':-0.38}[name]
    c = s.cycles
    c.samples = 128 if FINAL else 18
    c.seed = 241
    c.use_adaptive_sampling = True
    c.adaptive_threshold = 0.008 if FINAL else 0.03
    c.use_denoising = True
    c.max_bounces = 7
    c.transparent_max_bounces = 12
    c.diffuse_bounces = 3
    c.glossy_bounces = 4
    c.caustics_reflective = False
    c.caustics_refractive = False
    c.sample_clamp_indirect = 4.5
    if 'cpu' not in ARGS:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        for kind in ['METAL', 'OPTIX', 'HIP', 'CUDA']:
            try:
                prefs.compute_device_type = kind
                prefs.refresh_devices()
                if any(d.type == kind for d in prefs.devices):
                    for device in prefs.devices:
                        device.use = device.type == kind
                    c.device = 'GPU'
                    break
            except (ValueError, TypeError):
                continue
    world = s.world.node_tree.nodes.get('Background')
    world.inputs['Color'].default_value = (0.30, 0.45, 0.60, 1.)
    world.inputs['Strength'].default_value = 0.18 if name == 'medal' else 0.17
    return s


def obj(label, data):
    o = bpy.data.objects.new(label, data)
    bpy.context.scene.collection.objects.link(o)
    return o


def aim(o, xyz, target=(0,0,0)):
    o.location = V(xyz)
    o.rotation_euler = (V(target) - o.location).to_track_quat('-Z', 'Y').to_euler()


def softbox(label, at, watts, tint, width, height, angle=0, target=(0,0,0)):
    light = bpy.data.lights.new(label, 'AREA')
    light.shape = 'RECTANGLE'
    light.size = width
    light.size_y = height
    light.color = tint
    light.energy = watts
    lamp = obj(label, light)
    aim(lamp, at, target)
    lamp.rotation_euler.rotate_axis('Z', radians(angle))


def camera(s, xyz):
    camera = s.camera = obj('Portrait camera', bpy.data.cameras.new('Portrait'))
    camera.data.type = 'ORTHO'
    aim(camera, xyz)
    # Fit the evaluated geometry in projected camera space. The head and
    # forked tips remain equidistant from the sides across the whole cast.
    bpy.context.view_layer.update()
    graph = bpy.context.evaluated_depsgraph_get()
    view = camera.matrix_world.inverted()
    points = []
    for model in s.objects:
        if model.type != 'MESH':
            continue
        target = model.evaluated_get(graph)
        transform = view @ target.matrix_world
        points.extend(transform @ v.co for v in target.data.vertices)
    x0, y0 = min(p.x for p in points), min(p.y for p in points)
    x1, y1 = max(p.x for p in points), max(p.y for p in points)
    dx, dy = (x1+x0)*.5, (y1+y0)*.5
    camera.location += camera.matrix_world.to_3x3() @ V((dx,dy,0))
    aspect = s.render.resolution_x/s.render.resolution_y
    camera.data.ortho_scale = max(x1-x0, (y1-y0)*aspect)*1.046
    print('CAMERA', s.render.filepath, x1-x0, y1-y0, 'aspect', (y1-y0)/(x1-x0), 'scale', camera.data.ortho_scale)


def custom_bump(material, bs, scale, distance, strength, coat=False):
    nodes = material.node_tree.nodes
    links = material.node_tree.links
    grain = nodes.new('ShaderNodeTexNoise')
    grain.inputs['Scale'].default_value = scale
    grain.inputs['Detail'].default_value = 3.
    grain.inputs['Roughness'].default_value = 0.57
    bump = nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = strength
    bump.inputs['Distance'].default_value = distance
    links.new(grain.outputs['Fac'], bump.inputs['Height'])
    if bs.inputs['Normal'].is_linked:
        links.new(bs.inputs['Normal'].links[0].from_socket, bump.inputs['Normal'])
    links.new(bump.outputs['Normal'], bs.inputs['Coat Normal' if coat else 'Normal'])


def fish(s, name):
    seen = set()
    for part in s.objects:
        if part.type != 'MESH':
            continue
        label = part.name
        if name == 'gordon' and 'catchlights' in label:
            part.hide_render = True
        if any(x in label for x in ['scales', 'carp', 'eyes']):
            smooth = part.modifiers.new('Portrait subdivision','SUBSURF')
            smooth.levels = smooth.render_levels = 1
        mat = part.data.materials[0]
        if mat.name in seen:
            continue
        seen.add(mat.name)
        bs = mat.node_tree.nodes['Principled BSDF']
        surf = bs.inputs
        if 'eyes' in label:
            surf['Coat Weight'].default_value = 0.74
            surf['Coat Roughness'].default_value = 0.086
            surf['Roughness'].default_value = 0.133
        elif 'scales' in label or 'carp' in label:
            surf['Coat Weight'].default_value = 0.71
            surf['Coat Roughness'].default_value = 0.143
            surf['Coat IOR'].default_value = 1.354
            surf['Thin Film Thickness'].default_value = 218.
            surf['Thin Film IOR'].default_value = 1.34
            custom_bump(mat, bs, 102., 0.0015, 0.30, True)
        elif 'fins' in label or 'crest' in label:
            surf['Coat Weight'].default_value = 0.29
            surf['Coat Roughness'].default_value = 0.21
            surf['Transmission Weight'].default_value = 0.082
            custom_bump(mat, bs, 119., 0.0013, 0.29)
        elif 'catchlights' not in label:
            surf['Coat Weight'].default_value = 0.49
            surf['Coat Roughness'].default_value = 0.122
            custom_bump(mat, bs, 110., 0.0019, 0.27)
    softbox('Champagne', (-2.2,2.8,3.5), 263, (1.,0.91,0.80), 2.1, 0.62, -18)
    softbox('Window strip', (-1.8,-0.92,3.3), 98, (0.63,0.88,1.), 2.96, .19, 24)
    softbox('Indigo fill', (-2.1,-3.5,0.77), 52, (0.22,0.62,1.), 1.25, 2.54, -19)
    softbox('Water line', (2.5,0.1,1.7), 280, (0.61,0.90,1.), 2.85, 0.46, 5)
    softbox('Tail light', (-0.15,-2.6,0.81), 78, (1.,0.61,0.39), 0.43, 1.48, 0)
    softbox('Low bounce', (0.3,1.07,-2.64), 34, (0.64,0.84,1.), 3.4, 1.32)
    softbox('Eye glint', (-1.8,2.6,0.53), 23, (1.,0.95,0.85), 0.37, 0.73, 12)
    softbox('Lower edge', (1.34,.72,-1.39), 27, (1.,.62,.36), 1.98,.19,17)
    camera(s, (-4.8,1.92 if name == 'gordon' else 1.52,0.074))


def medal(s):
    root = bpy.data.objects['Minted medal']
    root.location = (0,0,0)
    root.rotation_euler = (radians(8),radians(-6),radians(-23))
    for title, polish, glow in [('Patinated bronze',.39,.21), ('Coin gold',.157,.14), ('Polished gold relief',.139,.42)]:
        mat = bpy.data.materials[title]
        bs = mat.node_tree.nodes['Principled BSDF']
        bs.inputs['Roughness'].default_value = polish
        bs.inputs['Emission Strength'].default_value = glow
        custom_bump(mat, bs, 152., .00085, .12)
    softbox('Top sheen', (-1.7,-1.8,2.7), 130, (1.,.87,.71), 1.9,.24,-7)
    softbox('Bright edge', (1.3,-1.22,.57), 49, (1.,.94,.83), .23,2.65,13)
    softbox('Long reflection', (-1.32,-1.72,-.52), 16, (1.,.95,.90), .29,1.98,34)
    softbox('Amber rim', (1.9,.85,1.23), 108, (1.,.61,.36), 1.4,.48)
    softbox('Sea bounce', (-.3,-.74,-1.47), 16, (.61,.78,1.), 1.5,.32,-4)
    softbox('Reeding', (2.64,.28,-1.42), 44, (1.,.76,.40), 1.93,.11,19)
    camera(s, (0,-4,0))


for name in ASSETS:
    if not set(ARGS).intersection(ASSETS) or name in ARGS:
        scene = studio(name)
        if name == 'medal':
            medal(scene)
        else:
            fish(scene,name)
        bpy.ops.render.render(write_still=True)
