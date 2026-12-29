"""Mint a Fin & Son fish token and forge the kitchen cleaver with Blender 5.

    blender -b --factory-startup -P art/hardware.py [-- studio]

The workbench keeps the dies and bevels editable. Only the evaluated, batched
meshes go into hardware.glb. Measurements and helper vertices use game space
(X right, Y up, Z toward the viewer).
"""
from math import cos, sin, pi, radians
from pathlib import Path
import sys
import bpy
import bmesh
import numpy as np
from mathutils import Vector, geometry

ROOT = Path(__file__).resolve().parents[1]
TMP = ROOT / '.cache/hardware'
TMP.mkdir(exist_ok=True, parents=True)
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT / 'art'))
from fish_mesh import coords, material, mix, smooth, srgb, texture

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
tau = 2 * pi


def collection(name):
    group = bpy.data.collections.new(name)
    scene.collection.children.link(group)
    return group


def obj(group, name, data=None):
    thing = bpy.data.objects.new(name, data)
    group.objects.link(thing)
    return thing


mint = collection('01   /   Fin & Son mint')
workshop = collection('02   /   The prep counter')
medal = obj(mint, 'Minted medal')
blade = obj(workshop, 'Cleaver assembly')


def metal(name, rgb, metalness, roughness, glow=(0, 0, 0)):
    mat = bpy.data.materials.new(name)
    if not mat.use_nodes:
        mat.use_nodes = True
    mat.diffuse_color = srgb(rgb)
    s = mat.node_tree.nodes['Principled BSDF'].inputs
    s['Base Color'].default_value = srgb(rgb)
    s['Metallic'].default_value = metalness
    s['Roughness'].default_value = roughness
    if any(glow):
        s['Emission Color'].default_value = (*glow, 1.)
        s['Emission Strength'].default_value = 1.
    return mat


gold = metal('Coin gold', (249, 174, 44), .82, .267, (.265, .095, .008))
relief = metal('Polished gold relief', (255, 215, 121), .76, .205, (.69, .313, .037))
bronze = metal('Patinated bronze', (101, 52, 23), .71, .375, (.068, .017, .003))
brass = metal('Rose brass hardware', (231, 169, 81), .85, .258, (.061, .023, .004))
dark = metal('Blued steel', (35, 45, 49), .73, .38)
bright = metal('Honed edge and pins', (231, 241, 245), .8, .19, (.178, .21, .23))


def atlas(name, rgb, rough, metallic, height):
    # The same two-channel luster map drives Blender and glTF PBR.
    packed = np.zeros_like(rgb)
    packed[..., 0] = 255
    packed[..., 1] = np.clip(rough * 255, 4, 255)
    packed[..., 2] = metallic * 255
    dv, du = np.gradient(height)
    vectors = np.stack([-du, -dv, np.ones_like(du)], axis=-1)
    vectors /= np.linalg.norm(vectors, axis=-1, keepdims=True)
    maps = [
        texture(name, rgb, True, 94),
        texture(name + ' relief', (vectors + 1.) * 127.5, False, 93),
        texture(name + ' luster', packed, False, 92),
    ]
    return material(name, 1., 1., *maps)


def forged():
    """Etched lamellae meet a bright ground edge and a satin upper face."""
    rng = np.random.default_rng(1241)
    u, v = coords(768, 288)
    x, y = -1.4 + u * 2.9, v * 1.05 - .03
    profile = y - (.036 * x**2 - .022 * x + .004)
    sanded = rng.normal(0, 1, (288, 1)) * .65 + rng.normal(0, 1, u.shape) * .35
    depth = profile + .035 * np.sin(8 * x + y * 9) + .02 * np.cos(13 * x - 23 * y)
    fold = depth + .007 * np.cos(52 * depth + 18 * x)
    weld = .47 * np.sin(129 * fold) + .31 * np.sin(282 * fold) + .22 * np.sin(441 * fold)
    edge = smooth(.31, .256, depth) * smooth(.048, .067, profile)
    ribbon = np.exp(-((depth - .285) / .009) ** 2)
    scratch = np.zeros_like(u)
    for _ in range(80):
        dx = x - rng.uniform(-1.4, 1.4)
        dy = y - rng.uniform(0, 1) - dx * rng.uniform(-1.8, 1.8)
        scratch += np.exp(-(dy / .0029)**2 - (dx / rng.uniform(.018, .17))**2)
    hammer = .5 * np.cos(11 * x - 9 * y) + .36 * np.sin(18 * x + 12 * y)
    value = .95 + .022 * sanded + edge * (.19 * weld - .15) + .125 * ribbon + .036 * hammer - .11 * scratch
    rgb = mix((177, 195, 209), (223, 230, 237), smooth(.48, .18, y)) * value[..., None]
    rough = .345 - .024 * sanded + edge * (.026 - .082 * weld) - .1 * ribbon - .088 * scratch - .071 * hammer
    return atlas('Folded carbon steel', rgb, rough, .54, .034 * sanded + .082 * edge * weld - .085 * scratch)


