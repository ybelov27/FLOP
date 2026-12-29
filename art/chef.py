"""Build the hapless chef from hand-authored parametric profiles and curves.
Run: blender --background --factory-startup -P art/chef.py [-- studio]
Units are metres. The GLB faces +Z, all parts share the same origin at the shoes.
"""
from pathlib import Path
from math import acos, asin, pi, sin, cos, exp, sqrt, floor
import tempfile, sys
import bpy, bmesh
from mathutils import Vector

ROOT=Path(__file__).resolve().parents[1]
TMP=Path(tempfile.gettempdir())/'chef3d'
TMP.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
scene=bpy.context.scene

def clamp(t): return min(1,max(0,t))
def blend(a,b,t):
    t=clamp(t)
    return tuple(x+t*(y-x) for x,y in zip(a,b))
def shade(rgb,v): return tuple(min(255,max(0,x*v)) for x in rgb)
def srgb(rgb):
    return tuple((x/255./12.92 if x<10.31 else ((x/255.+.055)/1.055)**2.4) for x in rgb)+(1.,)
def catmull(rows,t):
    """Uniform cubic interpolation of any list of position + profile values."""
    k=clamp(t)*(len(rows)-1)
    i=int(k)
    n=len(rows)-1
    u=k-i
    a,b,c,d=rows[max(0,i-1)],rows[i],rows[min(n,i+1)],rows[min(n,i+2)]
    return tuple(.5*(2*x+(y-w)*u+(2*w-5*x+4*y-z)*u*u+(-w+3*x-3*y+z)*u*u*u) for w,x,y,z in zip(a,b,c,d))

class Batch:
    def __init__(self,name,rough=.5,metal=.0):
        self.name=name
        self.verts=[]
        self.colors=[]
        self.faces=[]
        self.mat=bpy.data.materials.new(name)
        if not self.mat.use_nodes: self.mat.use_nodes=True
        nt=self.mat.node_tree
        b=nt.nodes.get('Principled BSDF')
        b.inputs['Roughness'].default_value=rough
        b.inputs['Metallic'].default_value=metal
        c=nt.nodes.new("ShaderNodeVertexColor")
        c.layer_name="Pigment"
        c.location=(-440,150)
        nt.links.new(c.outputs["Color"],b.inputs["Base Color"])
    def grid(self,nu,nv,fn,flip=False):
        start=len(self.verts)
        for j in range(nv+1):
            for i in range(nu+1):
                p,c=fn(i/nu,j/nv)
                self.verts.append((p[0],-p[2],p[1]))
                self.colors.append(srgb(c))
                if j and i:
                    n=start+j*(nu+1)+i
                    face=(n-nu-2,n-nu-1,n,n-1)
                    self.faces.append(tuple(reversed(face)) if flip else face)
    def commit(self):
        mesh=bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.verts,[],self.faces)
        mesh.materials.append(self.mat)
        attr=mesh.color_attributes.new(name='Pigment',type='BYTE_COLOR',domain='POINT')
        for i,rgb in enumerate(self.colors): attr.data[i].color=rgb
        for p in mesh.polygons: p.use_smooth=True
        bm=bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.remove_doubles(bm,verts=bm.verts[:],dist=.000001)
        bm.to_mesh(mesh)
        bm.free()
        mesh.update()
        obj=bpy.data.objects.new('Chef | '+self.name,mesh)
        bpy.context.collection.objects.link(obj)
    def ball(self,at,rad,col,nu=16,nv=9,angle=0):
        def fn(u,v):
            a=2*pi*u
            h=pi*(v-.5)
            x,y,z=cos(h)*sin(a),sin(h),cos(h)*cos(a)
            X=x*rad[0]
            Y=y*rad[1]
            rgb=col(x,y,z) if callable(col) else col
            return (at[0]+X*cos(angle)-Y*sin(angle),at[1]+X*sin(angle)+Y*cos(angle),at[2]+z*rad[2]),rgb
        self.grid(nu,nv,fn)
    def lathe(self,rows,col,nu=28,nv=None,warp=None):
        """Rings are y, horizontal radius, depth radius, centre z, centre x."""
        def fn(u,v):
            a=2*pi*u
            y,rx,rz,z,x=catmull(rows,v)
            pos=x+rx*sin(a),y,z+rz*cos(a)
            if warp: pos=warp(a,v,pos)
            return pos,col(a,v) if callable(col) else col
        self.grid(nu,nv or (len(rows)-1)*2,fn)
    def sweep(self,rows,col,nu=10,nv=None):
        """Sections perpendicular to a cubic spline with elliptical radii."""
        n=nv or (len(rows)-1)*2
        frames=[]
        for j in range(n+1):
            v=j/n
            x,y,z,rx,rz=catmull(rows,v)
            T=(Vector(catmull(rows,v+.001)[:3])-Vector(catmull(rows,v-.001)[:3])).normalized()
            A=T.cross(Vector((0,0,1))).normalized()
            B=A.cross(T)
            frames.append((Vector((x,y,z)),A*rx,B*rz))
        def fn(u,v):
            p,X,Z=frames[round(n*v)]
            a=2*pi*u
            return p+X*sin(a)+Z*cos(a),col(a,v) if callable(col) else col
        self.grid(nu,n,fn)

