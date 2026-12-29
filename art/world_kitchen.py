"""FLOP commercial kitchen prop library, in 4.5:1 game units.

Run blender -b --factory-startup --python art/world_kitchen.py to rebuild the
source and glTF. Author in Three coordinates (+Y up, +Z facing the cook).
A model is one reusable module. Vertex access to nearby surfaces is baked into
the color layer to retain local contact contrast even on low power devices.
"""
import sys
from math import sin, cos, pi, tau, sqrt
from pathlib import Path
from random import Random
from itertools import product
from functools import lru_cache
import bpy
from mathutils import Vector, Matrix, Euler
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'art'))
from portable_blend import save_project

OUT = ROOT/'public'/'models'
OUT.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
rng = Random(429)
WHITE, STEEL, INOX, CARBON, WALNUT = 0xFFFFFF, 0xD4D8D9, 0xEEF1F3, 0x24292C, 0xF2E8DF
CERAMIC, FLAME, BRONZE, BRASS = 0xF0EAD6, 0xE55927, 0x8F6343, 0xDCB36F
PAINT = 0x385C58
FINISH = {
    'alloy': (.32, .84, 6.2),
    'walnut': (.46, 0., 5.4),
    'enamel': (.34, .18, 4.8),
    'chrome': (.14, .93, 3.3),
    'matt': (.76, .04, 3.8),
    'glass': (.13, .34, 4.3),
    'bulb': (.31, .15, 4.8),
}
materials = {}
for name, (rough, metal, _) in FINISH.items():
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    node = mat.node_tree.nodes.get('Principled BSDF')
    node.inputs['Roughness'].default_value = rough
    node.inputs['Metallic'].default_value = metal
    materials[name] = mat


@lru_cache(None)
def color(tint):
    return tuple(((tint >> shift) % 256 / 255)**2.2 for shift in [16, 8, 0])


def blender(v):
    return Vector((v[0], -v[2], v[1]))