def rosewood():
    rng = np.random.default_rng(813)
    u, v = coords(480, 128)
    rings = 17 * v + .75 * np.sin(7 * u + 5.6 * v) + .25 * np.cos(22 * v + 14.3 * u)
    rings += 2.4 * np.exp(-((u - .34) / .25)**2 - ((v - .41) / .28)**2)
    grain = rings + .08 * np.sin(6.61 * rings + 12 * u)
    streak = .42 * np.sin(5.3 * grain) + .3 * np.sin(13.3 * rings) + .2 * np.cos(48 * v + 5 * u)
    curl = .5 * np.sin(8.44 * u + 12 * v) + .45 * np.sin(18.8 * u - 11 * v)
    pore = rng.random((128, 60)).repeat(8, axis=1)
    pores = smooth(.88, .96, pore) * smooth(-.1, .57, streak)
    fibre = .58 + .42 * streak + .24 * curl + rng.normal(0, .038, u.shape) - .42 * pores
    rgb = mix((42, 14, 9), (123, 53, 22), fibre)
    return atlas('Oiled rosewood', rgb, .265 + .085 * curl + .12 * pores, .016, .048 * streak - .09 * pores)


steel = forged()
wood = rosewood()


def mesh(root, name, mat, verts, faces, *, bevel=0, curves=False, uv=None):
    data = bpy.data.meshes.new(name)
    data.from_pydata([(x, -z, y) for x, y, z in verts], [], faces)
    data.materials.append(mat)
    work = bmesh.new()
    work.from_mesh(data)
    bmesh.ops.recalc_face_normals(work, faces=work.faces[:])
    work.to_mesh(data)
    work.free()
    if uv is not None:
        coords = data.uv_layers.new(name='Grain')
        for loop in data.loops:
            coords.data[loop.index].uv = uv(*verts[loop.vertex_index])
    for face in data.polygons:
        face.use_smooth = curves
    data.update()
    output = obj(root.users_collection[0], name, data)
    output.parent = root
    if bevel:
        op = output.modifiers.new('Forged bevel', 'BEVEL')
        op.limit_method = 'ANGLE'
        op.angle_limit = radians(18)
        op.segments = 3
        op.width = bevel
        op.harden_normals = True
        weight = output.modifiers.new('Polished facets', 'WEIGHTED_NORMAL')
        weight.keep_sharp = True
    return output


def circle(x, y, radius, count=32):
    return [(x + radius * cos(tau*i/count), y + radius * sin(tau*i/count)) for i in range(count)]


def die(root, name, mat, outline, lo, hi, *, voids=(), bevel=0, uv=None):
    """Cut a die including its voids. Share the perimeter with its side walls."""
    loops = [outline] + [list(reversed(h)) for h in voids]
    points = [pt for path in loops for pt in path]
    n = len(points)
    verts = [(x, y, z) for z in [lo, hi] for x, y in points]
    tris = geometry.tessellate_polygon([[Vector((x, y, 0)) for x, y in path] for path in loops])
    faces = list(tris) + [tuple(i + n for i in tri) for tri in tris]
    a = 0
    for loop in loops:
        for j in range(len(loop)):
            i, k = j + a, (j + 1) % len(loop) + a
            faces.append((i, k, k + n, i + n))
        a += len(loop)
    return mesh(root, name, mat, verts, faces, bevel=bevel, uv=uv)


def turn(root, name, mat, profile, count=48, x=0, y=0):
    """Closed lathe, optionally reeded on the outer wall."""
    verts, faces = [], []
    for row in profile:
        for j in range(count):
            theta = j * tau / count
            radius = row[0] - (row[2] if len(row) == 3 and j % 2 else 0)
            verts.append((x + cos(theta) * radius, y + sin(theta) * radius, row[1]))
    for i in range(len(profile)):
        for j in range(count):
            k = (j + 1) % count
            a, b = i * count, (i + 1) % len(profile) * count
            faces.append((a + j, a + k, b + k, b + j))
    return mesh(root, name, mat, verts, faces, curves=True)