cloth=Batch('Twill',.721)
skin=Batch('Peach',.468)
hair=Batch('Espresso',.432)
glass=Batch('Glaze',.216,.05)
brass=Batch('Brass',.27,.72)
porcelain=(247,246,238)
seam=(196,199,206)
stripe=(201,32,31)
scarlet=(223,39,39)
garnet=(130,13,26)
peach=(249,169,109)
tan=(195,98,63)
rose=(251,117,82)
coffee=(48,24,25)
ink=(30,32,49)
shoe=(42,30,38)
gold=(240,172,53)
cream=(255,252,230)
for s in [-1,1]:
    x=s*.223
    # Leather brogues and pressed trousers.
    def foot(a,v,p):
        X,Y,Z=p
        return X+s*.18*Z,Y,Z
    glass.lathe([(0,.0,.0,.073,x),(.012,.145,.236,.073,x),(.035,.165,.255,.073,x),(.062,.164,.252,.073,x),(.070,.144,.228,.073,x)],
                lambda a,v:blend((24,21,32),(67,46,41),.7*v),20,8,foot)
    hair.lathe([(.052,.153,.246,.079,x),(.083,.164,.248,.077,x),(.15,.147,.228,.075,x),(.202,.135,.164,.021,x),(.249,.112,.113,-.012,x),(.252,.0,.0,-.012,x)],
               lambda a,v:blend(shoe,(73,47,46),sin(pi*v)*.62),24,11,foot)
    cloth.lathe([(.179,.116,.128,-.019,x),(.211,.157,.145,-.022,x),(.24,.163,.147,-.024,x),(.285,.144,.14,-.027,x),
                (.36,.159,.165,-.025,x),(.57,.188,.176,-.015,x*.96),(.744,.206,.201,-.038,x*.93),(.79,.18,.16,-.04,x*.93)],
                lambda a,v:shade(ink, .87+.22*v+.13*cos(5*a+v*2.)-.09*cos(10*pi*v)),20,14)
    for y,z in [(.145,.306),(.165,.29),(.182,.268)]:
        cx=x+s*.18*z
        cloth.sweep([(cx-.072,y-.011,z-.035,.005,.006),(cx,y+.005,z,.007,.007),
                    (cx+.072,y-.011,z-.035,.005,.006)],(128,86,60),7,6)

