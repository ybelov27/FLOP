"""Build Finn from scratch in Blender 5.x. Run with:
blender --background --factory-startup --python art/fish.py [-- studio]

All exported vertices share a single model-space origin for cheap fin animation.
Blender's +Y forward is -Z in the exported glTF.
"""
from math import sin, cos, pi, sqrt, exp, acos
from pathlib import Path
import sys, tempfile, os
import bpy
import numpy as np
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
TMP = Path(tempfile.gettempdir()) / "finn3d"
TMP.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
v3 = Vector
sys.dont_write_bytecode=True
sys.path.insert(0,str(ROOT/'art'))
from fish_mesh import Batch,cap,axis_frame,clamp,coords,export,material,mix,smooth,texture

def bake_scales():
    u,v = coords(768,768)
    z = -0.94 + u*1.39
    a = np.pi*2*v
    h = np.cos(a)
    lateral = np.abs(np.sin(a))
    # A hot vermilion crown fading through saturated tangerine to a creamy belly.
    skin = mix([255,154,28],[242,60,14],smooth(-.38,.77,h))
    skin = mix(skin,[174,27,21],smooth(.62,1.,h)*.45)
    blush = np.exp(-(((z+.7)/.205)**2+((h+.19)/.35)**2))
    skin = mix(skin,[255,77,45],blush*.65)
    skin = mix(skin,[255,213,116],smooth(-.28,-.78,h)*.90)
    wave = .042*np.sin(15*z) + .022*np.cos(28*z) + .011*np.sin(67*z+.9*a)
    ivory = smooth(-.60,-.85,h+wave+.23*smooth(.2,.4,z))
    skin = mix(skin, [255,241,196], ivory)
    # Natural pale patches and the white blaze on Finn's forehead.
    cap = (h-.84 + .035*np.sin(13*z) + .01*np.sin(41*z)) / .20
    blaze = smooth(-.39,-.47,z)*smooth(.0,.75,cap)
    skin = mix(skin,[255,233,157],blaze*.9)
    # Each row is offset by a half-scale. The downstream edge of a scale
    # overlaps the next one. The hand-painted rim also drives normal height.
    row = v*34 + .18*np.sin(z*7)*np.sin(a)
    r = np.floor(row)
    rr = (row-r-.5)*2
    curve = np.sqrt(1-.77*rr*rr)
    col = (z+.5)*12.8 + .53*z*z + .5*(r%2) + .36*h*h
    n = np.floor(col-.56*curve)
    f = (col-.56*curve)-n
    id_ = np.sin(n*123.77+r*523.328)*.47 + np.sin(r*36.317 + n*299.02)*.53
    outline = np.exp(-((f-.065)/.06)**2)
    glint = np.exp(-((f-.913)/.074)**2)*(.45+.55*curve)
    mask = smooth(-.445,-.33,z+.13*h*h-.065*h) * smooth(.415,.30,z)
    mask *= smooth(.0,.62,lateral) * (1.-.6*ivory)
    skin += np.expand_dims(mask*(8*id_+12*(f-.5)+5*(curve-.88)),2)*[.5,1.,.42]
    skin = mix(skin, [105,21,20], mask*outline*.24)
    skin = mix(skin, [255,233,99], mask*glint*(.19+.07*id_))
    fleck = np.exp(-((f-.805)/.065)**2 - ((rr+.08+.23*id_)/.21)**2)
    skin = mix(skin,[255,252,216],mask*fleck*smooth(-.10,.78,id_)*.59)
    # Curved gill seam, a contrasting lip, and a little cluster of beauty spots.
    g = z+.458+.22*((h+.07)**2)-.023*h
    gm = smooth(.51,.15,h)*smooth(-.63,-.29,h)
    skin = mix(skin,[139,32,20],.57*gm*np.exp(-((g-.002)/.011)**2))
    skin = mix(skin,[255,221,111],.6*gm*np.exp(-((g+.019)/.013)**2))
    for x,y,s in [(-.711,-.35,.013),(-.64,-.29,.011),(-.656,-.404,.006),(-.590,-.343,.007),(-.570,-.286,.017),(-.541,-.18,.008)]:
        f = np.hypot(z-x,(h-y)*.306)
        skin = mix(skin,[255,224,126],.88*smooth(s,s-.003,f))
    # Tapered nostril dimples, painted directly on the snout.
    snout = (h-.45)*.14
    dot = np.hypot((z+.884)*1.35,snout)
    spot = smooth(.014,.006,dot)
    skin = mix(skin,[255,185,76],.64*smooth(.019,.010,dot))
    skin = mix(skin,[91,21,11],spot*.94)
    # Same height field in both the colour and tangent channels.
    height = mask * (.88*f - .22*outline + .18*glint + .28*curve)
    height -= .63*spot
    height += .32*np.exp(-((g+.025)/.025)**2)*gm
    dy,dx = np.gradient(height)
    nx,ny = -dx*.67,-dy*.63
    ns = np.sqrt(nx*nx + ny*ny + 1)
    normal = np.stack([nx/ns,ny/ns,1./ns],axis=2)
    rough = .337 + mask*(.075*outline-.07*glint-.048*f) + .045*ivory
    metal = .085 + mask*(.10*f+.085*glint)
    orm = np.stack([np.ones_like(metal),rough,metal],axis=2)
    return (texture("Finn's scales",skin),texture("Scale relief",127.5*(normal[::2,::2,:]+1),False),
            texture("Scale luster",255*orm[::3,::3,:],False))