def curve(p0, p1, p2, p3, count=10):
    out = []
    for i in range(count):
        t = i/count
        a = 1 - t
        out.append(tuple(a**3*w + 3*a*a*t*x + 3*a*t*t*y + t**3*z for w, x, y, z in zip(p0, p1, p2, p3)))
    return out


def fish_stamp(root, x, y, z, scale, side, metal, contrasting):
    def shape(name, mat, outline, a, b, radius):
        die(root, name, mat, [(x + scale * side * u, y + scale * v) for u, v in outline],
            side*(z+a*scale), side*(z+b*scale), bevel=radius*scale)
    profile = [
        ((.341, .006), (.246, .126), (.043, .190), (-.201, .031)),
        ((-.201, .031), (-.222, .045), (-.272, .106), (-.326, .128)),
        ((-.326, .128), (-.311, .079), (-.300, .029), (-.299, .008)),
        ((-.299, .008), (-.303, -.029), (-.312, -.075), (-.326, -.113)),
        ((-.326, -.113), (-.271, -.085), (-.244, -.047), (-.201, -.02)),
        ((-.201, -.02), (.031, -.167), (.232, -.128), (.341, .006)),
    ]
    shape('Leaping salmon', metal, [p for i, seg in enumerate(profile) for p in curve(*seg, 13 if i in [0, 5] else 4)], 0, .026, .006)
    shape('Salmon eye', contrasting, circle(.239, .032, .022, 16), .024, .028, 0)
    shape('Gill plate', contrasting,
          curve((.191, .097), (.132, .015), (.177, -.068), (.236, -.071)) +
          curve((.236, -.071), (.196, -.047), (.16, .028), (.191, .097)), .024, .029, 0)
    shape('Dorsal fin', metal, curve((-.117, .1), (-.101, .128), (-.085, .16), (-.097, .196), 5) +
          curve((-.097, .196), (-.024, .189), (.015, .154), (.032, .141), 5) + [(.032, .141)], .002, .018, .002)
    shape('Pectoral fin', contrasting, curve((.081, .009), (.008, -.027), (-.007, -.039), (-.037, -.071), 5) +
          curve((-.037, -.071), (.018, -.071), (.047, -.051), (.081, .009), 5), .024, .029, 0)


def ring(root, name, material, radius, tube, z, count=48, x=0, y=0):
    return turn(root, name, material, [(radius + tube*cos(tau*j/6), z + tube*sin(tau*j/6)) for j in range(6)], count, x, y)


def strike():
    die(medal, 'Bronze ground', bronze, circle(0, 0, .467, 68), -.042, .042, bevel=.005)
    turn(medal, 'Reeded edge', gold, [
        (.473, -.049), (.509, -.049), (.516, -.039, .010), (.516, .039, .010),
        (.509, .049), (.473, .049),
    ], 120)
    for side in [1, -1]:
        turn(medal, 'Hammered rim', gold, [(r, side*z) for r, z in [
            (.390, .033), (.392, .051), (.408, .062), (.473, .062), (.488, .054),
            (.505, .060), (.515, .047), (.504, .023), (.433, .023),
        ]])
        ring(medal, 'Polished rim', relief, .494, .012, side*.056)
        ring(medal, 'Inner bead', relief, .393, .008, side*.054)
        for j in range(32):
            theta = tau*j/32
            x, y = .442*cos(theta), .442*sin(theta)
            stamp = [(x + u*cos(theta) - v*sin(theta), y + u*sin(theta) + v*cos(theta))
                     for u,v in [(0,-.013),(.024,0),(0,.013),(-.024,0)]]
            die(medal, 'Diamond milgrain', relief, stamp, .057*side, .067*side)
        fish_stamp(medal, -.012*side, -.012, .039, 1., side, relief, bronze)
        for j, r in [(0, .052), (-1, .029), (1, .029)]:
            t = .48*j
            spark = [(.279*sin(t) + cos(i*pi*.25)*r*(.38 if i%2 else 1.),
                      .280*cos(t) + sin(i*pi*.25)*r*(.38 if i%2 else 1.)) for i in range(8)]
            die(medal, 'Three stars', relief, spark, side*.038, side*.057)
        for reach, base in [(.246,-.180),(.161,-.267)]:
            wave = []
            for i in range(19):
                x = i/18*2-1
                y = base + .021*sin(5.4*x + .32)
                wave.append((x*reach*side,y))
            wave += [(x,y - .031 * sin(i*pi/18)**.51) for i,(x,y) in enumerate(wave) if i and i<18][::-1]
            die(medal, 'Saltwater wave', gold, wave, .038*side, .054*side, bevel=.002)