# Jacket with lightly shaded placket, rounded shoulders and double brass buttons.
belly=[(.47,.32,.23,.0,0),(.51,.425,.334,.0,0),(.64,.463,.382,.011,0),(.81,.496,.409,.037,0),(.948,.481,.399,.029,0),
       (1.103,.453,.371,.015,0),(1.30,.427,.339,-.004,0),(1.425,.427,.286,-.023,0),(1.505,.328,.234,-.026,0),(1.536,.168,.149,-.028,0)]
def jacket(a,v):
    dark= .15*(.5+.5*cos(7*a+1.3*v))**3+.62*(1-clamp(v*3.5))
    return blend(porcelain,(146,157,182),dark)
cloth.lathe(belly,jacket,36,22)
def profile(rows,y):
    lo,hi=0.,1.
    for _ in range(12):
        mid=(lo+hi)*.5
        if catmull(rows,mid)[0]>y: hi=mid
        else: lo=mid
    return catmull(rows,mid)
def torsofront(x,y):
    _,rx,rz,z,_=profile(belly,y)
    return z+rz*sqrt(max(.0,1.-(x/rx)**2))
placket=[]
for i in range(10):
    y=.919+.054*i
    x=.219+.021*i/9
    placket.append((x,y,torsofront(x,y)+.003,.008,.008))
cloth.sweep(placket,(111,108,112),7,12)
for x in [-.144,.144]:
    for y in [1.028,1.18,1.33]:
        z=torsofront(x,y)
        hair.ball((x,y,z),(.041,.041,.019),ink,14,7)
        brass.ball((x,y,z+.014),(.027,.027,.012),gold,12,6)

# A teal pinstriped apron tied at the hip, with a stitched hem.
def apron(u,v):
    a=(u-.5)*(2.78+.05*v)
    hem=.369+.06*abs(u-.5)+.021*sin(4*u+.14)
    y=hem+v*(.943-hem)
    _,rx,rz,z,_=profile(belly,max(y,.62))
    folds=(.5+.5*cos(8*a+3*v))*(1-v)**1.3
    depth=.014+.025*folds+.024*(1-v)
    x=(rx+depth)*sin(a)
    z=z+(rz+depth)*cos(a)
    cloth_color=blend((31,76,96),(51,111,125),.37+.63*folds)
    if abs(((u*20)%1)-.5)<.095: cloth_color=blend(cloth_color,(142,180,185),.59)
    if .049<v<.063: cloth_color=(153,193,185)
    return (x,y,z),cloth_color
cloth.grid(120,18,apron)
# Patch pocket with stitched folded edge and two antique brass rivets.
def pocket(u,v):
    U=.5+(u-.5)*(.294-.051*(1-v)**8)
    V=.176+.528*v+.021*(2*u-1)**2
    (x,y,z),_=apron(U,V)
    seam=min(u,1-u,v)
    c=blend((26,65,87),(45,101,116),v*.67+.23*cos(3*u))
    if seam<.041 or .895<v<.948: c=(100,151,150)
    return (x,y,z+.012+.008*sin(pi*u)*v),c
cloth.grid(28,16,pocket)
for u in [.1,.90]:
    (x,y,z),_=pocket(u,.86)
    brass.ball((x,y,z),(.014,.015,.008),gold,10,6)

cloth.lathe([(.879,.484,.397,.026,0),(.892,.51,.422,.032,0),(.941,.503,.418,.029,0),(.968,.491,.411,.029,0),(.979,.463,.389,.024,0)],
            lambda a,v:blend((20,46,70),(39,99,120),sin(v*pi)),32,8)
cloth.ball((-.486,.920,.13),(.089,.071,.084),(29,71,83))
for s in [-1,1]:
    f=[]
    for i in range(8):
        t=i/7
        f.append((-.51-s*.053*t-.051*sin(pi*.61*t),.93-t*(.265-.05*s),.134+s*.082*t+.032*sin(5*t),.037+.025*t,.014))
    cloth.sweep(f,(38,91,105),8,10)