def bake_fins():
    # U runs from root to fringe, V along the rays of each fin.
    u,v = coords(192,384)
    ray = 13*v
    veins = np.cos(ray*2*np.pi)
    groove = np.exp(-((1-veins)/.22)**2)
    fork = np.exp(-((1-np.cos(ray*4*np.pi))/.12)**2)
    fringe = u + .02*np.sin(6*np.pi*v) + .009*veins
    c = mix([255,182,43],[236,55,21],smooth(.04,.83,u))
    c = mix(c,[173,13,34], (.15+.34*np.sin(np.pi*v)**2)*smooth(.13,.78,u))
    c = mix(c,[255,192,75],.32*groove + fork*smooth(.4,.75,u)*.16)
    c += (9*veins)[:,:,None]
    side = (np.abs(v-.5)*2)
    c = mix(c,[255,163,42],smooth(.72,.99,side)*.6)
    c = mix(c,[255,224,156],np.maximum(smooth(.90,1.01,fringe),smooth(.955,1.,side))*.94)
    return texture('Silk rays',c)

skin, relief, orm = bake_scales()
main = Batch('Finn | scales',material('Sunset enamel',.325,.115,skin,relief,orm),True)
face = Batch('Finn | face',material('Tangerine',.36,.035))
eyes = Batch('Finn | eyes',material('Deep petrol',.19,.045))
spark = Batch('Finn | catchlights',material('Pearl',.2,.02,emissive=1.4))
silk = material('Coral voile',.343,.075,bake_fins(),alpha=.942)
crest = Batch('Finn | crest',silk,True)
left = Batch('Finn | port fins',silk,True)
right = Batch('Finn | starboard fins',silk,True)

# A rounded forehead with an egg-shaped body and a tapering caudal peduncle.
def shape(z):
    u=clamp((z+.94)/1.39)
    r=sqrt(1-(1-u)**4)*(1-.83*u**3.3)*(.74+.30*sin(pi*u)-.28*u*u)
    r*=sqrt(max(0,1-clamp((u-.952)/.048)**2))
    w=r*.354
    h=r*.39
    baseline=-.025 + .048*sin(u*pi) + .039*u
    return w,h,baseline
def body(u,v):
    z=-.94+1.39*u
    w,h,base=shape(z)
    t=2*pi*v
    return (w*sin(t)*(1-.053*cos(t)),base+h*cos(t),z),(u,v)