def forge():
    def curve_edge(x):
        return .036*x*x - .022*x + .004

    # Curved cutting edge, single forged steel shoulder and a hanging aperture.
    lower = [(-1.358, .134)]
    lower += [(x, curve_edge(x) + .053) for x in np.linspace(-1.345, 1.305, 25)]
    spine = [(1.324, .12), (1.324, .523)]
    spine += curve((1.324, .535), (1.324, .61), (1.363,.667), (1.482, .669), 6)
    spine += [(1.502, .669), (1.52, .942), (1.32, .959), (.01, .978), (-1.251, .972)]
    spine += curve((-1.261, .971), (-1.32, .972), (-1.34,.936), (-1.34,.875), 6)
    outline = lower + spine
    die(blade, 'Cleaver blade', steel, outline, -.044, .044, bevel=.008,
        voids=[circle(-1.066, .739, .089)], uv=lambda x,y,z:((x+1.4)/2.9, (y+.03)/1.05))
    verts, faces = [], []
    for i, x in enumerate(np.linspace(-1.353,1.311,25)):
        y = curve_edge(x)
        verts += [(x,y+.068,-.0445),(x,y,-.001),(x,y,.001),(x,y+.068,.0445)]
        if i:
            for j in range(4):
                n = (i-1)*4
                k = (j+1)%4
                faces.append((n+j,n+k,n+k+4,n+j+4))
    faces += [(0,1,2,3), (-4+len(verts),-3+len(verts),-2+len(verts),len(verts)-1)]
    mesh(blade,'Double-ground edge',bright,verts,faces)

    for side in [-1, 1]:
        ring(blade,'Polished eyelet',bright,.091,.0058,.043*side,32,-1.066,.739)
        die(blade,'Maker punch',dark,circle(.942,.685,.188),side*.043,side*.045)
        ring(blade,'Seal inlay',brass,.169,.005,side*.045,36,.942,.685)
        fish_stamp(blade,.936,.682,.045,.42,side,brass,dark)

    # A full tang runs between the two rosewood scales.
    handle = curve((1.438,.681),(1.667,.681),(1.691,.645),(1.748,.666),6)
    handle += curve((1.748,.666),(2.018,.737),(2.551,.713),(2.713,.649),10)
    handle += curve((2.713,.649),(2.91,.568),(3.036,.605),(3.04,.697),6)
    handle += [(3.048,.832)]
    handle += curve((3.05,.874),(3.048,.934),(2.978,.967),(2.931,.972),5)
    handle += curve((2.931,.972),(2.38,1.034),(1.775,.976),(1.438,.96),10)
    handle += [(1.438,.96)]
    die(blade,'Full tang',bright,handle,-.026,.026,bevel=.008)
    for side in [-1,1]:
        die(blade,'Contoured grip',wood,handle,.024*side,.134*side,bevel=.038,
            uv=lambda x,y,z: ((x-1.408)/1.67, (y-.565)/.472+z*.083))
        for x,y in [(1.837,.82),(2.339,.836),(2.843,.818)]:
            die(blade, 'Mosaic pin', brass, circle(x,y,.051,20), side*.127,side*.143,bevel=.004)
            die(blade, 'Nickel core',bright,circle(x,y,.026,12),side*.14,side*.145)
            ring(blade,'Pin seat',dark,.052,.003,side*.134,20,x,y)

    def ferrule(name, mat, a, b, h, d, radius):
        die(blade,name,mat,[(a,.82-h),(b,.82-h),(b,.82+h),(a,.82+h)], -d,d,bevel=radius)

    ferrule('Swept bolster',bright,1.323,1.571,.165,.14,.024)
    ferrule('Lacquer spacer',dark,1.545,1.621,.177,.145,.018)
    ferrule('Brass collar',brass,1.56,1.582,.178,.146,.005)
    ferrule('Brass collar',brass,1.598,1.61,.178,.146,.003)