# Shoulders, rolled cuffs, bare forearms and expressive five-fingered hands.
for s in [-1,1]:
    def arm(x,y,z):
        t=clamp((x-.336)/.77)
        return s*(x+.044*t*s),y-.054*s*t,z+.056*s*t
    def arm_path(p): return [(*arm(x,y,z),rx,rz) for x,y,z,rx,rz in p]
    sleeve=[(.27,1.376,-.03,.088,.103),(.384,1.374,-.031,.153,.165),(.539,1.427,-.057,.166,.156),(.65,1.533,-.08,.154,.153),
            (.723,1.66,-.059,.126,.132),(.766,1.724,-.055,.132,.131)]
    cloth.sweep(arm_path(sleeve),lambda a,v:blend((209,208,207),porcelain,.44+.34*v+.16*cos(4*a+v)),16,16)
    cuff=[(.652,1.54,-.078,.14,.14),(.658,1.564,-.075,.175,.168),(.684,1.611,-.069,.179,.176),
          (.739,1.697,-.05,.156,.158),(.763,1.739,-.041,.158,.152),(.776,1.756,-.038,.133,.128),(.776,1.756,-.038,.10,.10)]
    cloth.sweep(arm_path(cuff),lambda a,v:blend((162,166,184),porcelain,.13+.83*sin(pi*v)**.6),18,12)
    forearm=[(.737,1.688,-.071,.119,.122),(.8,1.79,-.036,.115,.112),(.921,1.975,.029,.086,.085),(.967,2.042,.061,.087,.072),(.993,2.085,.070,.043,.038)]
    skin.sweep(arm_path(forearm),lambda a,v:blend(tan,peach,.14+.85*sin(pi*.85*v)),14,10)
    palm=arm(1.009,2.09,.07)
    skin.ball(palm,(.141,.157,.089),lambda x,y,z:blend(peach,rose,.11+.17*y+.18*z),18,11,-s*.41)
    # The thumb follows a lower arc. Rounded tips are part of each finger profile.
    fingers=[((.929,2.079,.074),(.842,2.10,.124),(.783,2.143,.149),.052),
             ((.924,2.147,.071),(.909,2.266,.082),(.884,2.350,.109),.042),
             ((.992,2.178,.064),(1.015,2.295,.073),(1.045,2.405,.097),.043),
             ((1.061,2.16,.064),(1.135,2.262,.073),(1.196,2.323,.112),.040),
             ((1.103,2.106,.068),(1.19,2.168,.078),(1.259,2.188,.099),.036)]
    for start,knee,end,r in fingers:
        p=Vector(start)
        q=Vector(knee)
        e=Vector(end)
        d=(e-q).normalized()
        finger=[(*p,r*1.12,r),(*q,r,r*.95),(*e,r*.92,r*.93),(*(e+d*r*.62),r*.62,r*.67),(*(e+d*r*.87),0,0)]
        skin.sweep(arm_path(finger),lambda a,v:blend(peach,rose,.48*v**1.4),10,9)

# Knotted red silk neckerchief.
skin.ball((0,1.548,-.014),(.242,.217,.222),tan,20,11)
cloth.lathe([(1.397,.25,.253,.01,0),(1.438,.326,.308,.012,0),(1.502,.323,.309,.011,0),
             (1.545,.308,.29,.011,0),(1.567,.248,.211,.012,0)],
            lambda a,v:blend(garnet,scarlet,.22+.77*sin(pi*v)**.73),24,12,
            lambda a,v,p:(p[0],p[1]-.041*cos(a),p[2]+.022*cos(a*4)))
for s in [-1,1]:
    sash=[]
    for i in range(7):
        u=i/6
        x=s*(.02+.095*u)
        y=1.418-u*(.177+s*.03)
        sash.append((x,y,torsofront(x,y)+.056+.016*sin(5*u),.054*(1-u**4)+.002,.025*(1-u*u)))
    cloth.sweep(sash,lambda a,v:blend(garnet,scarlet,.3+.57*cos(a)**2),10,13)
