"""FLOP — herring gull. Run in Blender's factory background mode.
The bird looks along +X. The two wings turn around their root in Three.js.
"""
from pathlib import Path
import bpy, sys, tempfile
from math import pi, sin, cos, sqrt, exp
import numpy as np
from mathutils import Vector
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent))
from fish_mesh import Batch,material,export
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
porcelain=(245,244,233)
ash=(146,158,167)
tip=(38,41,46)
beak=(247,174,50)
feather=material('Winter plumage',.62)
g=Batch('Gull',feather)
def tint(rgb,k):
    return tuple(min(255,c*k) for c in rgb)
def loft(batch,profile,palette,points=24):
    def section(u,v):
        a=pi*2*v
        x,y,z,ry,rz=[np.interp(u*(len(profile)-1),range(len(profile)),p) for p in zip(*profile)]
        p=(x,y+ry*cos(a),z+rz*sin(a))
        return p,palette(u,cos(a),sin(a)) if callable(palette) else palette
    batch.surface(len(profile)-1,points,section,True)
def egg(batch,center,radii,c,nu=12,nv=16):
    x,y,z=center;X,Y,Z=radii
    loft(batch,[(x-X*cos(pi*i/nu),y,z,Y*sin(pi*i/nu),Z*sin(pi*i/nu)) for i in range(nu+1)],c,nv)
def plumage(u,top,side):
    m=min(1,max(0,(top-.09)*2.8))*min(1,max(0,(.65-u)*9))
    return tint(tuple(a*m+b*(1-m) for a,b in zip(ash,porcelain)),.84+.13*top+.04*u)
loft(g,[(-.8,.068,0,.001,.001),(-.7,.058,0,.07,.098),(-.55,.049,0,.14,.155),(-.34,.034,0,.2,.205),(-.1,.01,0,.238,.235),(.13,.002,0,.24,.222),(.285,.02,0,.21,.196),(.37,.059,0,.161,.166),(.43,.129,0,.138,.141),(.48,.17,0,.102,.112),(.5,.214,0,0,0)],plumage,32)
loft(g,[(.13,.095,0,.05,.1),(.22,.12,0,.145,.153),(.33,.166,0,.146,.149),(.421,.212,0,.147,.147),(.5,.235,0,.162,.148),(.569,.238,0,.149,.139),(.644,.219,0,.105,.099),(.696,.205,0,.054,.069),(.71,.197,0,.01,.008)],lambda u,y,z:tint(porcelain,.87+.1*y+.05*u),24)
loft(g,[(.604,.202,0,.038,.084),(.68,.202,0,.054,.063),(.795,.186,0,.034,.037),(.85,.177,0,.033,.025),(.88,.164,0,.029,.018),(.899,.142,0,0,0)],beak,14)
loft(g,[(.62,.174,0,.024,.068),(.704,.157,0,.024,.056),(.817,.141,0,.023,.033),(.85,.139,0,.021,.018),(.89,.142,0,.001,.001)],(220,125,26),12)
for sign in (-1,1):
    egg(g,(.82,.14,.027*sign),(.024,.016,.006),(203,55,27))
    egg(g,(.72,.207,.052*sign),(.017,.006,.006),(114,65,39))
    egg(g,(.574,.268,.129*sign),(.044,.037,.017),(198,110,56))
    egg(g,(.575,.269,.14*sign),(.033,.031,.012),(243,213,133))
    egg(g,(.581,.269,.15*sign),(.021,.022,.007),(20,19,18))
    egg(g,(.588,.279,.158*sign),(.006,.006,.003),(255,255,250),6,8)
    loft(g,[(-.578,-.118,.113*sign,.001,.001),(-.536,-.12,.111*sign,.019,.044),(-.452,-.129,.105*sign,.015,.018),(-.243,-.167,.082*sign,.025,.015),(-.123,-.176,.06*sign,.036,.034)],(226,152,98),8)
for i in range(-5,6):
    length=.44-.003*i*i
    loft(g,[(-.58-length,.11,.055*i,.001,.001),(-.549-length,.108,.054*i,.011,.043),(-.72,.079,.037*i,.019,.049),(-.49,.042,.015*i,.009,.033)],tint(porcelain,.86+i*.009),10)
g.commit()
for sign in [-1,1]:
    w=Batch('WingR' if sign>0 else 'WingL',feather)
    def section(u,v):
        shape=[(.27,-.42,.04,.077),(.21,-.52,.1,.073),(.14,-.585,.16,.062),(.095,-.61,.215,.055),(.113,-.55,.269,.045),(.168,-.41,.302,.038),(.178,-.315,.315,.031),(.148,-.245,.3,.026),(.062,-.295,.274,.021),(-.09,-.33,.245,.017),(-.21,-.36,.224,.014),(-.355,-.413,.19,.012),(-.48,-.49,.145,.003)]
        front,back,up,thick=[np.interp(u*12,range(13),p) for p in zip(*shape)]
        a=v*2*pi
        chord=(1+cos(a))*.5
        color=ash if sin(a)>0 else (220,222,218)
        if u>.74:color=tip
        return (back+(front-back)*chord,up+thick*sin(a)+.061*sin(chord*pi)*(1-u),sign*(.11+u*1.52)),tint(color,.89+.095*chord)
    w.surface(24,18,section,sign>0)
    for j in range(21):
        t=j/20
        start=Vector((.039-t*.12,.079+.202*sin(t*2.08),sign*(.23+t*1.08)))
        end=Vector((-.64+.24*t-.24*max(0,t-.65)*3,.002+.159*sin(t*2.42),sign*(.29+t*1.44)))
        def flight(u,v):
            a=v*pi*2
            d=start.lerp(end,u)
            r=sin(u*pi)**.55
            d.z+=sign*r*.083*cos(a)
            d.y+=r*(.011*sin(a)+.019)
            if j>13:
                color=porcelain if u>.885 and (j==19 or j==20 or u>.945) else tip
            else:color=porcelain if u>.75 else ash
            return d,tint(color,.88+.12*sin(a))
        w.surface(10,8,flight,sign>0)
    w.commit()
for obj in bpy.context.scene.objects:
    import bmesh
    bm=bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces[:])
    bm.to_mesh(obj.data); bm.free()
export('herring_gull',Path(tempfile.gettempdir()))