strike()
forge()


def export():
    # Batch by material for glTF, preserving the original subparts, profiles and
    # unapplied modifiers in the source document. The origins match the hazards.
    target = ROOT/'public/models/hardware.glb'
    target.parent.mkdir(exist_ok=True, parents=True)
    gltf = collection('Export')
    # Preserve the full rounded bevels in the Blender library. In the browser
    # these props usually occupy 20–140 pixels. Keep only the bevel rings that
    # give visible glints and remove subpixel chamfers from the tiny inserts.
    steps = []
    for root in [medal,blade]:
        for child in root.children:
            for mod in child.modifiers:
                if mod.type == 'BEVEL':
                    steps.append((mod, mod.segments))
                    mod.segments = 2 if mod.width > .02 else 1
                    if mod.width < .0048:
                        mod.show_viewport = False
    graph = bpy.context.evaluated_depsgraph_get()
    bpy.ops.object.select_all(action='DESELECT')
    parts = []
    for root, name in [(medal,'Medal'),(blade,'Cleaver')]:
        joined = []
        for part in root.children:
            data = bpy.data.meshes.new_from_object(part.evaluated_get(graph), depsgraph=graph)
            for face in data.polygons:
                face.use_smooth = True
            data.set_sharp_from_angle(angle=radians(39.))
            joined.append(obj(gltf,'Export piece',data))
        for part in joined:
            part.select_set(True)
        bpy.context.view_layer.objects.active = joined[0]
        bpy.ops.object.join()
        joined[0].name = name
        joined[0].data.name = name
        parts.append(joined[0])
        joined[0].select_set(False)
    for part in parts:
        part.select_set(True)
        print(part.name, 'triangles', sum(len(f.vertices)-2 for f in part.data.polygons))
    bpy.ops.export_scene.gltf(filepath=str(target), export_format='GLB', export_yup=True,
                              export_animations=False, export_image_format='AUTO',
                              use_selection=True, export_tangents=False, export_vertex_color='NONE')
    for part in parts:
        bpy.data.objects.remove(part,do_unlink=True)
    bpy.data.collections.remove(gltf)
    for mod, count in steps:
        mod.show_viewport = True
        mod.segments = count
    print('Wrote',target,target.stat().st_size,'bytes')


export()


def studio():
    group = collection('03   /   Bench lighting')
    medal.location = (.0,-.08,-.803)
    blade.location = (-.861,0,.054)
    medal.rotation_euler[2] = .29
    world = scene.world = bpy.data.worlds.new('Deep sea')
    if not world.use_nodes:
        world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (.059,.097,.136,1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = .38

    def look(o,at=(0.,0.,0.)):
        o.rotation_euler = (Vector(at)-o.location).to_track_quat('-Z','Y').to_euler()
    def softbox(name,pos,energy,color,w,h):
        light = bpy.data.lights.new(name,'AREA')
        light.shape = 'RECTANGLE'
        light.size,light.size_y = w,h
        light.color,light.energy = color,energy
        o = obj(group,name,light)
        o.location = pos
        look(o)

    softbox('Warm rake',(-1.67,-2.33,2.56),230,(1,.82,.66),3.2,.51)
    softbox('Cool band',(1.,-3.,-.15),99,(.77,.92,1.),1.1,3.8)
    softbox('Fairing',(0.,.48,1.85),180,(1,.84,.72),2.8,.51)
    softbox('Lower bounce',(-1.,-.62,-2.05),54,(.59,.79,1.),2.,1.)
    cam = obj(group,'Bench',bpy.data.cameras.new('Bench'))
    scene.camera = cam
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = 4.92
    cam.location = (-1.4,-6.,1.)
    look(cam,(0,0,-.105))
    scene.render.engine='CYCLES'
    scene.cycles.samples = 9
    scene.cycles.use_denoising = True
    scene.render.resolution_x,scene.render.resolution_y = 1220,708
    scene.render.resolution_percentage = 100
    scene.render.filepath='//hardware.png'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    for image in bpy.data.images:
        if image.packed_file:
            image.filepath_raw = '//hardware_textures/'+Path(image.filepath).name
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'art/hardware.blend'), relative_remap=False,compress=True)
    if 'studio' in sys.argv:
        scene.render.filepath=str(TMP/'studio.png')
        bpy.ops.render.render(write_still=True)

studio()