cloth.ball((0,1.418,.371),(.086,.082,.069),stripe,18,9,.16)

# A broad pear-shaped face. Reddish blush and socket shadows are baked into vertex colours.
cy=1.963
ry=.464
cz=.045
def head_profile(h):
    f=sqrt(max(0,1-h*h))
    return .491*f*(1-.155*h),.417*f*(1-.045*h)
def head_front(x,y):
    rx,rz=head_profile((y-cy)/ry)
    return cz+rz*sqrt(max(0,1-(x/max(.001,rx))**2))
def head(u,v):
    h=sin(pi*(v-.5))
    a=2*pi*u
    rx,rz=head_profile(h)
    x=rx*sin(a)
    z=cz+rz*cos(a)
    y=cy+h*ry
    blush=exp(-((abs(x)-.292)/.14)**2-((y-1.924)/.118)**2)*clamp((z-.13)*5)
    eye=exp(-((abs(x)-.164)/.145)**2-((y-2.111)/.136)**2)*clamp((z-.13)*5)
    c=blend(peach,(220,122,72),.38*h*h+.23*(1-cos(a)))
    c=blend(c,rose,.81*blush)
    c=blend(c,(165,68,42),.7*eye)
    return (x,y,z),c
skin.grid(64,32,head)
for s in [-1,1]:
    # Ears with helix and flushed inner ear.
    skin.ball((s*.489,1.995,.041),(.115,.139,.083),lambda x,y,z:blend(peach,rose,.38+.24*x*s),19,12,-s*.29)
    skin.ball((s*.516,1.995,.108),(.058,.081,.016),(200,88,57),14,8,-s*.27)
    skin.ball((s*.497,1.969,.123),(.036,.043,.016),(246,141,91),12,8,-s*.27)

# Sideburns and a scalloped ring of hair.
hair.ball((0,2.107,-.072),(.49,.347,.407),coffee,24,16)
for i in range(11):
    a=pi*.397+i*(pi*1.206)/10
    x=.415*sin(a)
    z=.35*cos(a)-.003
    y=2.104+.034*cos(a*2.15)
    hair.ball((x,y,z),(.101,.173,.117),lambda x,y,z:blend((31,19,27),(87,39,28),.4+.18*y+.28*z),13,8,.24*sin(a))

# An open mouth over the curved jaw, with lower lip, tongue and visible front teeth.
def jaw(u,v):
    a=2*pi*v
    x=.155*u*cos(a)
    y=1.782+.115*u*sin(a)-.024*(x/.155)**2
    raise_z=.012+.016*exp(-((u-.94)/.06)**2)
    c=blend((47,11,26),(103,18,32),u**2)
    c=blend(c,(194,68,49),clamp((u-.82)*11.))
    c=blend(c,(249,140,92),clamp((u-.9)*10.))
    return (x,y,head_front(x,y)+raise_z),c
skin.grid(13,42,jaw)
def tongue(u,v):
    a=2*pi*v
    x=.084*u*cos(a)
    y=1.716+.031*u*sin(a)
    return (x,y,head_front(x,y)+.022+.006*(1-u)),blend((226,61,67),(248,109,100),.5+.5*sin(a))
skin.grid(4,24,tongue)
for s in [-1,1]:
    glass.ball((s*.044,1.854,.473),(.05,.05,.019),cream,14,8,s*.096)