main.surface(64,52,body)
for k in [-1,1]:
    origin=v3((k*.184,.085,-.683))
    d,h,up=axis_frame((k*.765,.109,-.748))
    R=.151
    # A small profiled ridge completely surrounds each eye.
    ring=[(.131,.071,(179,42,9)),(.14,.065,(255,178,53)),(.151,.046,(252,103,16)),(.161,.014,(246,78,9)),(.168,-.027,(238,72,14)),(.13,-.105,(216,48,9))]
    def eyelid(u,v):
        phi=2*pi*v
        r,depth,c=ring[round(u*(len(ring)-1))]
        upper=max(0,sin(phi))
        color=(c[0],c[1]+30*(1-upper),c[2]+6)
        return origin+(h*cos(phi)+up*sin(phi))*r+d*(depth+upper*.011),color
    face.surface(len(ring)-1,44,eyelid)
    # Slight binocular tilt. Teal sunburst irises edge a dark, round pupil.
    front,across,vertical=axis_frame((k*.584,.085,-.873))
    hues=[
        (0,(1,4,15)),(.25,(1,4,15)),(.50,(3,7,19)),(.545,(4,11,25)),
        (.552,(16,43,54)),(.57,(22,96,110)),(.626,(32,169,181)),
        (.68,(17,125,149)),(.728,(7,65,97)),(.75,(8,27,50)),(.78,(19,30,39)),(.802,(46,29,18)),
        (.812,(235,224,201)),(.91,(255,251,236)),(1.02,(255,250,229)),(1.12,(255,246,216)),
        (1.22,(250,239,208)),(1.32,(246,224,197)),(1.42,(236,211,183)),(1.53,(233,204,179)),
        (1.68,(232,201,176))]
    def iris(u,v):
        phi=2*pi*v
        theta,c=hues[round(u*(len(hues)-1))]
        strength=1+(sin(phi*19)+sin(phi*47))*.09-.52*sin(phi) if theta<.81 else 1
        return origin+(R+.0009)*(front*cos(theta) + (across*cos(phi)+vertical*sin(phi))*sin(theta)),tuple(min(255,x*strength) for x in c)
    eyes.surface(len(hues)-1,64,iris)
    for px,py,r in [(.239,.286,.020),(-.238,-.217,.009)]:
        n=(front+across*px+vertical*py).normalized()
        cap(spark,origin+n*(R-.0015),n,r,(255,255,255),nu=7,nv=14)
# Sculpt a puckered mouth as a section from the throat to the outer lip.
lip=[(0,-.025,(31,7,20)),(.45,-.025,(39,8,25)),(.58,-.036,(65,8,21)),
     (.63,-.045,(135,28,31)),(.7,-.053,(255,125,83)),(.84,-.054,(255,156,86)),
     (.98,-.043,(240,103,55)),(1.06,-.027,(244,103,42)),(1.1,-.006,(249,103,34)),
     (1.15,.036,(255,127,41)),(1.1,.08,(248,151,35))]
def mouth(u,v):
    r,d,c=lip[round(u*(len(lip)-1))]
    theta=2*pi*v
    x=.083*r*cos(theta)
    y=-.056+.062*r*sin(theta)+.009*r*cos(theta)**2
    z=-.94+d+.026*(r*cos(theta))**2
    return (x,y,z),c
face.surface(len(lip)-1,36,mouth,True)

# A double veil tail, ruffled crest, and paired side fins.
for k,batch in [(-1,left),(1,right)]:
    def caudal(u,v):
        a=2*v-1
        spread=.067+.334*u
        tips=1.-.34*exp(-a*a*7)-.14*a**8
        wavy=.009*sin(26*pi*v)*u
        x=k*(.013+.173*u**1.55+.034*sin(v*5.8+u*2.9)*u+wavy*u)
        y=.04+spread*a*(1.+u*.15*(.95-1.32*a**10))+.023*sin(5*u+v*3)*u+.013*sin(5*u+v*3)*u*u
        z=.318 + u*(.706*tips+.008*sin(8*pi*v)-.026*(1-a*a))
        return (x,y,z),(u,v)
    batch.surface(12,65,caudal,flip=k>0)
    def pectoral(u,v):
        a=v*2-1
        frill=.004*cos(26*pi*v)*u
        tip=1.-.25*a*a-.31*a**6+.07*a+.009*sin(v*8*pi)
        x=k*(.23+.163*(u**.85)+.019*sin(5*u+v*2)*u+frill)
        y=-.064+.061*a + u*(-.067+.095*a+.04*a*a-.024*a**9)+.031*sin(v*3.3+u*pi)
        z=-.446+.031*a+u*(.387*tip+.038)
        return (x,y,z),(u,v)
    batch.surface(10,52,pectoral,flip=k>0)
    def pelvic(u,v):
        a=2*v-1
        x=k*(.067+u*(.132+.031*a) + .004*cos(26*pi*v)*u)
        y=-.205+.027*a-u*(.098-.088*a+.024*sin(v*pi)+.02*a**9)
        z=-.234+u*(.36-.109*a*a-.10*a**8+.067*a)
        return (x,y,z),(u,v)
    batch.surface(8,39,pelvic,flip=k>0)
def dorsal(u,v):
    z0=-.48+.74*v
    w,h,b=shape(z0)
    height=.029+.216*sin(v*pi)**.87+.045*sin(5.2*v)
    x=u*(.018*sin(4*v)+.007*cos(26*pi*v))
    y=b+h-.047 + u*height
    z=z0+(.183-.125*v)*u*sin(pi*v)**.52
    return (x,y,z),(u,1-v)
crest.surface(11,65,dorsal)
for batch in (main,face,eyes,spark,left,right,crest): batch.commit()

export('fish',TMP)