class Model:
    def __init__(self, name):
        self.name = name
        self.v = []
        self.f = []
        self.n = []
        self.finishes = []
        self.colors = []
        self.flat = []

    def point(self, p, n):
        self.v.append(blender(p))
        self.n.append(blender(n).normalized())
        return len(self.v)-1

    def face(self, ids, finish, tint, flat=False):
        self.f.append(ids)
        self.finishes.append(finish)
        self.colors.append(color(tint))
        self.flat.append(flat)

    def box(self, x, y, z, w, h, d, finish='alloy', tint=WHITE, radius=.026, rot=(0, 0, 0)):
        # Each bevel vertex shares a normal with the flat face it meets.
        half = (w*.5, h*.5, d*.5)
        radius = min(radius, min(half)*.64)
        center = Vector((x, y, z))
        matrix = Euler(rot, 'YXZ').to_matrix()
        signs = list(product([-1, 1], repeat=3))
        idx = {}
        for i in range(3 if radius else 1):
            for s in signs:
                p = Vector(tuple((half[j]-(radius if j != i else 0))*s[j] for j in range(3)))
                n = Vector(tuple(s[j] if j == i else 0 for j in range(3)))
                idx[i, s] = self.point(center+matrix@p, matrix@n)

        def outside(corners):
            a,b,c = [self.v[k] for k in corners[:3]]
            if (b-a).cross(c-a).dot(a-blender(center)) < 0:
                corners.reverse()
            self.face(corners, finish, tint, not radius)

        for i in range(3):
            for sign in [-1,1]:
                face = [idx[i if radius else 0,s] for s in signs if s[i] == sign]
                outside([face[0],face[1],face[3],face[2]])
        if radius:
            for k in range(3):
                i, j = (k+1)%3, (k+2)%3
                for s in signs:
                    if s[k] < 0:
                        continue
                    t = tuple(-v if p == k else v for p,v in enumerate(s))
                    outside([idx[i,s],idx[i,t],idx[j,t],idx[j,s]])
            for s in signs:
                outside([idx[0,s],idx[1,s],idx[2,s]])

    def turned(self, x, y, z, profile, finish='alloy', tint=WHITE, n=20, axis='y', caps=True, squash=1):
        matrix = {'y':Matrix.Identity(3), 'x':Matrix.Rotation(-pi/2,3,'Z'), 'z':Matrix.Rotation(pi/2,3,'X')}[axis]
        center = Vector((x,y,z))
        loops = []
        for j, (r,h) in enumerate(profile):
            r0,h0 = profile[max(0,j-1)]
            r1,h1 = profile[min(len(profile)-1,j+1)]
            loop = []
            for i in range(n):
                c,s = cos(tau*i/n), sin(tau*i/n)
                p = Vector((r*c, h, r*s*squash))
                norm = Vector(((h1-h0)*c, r0-r1, (h1-h0)*s/squash))
                loop.append(self.point(center+matrix@p, matrix@norm))
            loops.append(loop)
            if j:
                prev = loops[j-1]
                for i in range(n):
                    self.face([prev[i-1],loop[i-1],loop[i],prev[i]],finish,tint)
        if caps:
            self.face(loops[0],finish,tint,True)
            self.face(loops[-1][::-1],finish,tint,True)

    def cyl(self, x,y,z,r,h,finish='alloy',tint=WHITE,n=16,axis='y',bevel=0):
        e = h/2
        b = min(bevel, r*.52, e*.72)
        profile = [(r-b,-e),(r,-e+b),(r,e-b),(r-b,e)] if b else [(r,-e),(r,e)]
        self.turned(x,y,z,profile,finish,tint,n,axis)

    def pipe(self, points, radius=.039, finish='chrome', tint=INOX, n=8):
        points = [Vector(p) for p in points]
        side = None
        rings = []
        for j,p in enumerate(points):
            tan = (points[min(j+1,len(points)-1)]-points[max(0,j-1)]).normalized()
            if side is None:
                side = tan.orthogonal().normalized()
            else:
                side = (side-side.dot(tan)*tan).normalized()
            other = tan.cross(side)
            ring = []
            for i in range(n):
                normal = side*cos(tau*i/n)+other*sin(tau*i/n)
                ring.append(self.point(p+radius*normal, normal))
            if rings:
                previous = rings[-1]
                for i in range(n):
                    self.face([previous[i-1],previous[i],ring[i],ring[i-1]],finish,tint)
            rings.append(ring)
        self.face(rings[0][::-1],finish,tint,True)
        self.face(rings[-1],finish,tint,True)

    def pull(self, x,y,z,span=1.6,vertical=False,tint=INOX):
        depth = .279
        r = .14
        p = []
        for sign in [-1,1]:
            side = [(sign*span/2,0)]
            for j in range(4):
                a = pi*j/6
                side.append((sign*(span/2-r*(1-cos(a))), depth-r+r*sin(a)))
            p += side if sign < 0 else side[::-1]
            xx,yy = (x,y+sign*span/2) if vertical else (x+sign*span/2,y)
            self.cyl(xx,yy,z+.027,.097,.054,'chrome',tint,10,'z')
        self.pipe([(x if vertical else x+u,y+u if vertical else y,z+v) for u,v in p],.059,'chrome',tint)

    def finish(self):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.v, [], self.f)
        mesh.update()
        layer = mesh.uv_layers.new(name='UVMap')
        uv = layer.data
        colors = mesh.color_attributes.new('Color', 'BYTE_COLOR', 'CORNER')
        mesh.color_attributes.active_color = colors
        slots = list(dict.fromkeys(self.finishes))
        for name in slots:
            mesh.materials.append(materials[name])
        collision = BVHTree.FromPolygons(self.v, self.f)
        rays = []
        for i in range(23):
            z = 2*(i+.5)/23-1
            t = i*pi*(3-sqrt(5))
            r = sqrt(1-z*z)
            rays.append(Vector((r*cos(t),r*sin(t),z)))
        exposed = {}
        normals = [None]*len(mesh.loops)
        for j,f in enumerate(mesh.polygons):
            f.use_smooth = True
            finish = self.finishes[j]
            f.material_index = slots.index(finish)
            side = max(range(3),key=lambda k:abs(f.normal[k]))
            size = FINISH[finish][2]
            for loop in f.loop_indices:
                vi = mesh.loops[loop].vertex_index
                p = self.v[vi]
                n = f.normal.copy() if self.flat[j] else self.n[vi]
                key = (vi,side if self.flat[j] else -1)
                if key not in exposed:
                    start = p+.012*n
                    weight = 0
                    blocked = 0
                    for ray in rays:
                        dot = ray.dot(n)
                        if dot < .12:
                            continue
                        weight += dot
                        distance = collision.ray_cast(start,ray,1.22)[3]
                        if distance is not None:
                            blocked += dot*(1-distance/1.22)
                    exposed[key] = max(.27,1-.98*blocked/max(weight,.001))**1.55
                shade = exposed[key]
                normals[loop] = tuple(n)
                if side == 0:
                    u,v = p.y,p.z
                elif side == 1:
                    u,v = p.x,p.z
                else:
                    u,v = p.x,p.y
                uv[loop].uv = (u/size,v/size)
                colors.data[loop].color = (*[value*shade for value in self.colors[j]],1)
        mesh.normals_split_custom_set(normals)
        obj = bpy.data.objects.new(self.name,mesh)
        bpy.context.collection.objects.link(obj)
        count = len(bpy.context.collection.objects)-1
        obj.location = ((count%5)*11, (count//5)*-9, 0)
        print(self.name, sum(len(f)-2 for f in self.f), 'tris',len(slots),'materials',flush=True)
        return obj


def plinth(m, width=7.88, depth=3.78):
    m.box(0,.38,0,width-.38,.68,depth-.44,'enamel',0x191f22)
    m.box(0,.69,0,width,.21,depth,'alloy',STEEL)


def counter(m):
    m.box(0,3.84,0,7.982,.25,4.13,'alloy',WHITE,.042)
    m.box(0,3.68,1.93,7.92,.11,.079,'alloy',CARBON)
    m.box(0,4.29,-1.98,7.97,.77,.13,'alloy',STEEL)


def burner(m,x,y,z):
    m.cyl(x,y,z,.63,.09,'enamel',0x151c1d,16)
    m.cyl(x,y+.055,z,.51,.091,'enamel',0x3e3630,16)
    m.cyl(x,y+.13,z,.33,.066,'enamel',0x171c20,16)
    for dx in [-.71,.71]:
        m.box(x+dx,y+.16,z,.09,.19,1.56,'enamel',0x151b1c,0)
    for dz in [-.69,.69]:
        m.box(x,y+.16,z+dz,1.32,.19,.09,'enamel',0x151b1c,0)


def dial(m,x,y,z):
    m.cyl(x,y,z,.224,.061,'chrome',STEEL,16,'z')
    m.cyl(x,y,z+.14,.18,.22,'enamel',0x182024,16,'z',.019)
    m.box(x,y+.113,z+.251,.026,.108,.017,'enamel',CERAMIC,0)


def range_oven():
    m=Model('range')
    plinth(m)
    m.box(0,2.16,0,7.87,3.02,3.76,'alloy',STEEL)
    m.box(0,3.328,1.94,7.89,.746,.23,'alloy',WHITE)
    m.box(0,3.66,0,7.97,.186,4.06,'alloy',STEEL,.038)
    m.box(0,3.75,-.1,7.61,.08,3.49,'enamel',CARBON)
    m.box(0,4.23,-1.86,7.89,1.18,.29,'alloy',INOX)
    m.box(0,4.49,-1.7,7.48,.18,.078,'enamel',CARBON,0)
    for j in range(8):
        dial(m,(j-3.5)*.92,3.32,2.08)
    for s in [-1,1]:
        x=s*1.92
        m.box(x,1.83,1.94,3.74,2.14,.211,'alloy',WHITE,.032)
        m.box(x,1.77,2.058,3.39,1.42,.12,'enamel',0x151d1e)
        m.box(x,1.71,2.118,3.02,1.06,.039,'glass',0x15272c)
        m.pull(x,2.628,2.05,2.93)
        for j in range(3):
            m.box(x,.837+j*.078,2.052,2.92,.042,.07,'enamel',CARBON,0)
        for b in [-1,1]:
            burner(m,.929*s,3.792,b*.863)
            burner(m,2.786*s,3.792,b*.863)
    m.finish()


def prep_counter():
    m=Model('prep')
    plinth(m)
    m.box(0,2.19,0,7.87,2.97,3.78,'enamel',CARBON)
    for j in range(3):
        x=(j-1)*2.6
        for k in range(3):
            y=1.235+k*.97
            m.box(x,y,1.938,2.54,.91,.16,'alloy',WHITE,.022)
            m.box(x,y+.14,2.031,1.83,.224,.045,'enamel',0x263135)
            m.box(x,y+.248,2.081,1.99,.074,.189,'alloy',INOX)
        m.box(x,1.06,2.031,.49,.15,.03,'enamel',0xdacaa2,0)
    counter(m)
    m.finish()


def fridge():
    m=Model('fridge')
    plinth(m)
    m.box(0,4.96,-.06,7.84,8.76,3.87,'alloy',STEEL,.067)
    m.box(0,4.74,1.87,7.75,7.96,.16,'enamel',CARBON)
    for s in [-1,1]:
        x=1.91*s
        for k,h in enumerate([2.66,5.14]):
            y=2.117 if not k else 6.079
            m.box(x,y,2.018,3.742,h,.319,'alloy',WHITE,.076)
            m.pull(.58*s,y,2.191,h*.68,True)
            for sign in [-1,1]:
                m.box(3.672*s,y+sign*h*.38,2.19,.18,.397,.15,'chrome',INOX)
    m.box(0,9.122,1.956,7.89,.854,.34,'alloy',WHITE)
    m.box(0,9.12,2.128,3.04,.4,.067,'glass',0x111820)
    for j in range(5):
        m.box((j-2)*.173,9.136,2.169,.105,.16,.027,'bulb',0x7cd282,0)
    for sign in [-1,1]:
        for j in range(4):
            m.box(sign*2.69,8.904+j*.13,2.126,1.74,.073,.061,'enamel',CARBON,0)
    m.finish()


def wood_cupboards():
    m=Model('cabinet')
    m.box(0,1.76,-1.02,7.894,3.49,1.91,'walnut',0xbfae90,.038)
    for i in range(4):
        x=(i-1.5)*1.96
        m.box(x,1.76,.041,1.908,3.43,.201,'walnut',WALNUT,.031)
        for sign in [-1,1]:
            m.box(x+sign*.83,1.76,.158,.216,3.43,.086,'walnut',0xe2d5b8,.015)
            m.box(x,1.76+sign*1.54,.158,1.49,.32,.086,'walnut',0xe6d6bc,.015)
        m.pull(x+(.636 if not i%2 else -.636),.79,.207,.68,True,BRASS)
    m.box(0,.08,-.31,7.99,.11,.32,'enamel',CARBON)
    m.box(0,-.01,-.27,7.54,.079,.17,'bulb',0xffe2b4)
    m.finish()


def extraction():
    m=Model('hood')
    m.box(0,3.51,-.64,6.16,3.76,2.81,'alloy',STEEL,.05)
    m.box(0,2.89,-.64,6.23,.182,2.89,'alloy',INOX)
    m.box(0,1.51,0,7.94,.77,4.07,'alloy',WHITE,.044)
    m.box(0,.68,-1.96,7.84,1.19,.21,'alloy',WHITE)
    m.box(0,.67,-1.41,7.37,1.39,.104,'enamel',0x171b1c,.021,(.73,0,0))
    for j in range(46):
        m.box((j-22.5)*.158,.71,-1.265,.083,1.32,.148,'alloy',INOX,0,(.73,0,0))
    m.box(0,.14,-.86,7.86,.216,.39,'alloy',WHITE)
    m.box(0,1.107,1.57,7.61,.086,.51,'bulb',0xffdea1)
    for s in [-1,1]:
        m.box(s*3.84,.61,.021,.216,1.18,4.08,'alloy',STEEL)
        m.box(s*3.201,1.5,2.051,.84,.18,.061,'enamel',0x283335)
    m.finish()



def wash_station():
    m=Model('sink')
    # Two open, recessed basins with pressed-metal rims and a strainer.
    for side in [-1,1]:
        m.box(3.748*side,3.866,0,.493,.211,4.122,'alloy',INOX,.039)
        m.box(0,3.866,1.737*side,7.018,.211,.654,'alloy',INOX,.039)
    m.box(0,3.866,0,.402,.211,2.861,'alloy',INOX,.051)
    m.box(0,4.489,-1.967,7.968,1.28,.158,'alloy',STEEL)
    m.box(0,3.641,1.937,7.911,.447,.162,'alloy',WHITE)
    for sign in [-1,1]:
        x=sign*1.839
        m.box(x,2.272,0,3.449,.199,2.918,'alloy',0x9da5a8,.078)
        for side in [-1,1]:
            m.box(x+side*1.629,3.064,0,.167,1.716,2.917,'alloy',STEEL,.042)
            m.box(x,3.064,side*1.369,3.358,1.716,.181,'alloy',STEEL,.041)
            m.box(x+side*1.633,3.949,0,.166,.135,2.866,'chrome',INOX,.037)
            m.box(x,3.949,side*1.361,3.279,.135,.151,'chrome',INOX,.037)
        m.cyl(x,2.387,0,.294,.045,'chrome',INOX,18)
        m.cyl(x,2.414,0,.218,.026,'matt',CARBON,16)
        for j in range(-2,3):
            m.box(x+.062*j,2.432,0,.027,.018,.268,'alloy',INOX,0)
        m.cyl(x,4.172,-1.651,.207,.4,'chrome',INOX,12)
        path=[(x,4.212,-1.651),(x,5.067,-1.651)]
        for j in range(10):
            t=pi*j/9
            path.append((x,5.37+.61*sin(t),-1.042-.61*cos(t)))
        path.append((x,5.251,-.432))
        m.pipe(path,.091,'chrome',WHITE,10)
        m.cyl(x,5.207,-.431,.119,.219,'chrome',STEEL,12)
        m.cyl(x,5.121,-.431,.124,.065,'enamel',CARBON,12)
        for s in [-1,1]:
            m.cyl(x+s*.387,4.117,-1.658,.124,.28,'chrome',INOX,10)
            m.box(x+s*.49,4.286,-1.649,.387,.073,.118,'enamel',0xb33724 if s==1 else 0x234967)
            m.cyl(3.724*sign,1.879,1.758*s,.128,3.645,'alloy',INOX,10)
            m.cyl(3.724*sign,.13,1.758*s,.152,.251,'enamel',CARBON,10)
        m.cyl(x,1.429,-.102,.148,1.809,'enamel',0x565d5a,10)
    m.box(0,.734,-.02,7.54,.129,3.51,'alloy',STEEL)
    m.finish()


def butcher_table():
    m=Model('butcher')
    m.box(0,3.793,0,7.981,.354,4.127,'walnut',0xffd7a3,.068)
    m.box(0,3.523,0,7.681,.43,3.661,'walnut',0xc49675,.043)
    for s in [-1,1]:
        for t in [-1,1]:
            m.box(3.523*s,1.815,1.511*t,.435,3.579,.435,'walnut',0xd8c29c,.038)
            m.box(3.523*s,.216,1.511*t,.46,.381,.46,'alloy',STEEL,.039)
        m.box(0,.804,s*1.45,7.019,.26,.238,'walnut',0xe7cab0)
    for j in range(11):
        m.box((j-5)*.612,.988,0,.54,.127,3.298,'walnut',0xd7bb9c,.019)
    m.finish()


def cart():
    m=Model('cart')
    for h in [.78,2.035,3.288]:
        m.box(0,h,0,4.681,.138,2.221,'alloy',WHITE,.054)
        for s in [-1,1]:
            m.box(0,h+.118,s*1.066,4.587,.236,.076,'alloy',STEEL)
            m.box(s*2.284,h+.118,0,.077,.236,2.145,'alloy',STEEL)
    for s in [-1,1]:
        edge=s*2.113
        for t in [-1,1]:
            m.cyl(edge,1.973,t*.933,.079,3.21,'chrome',INOX,10)
            m.cyl(edge,.584,t*.933,.14,.32,'alloy',INOX,10)
            m.cyl(edge,.275,t*.943,.269,.199,'matt',CARBON,16,'z')
            m.cyl(edge,.275,t*.943,.112,.212,'alloy',STEEL,12,'z')
        m.pipe([(edge,3.54,-.933),(edge,3.874,-.932),(edge,4.004,-.876),
                (edge,4.068,-.719),(edge,4.068,.719),(edge,4.004,.876),
                (edge,3.874,.932),(edge,3.54,.933)],.086,'chrome',INOX)
    m.finish()


def cookware():
    m=Model('stockpot')
    m.turned(0,0,0,[(.781,0),(.871,.023),(.921,.121),(.921,1.618),
        (.956,1.69),(.912,1.733),(.861,1.715),(.847,1.578),(.849,.196),(.798,.102)],'alloy',WHITE,28)
    m.turned(0,0,0,[(.853,1.527),(.954,1.559),(.96,1.635),(.624,1.734),(.214,1.751)],'chrome',STEEL,24)
    m.pipe([(-.231,1.721,0),(-.221,1.852,0),(-.171,1.893,0),(.171,1.893,0),(.221,1.852,0),(.231,1.721,0)],.067,'enamel',CARBON)
    for s in [-1,1]:
        m.pipe([(s*.839,1.24,-.345),(s*1.164,1.275,-.339),(s*1.251,1.293,-.242),
                (s*1.251,1.293,.242),(s*1.164,1.275,.339),(s*.839,1.24,.345)],.078,'chrome',STEEL)
    m.finish()
    m=Model('wok')
    m.turned(0,0,0,[(.422,0),(.612,.054),(.919,.219),(1.171,.526),(1.242,.672),
        (1.201,.694),(1.102,.531),(.878,.291),(.586,.131),(.419,.092)],'enamel',0x252725,26)
    m.pipe([(1.065,.55,0),(1.46,.742,0),(2.49,1.037,0)],.092,'chrome',STEEL)
    m.pipe([(1.647,.808,0),(2.709,1.121,0)],.126,'walnut',0x7f6454)
    m.pipe([(-1.157,.572,-.272),(-1.482,.791,-.203),(-1.482,.791,.203),(-1.157,.572,.272)],.069,'chrome',STEEL)
    m.finish()
    m=Model('bowls')
    # Only the rolled rims of the nested bowls are exposed.
    profile=[(.391,0),(.686,.117),(.932,.47),(1.123,1.046)]
    for j in range(3):
        y=1.046+j*.184
        profile+=[(1.144,y+.056),(1.079,y+.096),(1.057,y+.101)]
    profile+=[(.94,.972),(.763,.693),(.551,.556)]
    m.turned(0,0,0,profile,'alloy',0xe3e6de,18)
    m.finish()


def crockery():
    m=Model('plates')
    profile=[(.562,0),(.622,.035)]
    for i in range(6):
        y=.131*i
        profile+=[(.882,.156+y),(1.005,.236+y),(.955,.252+y)]
    profile+=[(.649,.789),(.598,.783)]
    m.turned(0,0,0,profile,'enamel',CERAMIC,16)
    m.finish()
    m=Model('cruet')
    for x,z,h,r,t in [(-.52,-.16,2.211,.304,0x202912),(.23,-.425,1.982,.311,0x482916),(.552,.27,1.481,.221,0x392615)]:
        m.turned(x,0,z,[(r*.74,0),(r,.037),(r,h*.623),(r*.82,h*.692),(r*.418,h*.765),(r*.409,h)],'glass',t,14)
        m.cyl(x,h*.378,z,r*1.013,h*.329,'matt',0xebdcbe,14)
        m.cyl(x,h*.451,z,r*1.022,.083,'matt',0x9c4228,14)
        m.cyl(x,h+.05,z,r*.501,.188,'enamel',CARBON,12)
    m.turned(-.178,0,.386,[(.278,0),(.399,.331),(.342,.639),(.213,.712)],'enamel',0x25201d,14)
    m.cyl(-.178,.761,.386,.139,.164,'enamel',FLAME,10)
    m.finish()
    m=Model('utensils')
    m.turned(0,0,0,[(.426,0),(.47,.039),(.473,1.141),(.497,1.191),(.437,1.221),(.381,1.138),(.372,.127)],'enamel',0xc8c4af,18)
    for j in range(7):
        a=j*tau/7
        x,z=.226*cos(a),.226*sin(a)
        dx,dz=.617*cos(a),.617*sin(a)
        h=2.05+.44*rng.random()
        m.pipe([(x,.492,z),(dx,h,dz)],.046,'walnut' if j%2 else 'chrome',WHITE,6)
        if j%3==1:
            m.turned(dx,h,dz,[(.078,-.128),(.171,-.021),(.188,.247),(.126,.352),(.052,.368)],'walnut',WALNUT,12,'y',True,.33)
        else:
            m.box(dx,h,dz,.257,.415,.043,'enamel' if j%2 else 'chrome',CARBON if j%2 else INOX,.018,(.22,a,-.04))
    m.finish()


def rack():
    m=Model('rack')
    for s in [-1,1]:
        for b in [-1,1]:
            m.cyl(s*3.719,3.701,b*1.462,.081,7.306,'alloy',INOX,10)
    for j in range(5):
        h=.834+j*1.592
        m.box(0,h,0,7.681,.132,3.125,'alloy',STEEL,.043)
        m.box(0,h+.121,-1.48,7.691,.233,.109,'alloy',STEEL)
        for b in [-1,1]:
            m.box(b*3.761,h+.121,0,.109,.233,3.113,'alloy',STEEL)
    m.finish()
    m=Model('trays')
    for i in range(4):
        y=.1*i
        m.box(0,y+.036,0,3.022,.063,1.834,'alloy',STEEL,.029)
        for s in [-1,1]:
            m.box(0,y+.136,.894*s,3.028,.143,.036,'alloy',INOX,0)
            m.box(1.486*s,y+.136,0,.035,.143,1.819,'alloy',INOX,0)
    m.finish()
    m=Model('shelf')
    for s in [-1,1]:
        m.box(3.15*s,1.622,-1.803,.17,4.44,.142,'enamel',CARBON)
    for j in range(2):
        h=j*1.97
        m.box(0,h,-.94,7.917,.145,1.89,'walnut',0xd2b895)
        for s in [-1,1]:
            m.pipe([(s*3.15,h-.768,-1.79),(s*3.15,h-.069,-.345)],.051,'enamel',CARBON)
    m.finish()


def pantry():
    m=Model('pantry')
    for j in range(5):
        x=(j-2)*.869
        h=[1.13,.89,1.279,1.37,.78][j]
        tint=[0x744532,0xa66938,0xd2ba7b,0x6a5540,0x3a4936][j]
        m.turned(x,0,0,[(.313,0),(.353,.042),(.363,h*.794),(.297,h*.873),(.292,h)],'glass',tint,12)
        m.cyl(x,h,0,.332,.148,'enamel',CARBON,12)
        m.cyl(x,h*.422,0,.369,h*.286,'matt',0xf5e6c7,12)
        m.box(x,h*.438,.369,.403,.037,.008,'matt',0x251e1b,0)
    m.finish()


def warming_lamp():
    m=Model('lamp')
    m.turned(0,0,0,[(.808,0),(.846,.073),(.784,.213),(.591,.495),(.241,.842),(.197,.96)],'chrome',0xb27843,23)
    m.cyl(0,1.156,0,.202,.461,'enamel',CARBON,12)
    m.cyl(0,2.914,0,.031,3.09,'enamel',CARBON,8)
    m.cyl(0,-.041,0,.742,.065,'bulb',0xffca74,22)
    m.finish()


def knives():
    m=Model('knives')
    m.box(0,0,0,5.69,.362,.211,'walnut',0x934e36)
    for j in range(7):
        x=(j-3)*.74
        w=[.46,.414,.407,.289,.231,.205,.342][j]
        h=[1.741,1.926,1.55,1.72,1.29,1.14,1.56][j]
        m.box(x,-.28,.172,w,h,.061,'chrome',INOX,.014)
        m.box(x,.841,.201,.221,.917,.194,'enamel',0x171a1a,.046)
        for y in [.596,.842,1.106]:
            m.cyl(x,y,.307,.036,.019,'chrome',INOX,7,'z')
    m.finish()


def save_library(stem):
    """Attach editable PBR node trees to the .blend after the GLB is written.

    The game shares each WebP across its GLBs and the procedural set geometry,
    so the individual GLBs only need normalized geometry and vertex colors.
    """
    source = ROOT/'art'/(stem+'.blend')
    for name, mat in materials.items():
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        principled = nodes.get('Principled BSDF')
        principled.location = (40,215)
        nodes.get('Material Output').location = (430,210)
        colors = nodes.new('ShaderNodeVertexColor')
        colors.layer_name = 'Color'
        colors.label = 'Pigment and contact shading'
        colors.location = (-740,460)
        links.new(colors.outputs['Color'],principled.inputs['Base Color'])
        key = 'linen' if name == 'sailcloth' else name
        if (OUT/'world'/(key+'.webp')).exists():
            image_nodes=[]
            for suffix,y in [('',225),('-n',-112),('-r',-462)]:
                image_name = key+suffix+'.webp'
                image = bpy.data.images.load(str(OUT/'world'/image_name),check_existing=True)
                image.filepath = '//../public/models/world/'+image_name
                if suffix:
                    image.colorspace_settings.name = 'Non-Color'
                sample = nodes.new('ShaderNodeTexImage')
                sample.image = image
                sample.location = (-747,y)
                sample.width = 238
                image_nodes.append(sample)
            mix=nodes.new('ShaderNodeMixRGB')
            mix.blend_type='MULTIPLY'
            mix.inputs[0].default_value=1
            mix.location=(-342,304)
            links.new(colors.outputs['Color'],mix.inputs[1])
            links.new(image_nodes[0].outputs['Color'],mix.inputs[2])
            links.new(mix.outputs[0],principled.inputs['Base Color'])
            normal=nodes.new('ShaderNodeNormalMap')
            normal.location=(-337,-86)
            normal.inputs['Strength'].default_value=.78
            links.new(image_nodes[1].outputs['Color'],normal.inputs['Color'])
            links.new(normal.outputs['Normal'],principled.inputs['Normal'])
            links.new(image_nodes[2].outputs['Color'],principled.inputs['Roughness'])
        if name == 'bulb':
            principled.inputs['Emission Color'].default_value=(1,.439,.166,1)
            principled.inputs['Emission Strength'].default_value=2.1
    pieces = list(bpy.context.collection.objects)
    for j,obj in enumerate(pieces):
        obj.location = ((j%5)*12.8, (j//5)*-13.8, 0)
        obj.asset_mark()
        obj.asset_data.description='FLOP • '+obj.name+' • Workshop source with baked local occlusion'
    scene=bpy.context.scene
    scene.world=bpy.data.worlds.new('Soft daylight')
    scene.world.use_nodes=True
    scene.world.node_tree.nodes['Background'].inputs[0].default_value=(.24,.31,.36,1)
    sun=bpy.data.lights.new('Key','SUN')
    sun.energy=3.61
    sun.angle=.24
    key=bpy.data.objects.new('Key',sun)
    bpy.context.collection.objects.link(key)
    key.rotation_euler=(.69,-.42,-.63)
    focus=Vector((25,-21,2.8))
    cam=bpy.data.cameras.new('Workshop')
    cam.type='ORTHO'
    cam.ortho_scale=76
    camera=bpy.data.objects.new('Workshop',cam)
    bpy.context.collection.objects.link(camera)
    camera.location=focus+Vector((18,-84,68))
    camera.rotation_euler=(focus-camera.location).to_track_quat('-Z','Y').to_euler()
    scene.camera=camera
    scene.render.resolution_x=1600
    scene.render.resolution_y=1300
    scene.render.resolution_percentage=100
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == 'VIEW_3D':
                view = area.spaces.active
                view.region_3d.view_location = focus
                view.region_3d.view_distance = 57
                view.region_3d.view_rotation = camera.rotation_euler.to_quaternion()
                view.shading.color_type = 'VERTEX'
                view.shading.show_cavity = True
                view.overlay.show_floor = False
    save_project(source)


def export():
    bpy.ops.export_scene.gltf(filepath=str(OUT/'world-kitchen.glb'),export_format='GLB',
        export_yup=True,export_normals=True,export_vertex_color='ACTIVE',
        export_texcoords=True, export_animations=False, export_cameras=False,
        export_lights=False, export_materials='EXPORT')
    save_library('world-kitchen')


if __name__ == '__main__':
    for fn in (range_oven,prep_counter,fridge,wood_cupboards,extraction,wash_station,
               butcher_table,cart,cookware,crockery,rack,pantry,warming_lamp,knives):
        fn()
    export()