# Wide eyes, green irises, a single warm highlight and thick worried eyebrows.
for s in [-1,1]:
    x=s*.17
    y=2.089+.006*s
    z=head_front(x,y)+.002
    # Blend the orbital rim into the cheeks with a thin darker crease.
    rings=[(.944,.033,(137,63,39)),(.972,.027,(185,82,50)),(1.,.023,(236,134,87)),
           (1.038,.013,(254,171,105)),(1.09,-.013,(245,147,89)),(1.13,-.058,(222,114,69)),(1.052,-.127,(199,104,64))]
    def lids(u,v):
        a=2*pi*v
        r,depth,c=rings[round(u*(len(rings)-1))]
        return (x+.133*r*cos(a),y+.136*r*sin(a),z+depth),shade(c,.935+.068*cos(a))
    skin.grid(len(rings)-1,36,lids)
    glass.ball((x,y,z),(.133,.136,.092),lambda x,y,z:blend((233,217,191),cream,.74+.21*y),32,18)
    eye_x=x-s*.031
    iris=[(0,(10,12,20)),(.48,(11,15,20)),(.62,(6,12,22)),(.65,(18,53,57)),(.78,(46,129,119)),(.93,(28,85,79)),(1,(18,28,34))]
    def pupil(u,v):
        a=2*pi*v
        r,c=iris[round(u*(len(iris)-1))]
        px=eye_x+.067*r*cos(a)
        py=y-.029+.071*r*sin(a)
        pz=z+.092*sqrt(max(0,1-((px-x)/.133)**2-((py-y)/.136)**2))+.004+.005*(1-r*r)
        return (px,py,pz),shade(c,1.-.24*sin(a))
    glass.grid(len(iris)-1,28,pupil)
    glass.ball((eye_x+.016,y-.007,z+.099),(.013,.013,.009),(255,255,255),10,6)
    brow=[(.04,2.151,.489,0,0),(.068,2.174,.491,.045,.041),(.144,2.204,.478,.049,.045),
          (.222,2.234,.426,.041,.037),(.302,2.247,.368,.035,.031),(.361,2.207,.292,.023,.021),(.383,2.175,.257,0,0)]
    hair.sweep([(s*px,py+.012*s,pz,r,q) for px,py,pz,r,q in brow],lambda a,v:shade(coffee,1+.18*cos(a*4+v)),13,20)

# Large handlebar moustache with jaunty curled tips.
for s in [-1,1]:
    whiskers=[(.004,1.93,.495,.036,.042),(.073,1.89,.51,.078,.079),(.157,1.851,.484,.077,.068),(.236,1.832,.447,.062,.058),
              (.317,1.832,.427,.05,.047),(.39,1.87,.404,.036,.034),(.422,1.93,.384,.021,.023),(.409,1.984,.37,.011,.012),
              (.381,1.994,.372,0,0)]
    hair.sweep([(s*x,y,z,r,q) for x,y,z,r,q in whiskers],
               lambda a,v:shade(blend((34,18,22),(83,39,23),.45*v+.21*cos(a)),1+.18*sin(7*a+3*v)),18,26)
skin.ball((0,2.051,.469),(.072,.14,.076),peach,17,10)
for s in [-1,1]:
    skin.ball((s*.104,1.966,.535),(.069,.054,.064),lambda x,y,z:blend(rose,peach,.4+.17*y),15,8)
skin.ball((0,1.986,.56),(.151,.117,.141),lambda x,y,z:blend(peach,(246,105,75),.31+.53*z-.12*y),28,16)

# Fluted toque. Alternating folds catch key light along the undulating crown.
band=[(2.275,.374,.318,.027,0),(2.28,.419,.368,.027,0),(2.301,.428,.372,.027,0),
      (2.316,.425,.371,.027,-.001),(2.42,.435,.373,.022,-.012),(2.44,.456,.398,.021,-.014),
      (2.466,.458,.398,.021,-.014),(2.48,.434,.386,.021,-.014)]
def tilt(a,v,p): return p[0],p[1]+.047*p[0],p[2]
def band_color(a,v):
    d=.9-.34*exp(-((v-.4)/.079)**2)-.51*exp(-((v-.709)/.061)**2)
    return blend((151,156,174),porcelain,d)
