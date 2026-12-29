"""Coast library. Run Blender in background with --python art/world_coast.py."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import bmesh
from mathutils import noise
from world_kitchen import (Model, save_library, bpy, ROOT, OUT, FINISH, materials, WHITE, INOX, STEEL, CERAMIC, CARBON,
                           BRASS, Vector, blender, pi, tau, sqrt, cos, sin, Random)

rng = Random(1273)
for name, finish in {
    'basalt': (.75,.017,2.1), 'botanical':(.69,0,2.1),
    'fruit': (.46,.03,1.8), 'weathered':(.73,.02,3.6),
    'linen': (.89,0,2.8), 'stucco':(.83,0,3.2),
    'painted': (.42,.1,3.2), 'sailcloth':(.84,0,2.8),
}.items():
    FINISH[name] = finish
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    node = mat.node_tree.nodes.get('Principled BSDF')
    node.inputs['Roughness'].default_value = finish[0]
    node.inputs['Metallic'].default_value = finish[1]
    materials[name] = mat


def leaf(m, p, q, width, color, bank=0, droop=.12, fine=False):
    p,q = Vector(p), Vector(q)
    direction = q-p
    length = direction.length
    direction.normalize()
    right = Vector((direction.z,0,-direction.x)).normalized()
    side = right*cos(bank)+direction.cross(right)*sin(bank)
    normal = direction.cross(side).normalized()
    center = p.lerp(q,.54)+Vector((0,length*droop,0))
    a = m.point(p, (normal-direction*.46).normalized())
    b = m.point(center+side*width, (normal+side*.38).normalized())
    c = m.point(q, (normal+direction*.42).normalized())
    d = m.point(center-side*width, (normal-side*.38).normalized())
    if fine:
        m.face([a,d,c,b],'botanical',color)
    else:
        e = m.point(center+normal*width*.32,normal)
        for x,y in [(a,d),(d,c),(c,b),(b,a)]:
            m.face([x,y,e],'botanical',color)


def boulders():
    for name, div, bias in [('boulder',3,.83),('rubble',2,1.04),('headland',4,.46)]:
        m=Model(name)
        bm=bmesh.new()
        bmesh.ops.create_icosphere(bm,subdivisions=div,radius=1)
        bm.verts.ensure_lookup_table()
        for v in bm.verts:
            x,y,z=v.co
            v.co *= 1+noise.noise(Vector((2*x,1.8*y,2*z)))*.236+noise.noise(Vector((4*x,5*y,4*z)))*.076
            v.co[1] = (.7*v.co[1]+.3*max(-.84,min(.68,v.co[1]*1.8)))*bias
            v.co[0] += .14*v.co[1]+.12*v.co[2]
            v.co[2] -= .15*max(.14,v.co[1])
            if name=='headland':
                v.co[1] += .23*noise.noise(v.co*4)+.081*noise.noise(v.co*12)
        bm.normal_update()
        for v in bm.verts:
            m.point(v.co,v.normal)
        for f in bm.faces:
            shade=0x806e5e if f.calc_center_median()[1] < -.38 else 0xf0efdf
            m.face([v.index for v in f.verts],'basalt',shade)
        bm.free()
        m.finish()


def flowerbox():
    m=Model('geraniums')
    greens=[0x38542a,0x647637,0x374626,0x60833e,0x6c7332,0x304529]
    flowers=[0xad3227,0xe45439,0xd53429,0xba1f20,0xef8572]
    for _ in range(103):
        a=rng.random()*tau
        l=.15+rng.random()*.39
        pos=Vector((rng.uniform(-1.19,1.19),rng.uniform(-.03,.31),rng.uniform(-.141,.16)))
        end=pos+Vector((l*cos(a),rng.uniform(-.2,.39),l*sin(a)))
        leaf(m,pos,end,rng.uniform(.062,.181),rng.choice(greens),rng.uniform(-.68,.69),fine=True)
    for i in range(17):
        x,y,z=rng.uniform(-1.26,1.26),rng.uniform(.34,.64),rng.uniform(.11,.42)
        base=Vector((x,y,z))
        tint=rng.choice(flowers)
        for k in range(6):
            a=k*tau/6+rng.random()*.22
            end=base+Vector((cos(a)*.161,sin(a)*.174,rng.random()*.13+.087))
            leaf(m,base,end,.074,tint,.21,.07,True)
    for j in range(3):
        x=rng.uniform(-1.2,1.2)
        for i in range(14):
            a=i*2.413
            p=(x+.122*sin(a),.15-.068*i,.365)
            leaf(m,p,(p[0]+.17*cos(a),p[1]-.246,p[2]+.126),.091,rng.choice(greens),.41,.13,True)
    m.finish()


def planter():
    m=Model('planter')
    m.turned(0,0,0,[(.588,0),(.679,.108),(.686,.219),(.976,1.269),(.981,1.33),
                    (1.064,1.394),(1.071,1.56),(.928,1.581),(.904,1.42),(.716,.67)],'stucco',0xb46842,24)
    m.cyl(0,1.42,0,.926,.072,'matt',0x38231a,22)
    m.finish()
    m=Model('olive')
    for p in [[(0,0,0),(.042,1.15,.05),(-.156,1.63,.087),(-.294,2.7,-.126)]]:
        m.pipe(p,.127,'weathered',0x725442,8)
    for j in range(7):
        a=j*2.399
        branch=Vector((cos(a)*.853,1.397+j*.263,sin(a)*.841))
        m.pipe([(0,.72+j*.17,.034),branch*.728,branch],.05,'weathered',0x8f6540,5)
        for i in range(32):
            t=i*2.399+cos(j)
            spread=rng.uniform(.17,.71)
            p=branch+Vector((cos(t)*spread,rng.uniform(-.17,.38),sin(t)*spread))
            q=p+Vector((.49*cos(t),rng.uniform(-.16,.31),.49*sin(t)))
            leaf(m,p,q,rng.uniform(.08,.17),rng.choice([0x627242,0x6d7837,0x304420,0x3a562a,0x476833]),t*.5,fine=True)
    m.finish()


def grove():
    m=Model('cypress')
    m.cyl(0,2.2,0,.163,4.4,'weathered',0x634228,7)
    colors=[0x153e2a,0x435830,0x254026,0x385d32,0x2d472a,0x263d2e]
    for i in range(270):
        a=i*2.39921
        h=i/270
        radius=(1-h*.84)**.64
        length=radius*rng.uniform(.94,1.43)
        p=(.1*cos(a),.61+h*6.15,.1*sin(a))
        q=(cos(a)*length,p[1]+rng.uniform(.69,1.52),sin(a)*length)
        leaf(m,p,q,rng.uniform(.21,.48)*radius,rng.choice(colors),rng.uniform(-.9,.9),-.17,True)
    m.finish()


def fruit():
    for name,long in [('citrus',1),('lemon',1.17)]:
        m=Model(name)
        for j in range(13):
            row,col=divmod(j,3)
            if j < 9:
                p=Vector(((col-1)*.698,.61,(row-1)*.637))
            else:
                p=Vector((((j-9)%2-.5)*.717,1.031,((j-9)//2-.5)*.716))
            p+=Vector((rng.uniform(-.061,.06),rng.uniform(-.03,.041),rng.uniform(-.052,.05)))
            r=rng.uniform(.31,.362)
            tint=rng.choice([0xffffff,0xffefdb,0xffd2be,0xffe4b4,0xfff3df])
            profile=[(.261,-.937),(.76,-.67),(.995,-.08),(.924,.461),(.668,.821),(.212,.944)]
            if long>1:
                profile=[(.157,-1.121),(.613,-.751),(.981,-.071),(.826,.46),(.516,.877),(.178,1.101)]
            m.turned(*p, [(radius*r,y*r*long) for radius,y in profile],'fruit',tint,9)
            if j<3 or j>=9:
                a=rng.random()*tau
                origin=p+Vector((0,r*long*.938,0))
                leaf(m,origin,origin+Vector((cos(a)*.389,.14,sin(a)*.389)),.09,0x50672b,.2)
        m.finish()


def fruit_crate():
    m=Model('fruitcrate')
    m.box(0,.096,0,2.506,.155,2.273,'weathered',0xdec191,.038)
    for s in [-1,1]:
        for t in [-1,1]:
            m.box(s*1.168,.461,t*1.019,.137,.79,.126,'weathered',0xd09b62,.018)
        for i in range(2):
            h=.317+i*.334
            m.box(0,h,s*1.121,2.446,.277,.079,'weathered',0xe6c892,.017)
            m.box(s*1.237,h,0,.081,.278,2.273,'weathered',0xe8ba78,.017)
            for t in [-1,1]:
                m.cyl(t*1.118,h,s*1.176,.038,.027,'enamel',CARBON,6,'z')
    m.finish()


def palms():
    m=Model('palm')
    profile=[]
    def drift(t):
        return Vector((1.48*t*t,0,.44*sin(t*pi)))
    for j in range(15):
        y=j*.523
        w=.344-.012*j
        profile+= [(w*1.08,y),(w,y+.089),(w*.879,y+.493)]
    m.turned(0,0,0,profile,'weathered',0xb28c62,9)
    for i,v in enumerate(m.v):
        offset=drift(v.z/7.71)
        v+=blender(offset)
    hub=drift(1)+Vector((0,7.641,0))
    green=[0x326330,0x31561e,0x527024,0x6b893c,0x6c8426,0x355325]
    for j in range(15):
        angle=2.39996*j
        forward=Vector((cos(angle),0,sin(angle)))
        right=Vector((-sin(angle),0,cos(angle)))
        size=3.32+1.16*rng.random()
        pitch=2.8-j*.336
        if j<3:
            size*=.72
        def at(t):
            return hub+forward*size*t+Vector((0,(pitch+2.96)*t-3.62*t*t,0))
        m.pipe([at(k*.2) for k in range(6)],.022,'botanical',0x927f3b,4)
        color=rng.choice(green) if j<13 else 0x6f6331
        for k in range(14):
            t=.083+k*.062
            w=.194+.713*sin(t*pi)**.77
            for sign in [-1,1]:
                p=at(t)
                q=p+right*(sign*w*rng.uniform(.81,1.08))+forward*(.49+.31*t)+Vector((0,-w*.55-.32*t,0))
                leaf(m,p,q,.119+rng.random()*.073,color,sign*.23,.13,True)
    for j in range(5):
        angle=j*tau/5
        p=hub+Vector((cos(angle)*.398,-.632,sin(angle)*.398))
        m.turned(*p,[(.083,-.316),(.224,-.153),(.243,.112),(.096,.312)],'weathered',0x675229,8)
    m.finish()


def grass():
    m=Model('beachgrass')
    for i in range(67):
        t=i*2.3999
        r=rng.uniform(.18,.63)
        p=Vector((cos(t)*r,-.19,sin(t)*r))
        q=p+Vector((r*cos(t)*1.26,rng.uniform(.39,1.44),r*sin(t)-.158))
        leaf(m,p,q,.038+rng.random()*.039,rng.choice([0x827942,0xafa466,0xa3944a,0x726432,0x66672a]),t,.16,True)
    m.finish()


def wood_boat():
    m=Model('dory')
    layout=[(-3.947,.538,1.434),(-3.462,.969,1.301),(-2.574,1.386,1.238),(-1.15,1.658,1.139),
            (.219,1.709,1.171),(1.69,1.452,1.244),(2.994,.994,1.368),(3.762,.401,1.51),(4.047,.027,1.629)]
    def curve(s,h):
        return [(s*w*(.716+.284*h),-.413+(1.41+y-1.02)*h,z) for z,w,y in layout]
    for s in [-1,1]:
        for j in range(6):
            low=curve(s,j/6)
            high=curve(s,(j+1)/6)
            t=[0x263838,0x304248,0x196260,0xcecdab,0xf0e0cc,0xb44a2f][j]
            for a in range(len(low)-1):
                p,q,r,u=low[a],low[a+1],high[a+1],high[a]
                normal=(Vector(q)-Vector(p)).cross(Vector(u)-Vector(p))*(-s)
                order=[u,r,q,p] if s>0 else [p,q,r,u]
                m.face([m.point(i,normal) for i in order],'weathered',t)
        m.pipe(curve(s,1.034),.093,'weathered',0xfbdab9,7)
        m.pipe(curve(s,.668),.034,'weathered',0x454c4b,6)
        m.pipe(curve(s,.339),.063,'weathered',0x654b2e,6)
        for j in range(1,8):
            m.pipe([curve(s,h)[j] for h in [.164,.48,1]],.059,'weathered',0xd9bc91,5)
    # A closed transom and wraparound rub rail read in the ferry close-up.
    m.box(0,.491,-3.949,1.119,1.889,.169,'weathered',0x54726e,.024)
    m.box(0,1.437,-3.971,1.236,.149,.195,'weathered',0xe8c9a3,.042)
    m.box(0,.854,-4.054,1.113,.121,.093,'weathered',0xa98a61,.015)
    for sign in [-1,1]:
        m.box(.418*sign,.522,-4.043,.081,1.782,.082,'weathered',0xaa916b,.016)
        for h in [.446,1.234]:
            m.cyl(.418*sign,h,-4.096,.031,.028,'chrome',BRASS,7,'z')
    m.pipe([(-.137,.922,-4.031),(-.128,.974,-4.141),(.129,.974,-4.141),(.137,.922,-4.031)],.027,'chrome',BRASS,8)
    m.box(0,.607,4.045,.127,2.173,.098,'weathered',0xac8254,.013)
    for sign in [-1,1]:
        m.box(.765*sign,.401,-3.31,.374,.213,.37,'weathered',0xa28762,.027)
    m.box(0,.262,-.122,1.992,.129,5.11,'weathered',0x654f3d,.038)
    for j in range(-2,3):
        m.box(j*.411,.309,-.24,.386,.11,5.56-.412*abs(j),'weathered',0xc39574,.015)
    for z,w in [(-2.42,2.641),(-.35,3.286),(1.82,2.724)]:
        m.box(0,.916,z,w,.143,.63,'weathered',0xe4b57e,.024)
    for j in [-1,1]:
        m.box(.419*j,1.084,1.974,.462,.123,1.311,'weathered',0xebdfbf,.052)
        m.cyl(.419*j,1.084,-.639,.074,4.096,'weathered',0xe6b27e,8,'z')
    m.finish()


def fishing_crate():
    m=Model('fishbox')
    m.box(0,.136,0,2.516,.21,1.7,'weathered',0xebd4b1)
    for s in [-1,1]:
        m.box(1.198*s,.693,0,.141,1.18,1.718,'weathered',0xc8b594,.021)
        m.box(0,.693,.826*s,2.513,1.186,.139,'weathered',0xf6eaab,.022)
        for j in range(4):
            m.box((j-1.5)*.652,.681,s*.912,.052,1.153,.087,'weathered',0xa69d7d,0)
    m.finish()



def keelboat():
    # Offsets measured from the waterline at stations along the keel.
    m=Model('sloop')
    stations=[(-4.95,1.054,1.285),(-4.591,1.32,1.198),(-3.84,1.53,1.151),
              (-2.721,1.691,1.109),(-1.72,1.779,1.086),(-.34,1.806,1.057),
              (1.05,1.677,1.071),(2.12,1.36,1.109),(3.28,.951,1.206),
              (4.14,.508,1.353),(4.71,.217,1.472),(5.057,.036,1.579)]
    def rail(side,rise=0,girth=1):
        return [Vector((side*w*girth,h+rise,z)) for z,w,h in stations]
    def plank(side,height,width):
        return [Vector((side*w*width,h*height,z*(.909+.091*height))) for z,w,h in stations]
    levels=[(-.88,.22),(-.32,.661),(.044,.883),(.138,.911),(.756,.975),(.881,.99),(.92,.999),(1,1)]
    for s in [-1,1]:
        rings=[plank(s,*pair) for pair in levels]
        sides=[]
        for j,ring in enumerate(rings):
            ids=[]
            for i,p in enumerate(ring):
                tangent=ring[min(i+1,len(ring)-1)]-ring[max(0,i-1)]
                direction=rings[min(j+1,len(rings)-1)][i]-rings[max(0,j-1)][i]
                ids.append(m.point(p,direction.cross(tangent)*s))
            sides.append(ids)
        for j in range(len(rings)-1):
            finish=['painted','painted','painted','enamel','painted','enamel','weathered'][j]
            tint=[0x284049,0x902e1f,0x29363e,0xf1e7d4,0x43616c,0xf0e8da,0xe8b47d][j]
            for i in range(len(stations)-1):
                ids=[sides[j][i],sides[j+1][i],sides[j+1][i+1],sides[j][i+1]]
                m.face(ids if s>0 else ids[::-1],finish,tint)
        top=rail(s)
        m.pipe(rail(s,.045),.049,'weathered',0xf9d6a8,6)
        for k in [0,2,4,6,8,10,11]:
            p=top[k]
            m.pipe([p,p+Vector((0,.727,0))],.027,'chrome',INOX,5)
        for h in [.376,.733]:
            m.pipe(rail(s,h),.013,'chrome',INOX,4)
        for k in [3,5,7]:
            z,w,h=stations[k]
            m.cyl(s*w*.974,h*.57,z,.151,.113,'chrome',INOX,12,'x')
            m.cyl(s*w*.993,h*.57,z,.108,.121,'glass',0x142b39,12,'x')
        for k in [2,4]:
            z,w,h=stations[k]
            p=Vector(((w+.092)*s,h-.289,z))
            m.turned(*p,[(.081,-.401),(.139,-.311),(.137,.262),(.072,.385)],'enamel',0xd5d9d4,8)
            m.pipe([p+Vector((0,.351,0)),top[k]+Vector((0,.109,0))],.026,'matt',0x826c46,5)
    # Teak deck, transom, cockpit and low sloped wheelhouse.
    l,r=rail(-1),rail(1)
    for i in range(len(l)-1):
        m.face([m.point(p,Vector((0,1,0))) for p in [l[i],l[i+1],r[i+1],r[i]]],'weathered',0xfad5a6)
    m.box(0,.551,-4.808,2.11,1.43,.309,'enamel',CERAMIC,.036,(-.119,0,0))
    m.box(0,1.187,-3.473,1.682,.118,1.69,'weathered',0x594936)
    m.box(0,1.342,-.21,2.265,.576,3.782,'enamel',0xe4dbc6,.139)
    m.box(0,1.744,-.211,2.105,.474,3.336,'glass',0x1d3846,.119)
    m.box(0,2.012,-.273,2.254,.171,3.547,'enamel',0xfff2d6,.064)
    m.box(0,2.112,-1.159,1.31,.115,1.281,'weathered',0x9f714b,.051)
    for s in [-1,1]:
        m.box(s*1.074,1.352,-3.375,.341,.312,2.479,'enamel',0xd2cec5,.087)
        for b in [-1,1]:
            m.box(s*1.036,1.739,-.212+b*.686,.062,.526,.11,'enamel',CERAMIC,.014)
        m.box(s*.624,1.687,-1.947,.21,.749,.161,'weathered',0x9e6b3d,.025)
        m.box(s*1.014,2.111,-.276,.063,.107,2.695,'weathered',0xcda567,.024)
    m.box(0,1.673,-2.033,.995,.726,.177,'weathered',0xb77f4e,.028)
    for j in range(4):
        m.box(0,1.457+j*.136,-2.147,.921,.043,.053,'enamel',CARBON,0)
    m.cyl(0,6.711,.565,.079,9.421,'alloy',INOX,10)
    m.cyl(0,11.454,.565,.114,.183,'chrome',INOX,8)
    m.pipe([(0,2.562,.565),(0,2.74,-4.079)],.083,'alloy',INOX,8)
    for sign in [-1,1]:
        m.pipe([(0,11.246,.565),(sign*1.229,7.641,.29),(sign*1.621,1.139,-.98)],.015,'chrome',STEEL,4)
        m.pipe([(0,7.672,.56),(sign*1.229,7.641,.29)],.027,'chrome',STEEL,5)
        m.pipe([(0,11.177,.565),(0,1.587,sign*4.957)],.016,'chrome',STEEL,4)
    m.finish()


def sails():
    m=Model('sails')
    def cloth(sign):
        height=8.256 if sign<0 else 8.433
        width=4.473 if sign<0 else 4.24
        def pos(u,v):
            reach=width*u*(1-.983*v)
            y=(2.73 if sign<0 else 1.746)+height*v+(.166 if sign<0 else .113)*u
            billow=(.726*sin(u*pi)+.221*sin(pi*v))*(1-v)
            folds=.016*sin(26*u+v*14)*sin(pi*u)
            return Vector((sign*(billow+folds),y,.571+sign*(.104+reach)))
        grid=[]
        for j in range(14):
            row=[]
            for i in range(8):
                u,v=i/7,j/13
                du=pos(u+.001,v)-pos(u-.001,v)
                dv=pos(u,v+.001)-pos(u,v-.001)
                row.append(m.point(pos(u,v),du.cross(dv).normalized()))
            grid.append(row)
        for j in range(13):
            for i in range(7):
                tint=0xfffae7 if j%2 else 0xf6f3dc
                m.face([grid[j][i],grid[j][i+1],grid[j+1][i+1],grid[j+1][i]],
                       'sailcloth' if (sign<0 and j in (4,5,10)) else 'linen',tint)
        for j in [0,2,5,9]:
            m.pipe([pos(i/7,j/13) for i in range(8)],.011,'matt',0x776f65,4)
    cloth(-1)
    cloth(1)
    m.finish()


def beach_hut():
    m=Model('lifeguard')
    for s in [-1,1]:
        for b in [-1,1]:
            x,z=s*2.648,b*2.535
            m.box(x,1.376,z,.263,3.479,.268,'weathered',0xb29167,.031)
            m.pipe([(x,.056,z),(x,2.922,-z)],.133,'weathered',0xc8ae86,5)
            m.box(x,3.625,z,.174,1.472,.171,'weathered',0xe3dfd6,.019)
        m.box(0,2.902,s*2.546,5.967,.246,.31,'weathered',0xc5a77b)
    for i in range(12):
        m.box(0,3.062,(i-5.5)*.52,6.291,.182,.496,'weathered',0xb99a6d,.019)
    m.box(0,4.673,-.576,4.637,3.039,4.429,'weathered',0xb93d29,.041)
    for i in range(6):
        y=3.331+i*.296
        m.box(0,y,1.686,4.789,.271,.134,'weathered',0xb8422d,.012)
        for s in [-1,1]:
            m.box(s*2.329,y,-.577,.164,.267,4.657,'weathered',0xb8422d,.015)
    m.box(0,5.596,-.524,4.691,1.351,4.431,'glass',0x17313a)
    m.box(0,5.62,1.721,4.664,1.243,.091,'glass',0x234653,.024)
    for sign in [-1,1]:
        m.box(2.297*sign,4.769,1.799,.146,3.229,.176,'weathered',0xfffbeb,.019)
        m.box(2.285*sign,4.843,-2.708,.147,3.266,.206,'weathered',0xfffbeb,.018)
        m.box(0,6.739,-.55+sign*1.467,5.626,.204,3.126,'weathered',0xa33225,.028,(.293*sign,0,0))
        for b in [-1,1]:
            m.box(b*2.781,6.756,-.55+sign*1.467,.124,.286,3.198,'weathered',0xffefd7,.024,(.293*sign,0,0))
        m.box(sign*.769,5.624,1.785,.154,1.48,.153,'weathered',0xfff6dc)
        m.box(sign*2.782,4.32,.032,.138,.149,5.176,'weathered',0xfaf2e9)
        m.box(sign*1.699,4.32,2.614,2.042,.149,.181,'weathered',0xfaf2e9)
        m.pipe([(sign*.969,-.071,4.752),(sign*.969,3.261,2.96)],.094,'weathered',0xd6ac7e,5)
    m.box(0,4.976,1.776,4.801,.142,.201,'weathered',0xfff2df)
    m.box(.019,4.079,1.804,1.032,.286,.067,'enamel',0xfaf3e6)
    m.box(.019,4.079,1.804,.286,1.034,.067,'enamel',0xfaf3e6)
    for j in range(7):
        m.box(0,.209+j*.434,4.627-.234*j,2.041,.148,.47,'weathered',0xc69965,.018)
    m.finish()


def sling():
    m=Model('sunbed')
    for s in [-1,1]:
        m.pipe([(s*.733,.08,-1.238),(s*.733,.67,-.084),(s*.733,1.201,.934)],.063,'weathered',0xc99e6a,6)
        m.pipe([(s*.712,1.967,-1.612),(s*.712,.781,-.274),(s*.712,.096,1.221)],.067,'weathered',0xb28257,6)
        m.cyl(s*.751,.766,-.096,.092,.073,'chrome',INOX,8,'x')
        m.pipe([(s*.736,.936,-.864),(s*.736,1.126,.569)],.073,'weathered',0xa3784f,6)
    for h,z in [(1.976,-1.588),(1.189,.926),(.166,1.049)]:
        m.cyl(0,h,z,.066,1.476,'weathered',0xc09c77,8,'x')
    rows=[]
    for j in range(8):
        v=j/7
        y=1.949-.767*v-.763*sin(v*pi)
        z=-1.579+2.479*v
        row=[]
        for i in range(8):
            u=i/7
            p=Vector(((u-.5)*1.3,y-.083*sin(u*pi)*sin(v*pi),z))
            row.append(m.point(p,Vector((0,1,.35+cos(v*pi)*.721))))
        rows.append(row)
    for j in range(7):
        for i in range(7):
            m.face([rows[j][i],rows[j+1][i],rows[j+1][i+1],rows[j][i+1]],'sailcloth' if i%2 else 'linen',0xf4efd8)
    m.finish()


def export():
    bpy.ops.export_scene.gltf(filepath=str(OUT/'world-coast.glb'),export_format='GLB',
        export_yup=True, export_normals=True, export_vertex_color='ACTIVE', export_texcoords=True,
        export_animations=False, export_cameras=False, export_lights=False, export_materials='EXPORT')
    save_library('world-coast')


if __name__ == '__main__':
    for fn in [boulders,fruit,fruit_crate,planter,flowerbox,grove,palms,grass,wood_boat,fishing_crate,
               keelboat,sails,beach_hut,sling]:
        fn()
    export()