cloth.lathe(band,band_color,44,21,tilt)
hat=[(2.394,.344,.302,.018,-.014),(2.466,.455,.396,.014,-.019),(2.515,.548,.45,.0,-.036),
     (2.615,.603,.488,-.013,-.045),(2.748,.581,.472,-.021,-.058),(2.869,.515,.42,-.025,-.066),
     (2.938,.391,.318,-.026,-.086),(2.983,.208,.168,-.025,-.092),(2.991,.0,.0,-.021,-.089)]
def folds(a,v):
    return (.5+.5*cos(10*a+1.16*v+.39*sin(a*3)))**.47
def puff(a,v,p):
    x,y,z=p
    f=folds(a,v)-.6
    offset=.139*(sin(pi*v)**.8)*f
    return x+sin(a)*offset,y+.047*x+v*.076*f*sin(pi*v),z+cos(a)*offset
def canvas(a,v):
    return blend((151,157,178),(255,254,248),.44+.51*folds(a,v)+.06*v)
cloth.lathe(hat,canvas,96,22,puff)
# Fin & Son medallion. This echoes the lantern crest in the restaurant.
teal=(16,49,59)
def crest(u,v):
    a=2*pi*v
    rings=[(0,.426,teal),(.87,.424,teal),(.89,.424,gold),(.97,.423,gold),(1,.419,teal),(.99,.395,teal)]
    r,z,c=rings[round(u*(len(rings)-1))]
    return (r*.089*cos(a),2.371+r*.089*sin(a),z),c
cloth.grid(5,40,crest)
brass.ball((-.011,2.371,.426),(.049,.032,.006),gold,20,10)
def badge_tail(u,v):
    return (.022+.038*u,2.371+.025*(2*v-1)*u,.427),gold
brass.grid(2,2,badge_tail)
cloth.ball((-.039,2.377,.431),(.0055,.0055,.003),teal,9,5)
gill=[]
for j in range(7):
    a=-.9+1.8*j/6
    gill.append((-.043+.027*cos(a),2.372+.027*sin(a),.432,.0024,.0018))
cloth.sweep(gill,teal,6,6)
for b in [skin,cloth,hair,glass,brass]: b.commit()
out=ROOT/'public/models/chef.glb'
bpy.ops.export_scene.gltf(filepath=str(out),export_format='GLB',export_animations=False,export_vertex_color='MATERIAL',export_yup=True)
print('Wrote',out,out.stat().st_size,'bytes')

# Artist's preview lighting for the editable .blend file.
world=bpy.data.worlds.new('Studio')
if not world.use_nodes: world.use_nodes=True
world.node_tree.nodes.get('Background').inputs['Color'].default_value=(.12,.22,.31,1.)
world.node_tree.nodes.get('Background').inputs['Strength'].default_value=.6
scene.world=world
def aim(obj):
    obj.rotation_euler=(Vector((0,0,1.52))-obj.location).to_track_quat('-Z','Y').to_euler()
def area(name,p,power,col):
    bpy.ops.object.light_add(type='AREA',location=p)
    l=bpy.context.object
    l.name=name
    l.data.energy=power
    l.data.shape='DISK'
    l.data.size=4
    l.data.color=col
    aim(l)
area('Daylight',(3,-4,6),470,(1,.82,.64))
area('Bounce',(-4,-3,3),210,(.6,.82,1.))
area('Rim',(-1,3,5),390,(1,.92,.7))
bpy.ops.object.camera_add(location=(1.2,-4.5,2.1))
cam=scene.camera=bpy.context.object
cam.data.type='ORTHO'
cam.data.ortho_scale=3.35
aim(cam)
scene.render.engine='CYCLES'
scene.cycles.samples=9
scene.cycles.use_denoising=True
scene.render.resolution_percentage=100
scene.render.resolution_x=760
scene.render.resolution_y=860
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'art/chef.blend'))
if 'studio' in sys.argv:
    scene.render.filepath=str(TMP/'front.png')
    bpy.ops.render.render(write_still=True)
