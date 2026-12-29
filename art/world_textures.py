"""Build the tiling kitchen surfaces. Python, NumPy and Pillow only.

Every texture uses its own deterministic random stream. Keep the normals and
roughness separate so both WebGL and Blender can use the same PBR material.
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parents[1] / 'public' / 'models' / 'world'
OUT.mkdir(exist_ok=True, parents=True)


def byte(a):
    return np.clip(a, 0, 255).astype(np.uint8)


def smooth(lo, hi, x):
    t = np.clip((x-lo)/(hi-lo), 0, 1)
    return t*t*(3-2*t)


class Surface:
    def __init__(self, size, seed):
        self.size = size
        self.rng = np.random.default_rng(seed)
        y, x = np.indices((size, size), dtype='f')
        self.u, self.v = (x+.5)/size, (y+.5)/size

    def noise(self, cols, rows=None, u=None, v=None):
        rows = rows or cols
        x, y = (self.u if u is None else u)*cols, (self.v if v is None else v)*rows
        i, j = np.floor(x).astype('i'), np.floor(y).astype('i')
        fx, fy = smooth(0, 1, x-i), smooth(0, 1, y-j)
        field = self.rng.standard_normal((rows, cols), dtype='f')
        a = field[j % rows, i % cols]*(1-fx) + field[j % rows, (i+1) % cols]*fx
        b = field[(j+1) % rows, i % cols]*(1-fx) + field[(j+1) % rows, (i+1) % cols]*fx
        return (a*(1-fy)+b*fy)*1.35

    def random(self):
        return self.rng.standard_normal(self.u.shape, dtype='f')

    def marks(self, n, rings=False):
        s = self.size
        im = Image.new('L', (s, s))
        d = ImageDraw.Draw(im)
        for _ in range(n):
            x, y = self.rng.uniform(0, s, 2)
            angle, size = self.rng.uniform(0, np.pi), self.rng.exponential(.04)*s
            dx, dy = np.cos(angle)*size, np.sin(angle)*size
            val = int(self.rng.uniform(38, 204))
            width = max(1, round(self.rng.exponential(.9)))
            for wrap_x in [-s, 0, s]:
                for wrap_y in [-s, 0, s]:
                    q, r = x+wrap_x, y+wrap_y
                    if rings:
                        d.arc((q-size, r-size, q+size, r+size), np.degrees(angle), np.degrees(angle)+87., val, width)
                    else:
                        d.line((q, r, q+dx, r+dy), val, width)
        return np.asarray(im.filter(ImageFilter.GaussianBlur(.65)), dtype='f')/255

    def save(self, name, rgb, height, roughness):
        dx = .5*(np.roll(height, 1, 1)-np.roll(height, -1, 1))
        dy = .5*(np.roll(height, -1, 0)-np.roll(height, 1, 0))
        normal = np.stack([dx, dy, np.ones_like(dx)], axis=2)
        normal /= np.linalg.norm(normal, axis=2, keepdims=True)
        Image.fromarray(byte(normal*127+128)).save(OUT/(name+'-n.webp'), quality=89)
        Image.fromarray(byte(np.stack(rgb, axis=2))).save(OUT/(name+'.webp'), quality=89)
        Image.fromarray(byte(roughness*255)).resize((self.size//2, self.size//2), Image.Resampling.LANCZOS).save(OUT/(name+'-r.webp'), quality=84)
        print(name, 'ready', flush=True)


def alloy():
    a = Surface(1024, 103)
    grains = .6*a.noise(6, 768)+.24*a.noise(31, 498)+.28*a.random()
    smears = a.noise(5, 8)*.54 + a.noise(15, 28)*.23 + a.noise(72, 42)*.16
    brush = a.noise(4, 198)
    scars = a.marks(1580)
    water = a.marks(210, True)
    oxide = np.maximum(0, a.noise(54)-1.38)*.22
    l = 201 + 9*grains + 4*smears + 4*brush - 31*scars - 12*water - 16*oxide
    rough = .32+.064*grains+.054*smears+.026*brush+.23*scars+.18*water+.27*oxide
    height = .104*grains+.041*brush-.55*scars-.078*water-.33*oxide
    a.save('alloy', (l*.981, l, l*1.013), height, rough)


def tile(floor):
    a = Surface(1024, 501 if floor else 432)
    cols, rows = (7, 7) if floor else (5, 10)
    grime = a.noise(8)*.62+a.noise(21)*.31+a.noise(60)*.17+a.noise(153)*.13
    grain = a.random()
    chips = np.maximum(0, a.noise(211)+.17*grain-1.13)**1.3
    wear = a.marks(1386 if floor else 396)
    rings = a.marks(82, True)
    y = a.v*rows
    x = a.u*cols+((np.floor(y) % 2)*.5 if not floor else 0)
    offsets = (np.floor(y).astype('i') % rows, np.floor(x).astype('i') % cols)
    def cell():
        return a.rng.normal(0., 1., (rows, cols))[offsets]
    width = np.minimum(x % 1, 1-x % 1)*a.size/cols
    height = np.minimum(y % 1, 1-y % 1)*a.size/rows
    border = np.minimum(width, height)-.43*chips-.18*grime-.17*grain-.23*cell()
    grout = 1-smooth(.61, 2.36, border)
    glaze = smooth(.01, 4.78 if floor else 5.42, border)
    cavity = (1-glaze)*(.71+a.noise(48)*.11)
    patina = np.abs(cell()*.16+grime*.26)
    if floor:
        stone = 11*a.noise(3)+5*a.noise(33)+3*a.noise(168)+5*grain
        aggregate = np.maximum(0, a.noise(301)-1.09)
        veins = np.maximum(0, a.noise(14, 72)+a.noise(47)*.24-1.43)
        l = 114 + cell()*8 + stone + veins*7 + aggregate*15 - 17*chips - 19*wear - 13*rings - 5*patina
        chroma = cell()*2 + grime*1.6
        rough = .49 + .065*cell()+.131*grime+.025*grain+.27*wear+.18*rings+.074*chips
        raised = .075*grain+.13*aggregate-.24*chips-.76*wear+.12*veins+stone*.017
        rgb = [l*1.05+chroma, l, l*.94-chroma]
    else:
        bumps = .39*a.noise(26)+.13*a.noise(83)+.05*a.noise(246)
        l = 202 + 7*cell() + 3*grime + bumps*5 + 2*grain - 6*chips - 24*wear - 12*patina
        rough = .21 + .027*cell()+.065*grime+.033*grain+.216*wear+.12*rings+.039*chips
        raised = bumps-.31*wear-.075*chips+.042*grain
        chroma = cell()*3 + grime*1.4
        rgb = [l*1.02+chroma, l, l*.92-chroma]
    rgb = [(channel*(1-grout)+(54+grain*11+grime*14)*grout)*(1-.44*cavity) for channel in rgb]
    raised += 2.86*glaze + (.19*grain+grime*.47)*grout
    a.save('quarry' if floor else 'glaze', rgb, raised, rough*(1-grout)+grout*.88)


def timber():
    a = Surface(1024, 803)
    u,v = a.u, a.v
    b = v+.026*a.noise(3, 6)+.004*a.noise(11, 18)+.00082*a.noise(26, 75)
    fine = a.noise(8, 314, u, b)
    porous = a.noise(41, 372, u, b)
    curl = .25*a.noise(4, 7, u, b)+.039*a.noise(22, 35, u, b)
    ripples = (.5+.5*np.cos(np.pi*2*(b*55+curl)))**6
    broad = a.noise(3, 16, u, b)
    streaks = a.noise(4, 172, u, b)
    grain = a.random()
    scars = a.marks(238)
    l = 137+16*broad+6*fine+6*porous+8*streaks-22*ripples+3.4*grain+33*scars
    height = .057*grain+.042*fine+.056*porous-.173*ripples-.6*scars
    rough = .432+.055*porous+.036*broad+.03*grain+.12*ripples+.31*scars
    a.save('walnut', (l, .62*l+5, .39*l+3), height, rough)




def plaster():
    a = Surface(768, 713)
    grain = a.random()
    wet = np.maximum(0, a.noise(9, 4)+.3*a.noise(36, 9)-.63)
    speckle = a.noise(270)
    flakes = np.maximum(0, a.noise(39)+.36*speckle+.24*grain-1.57)
    erosion = a.noise(5)*.69+a.noise(17)*.46+a.noise(71)*.27
    voids = np.clip(erosion+speckle*.26+grain*.16-1.43, 0, 1)
    scars = a.marks(180)
    t = 223 + 7*erosion - 26*voids - 17*flakes - 17*wet - 26*scars + 7*grain + 5*speckle
    raised = .123*grain+.105*speckle-.4*flakes-.97*voids-.89*scars+.21*erosion
    a.save('stucco', (t+6, t, t-9-6*wet), raised, .8+.11*grain+.08*erosion)


def limestone():
    a = Surface(1024, 1638)
    grain = a.random()
    pores = a.noise(348)
    rough = .49*a.noise(44)+.22*a.noise(106)+.16*pores+.11*grain
    streak = .63*a.noise(57, 8)+.19*a.noise(141, 18)+.28*a.noise(15, 5)
    edge = .24*rough+.039*pores
    y = a.v*5+edge*.021
    x = a.u*7 + (np.floor(y) % 2)*.41 + edge*.038
    row, col = np.floor(y).astype('i') % 5, np.floor(x).astype('i') % 7
    def cell():
        return a.rng.normal(0, 1, (5,7))[row,col]
    chip = np.maximum(0, rough-.09)
    dist_x = (np.minimum(x%1,1-x%1)-.022*chip)*1.58
    dist_y = np.minimum(y%1,1-y%1)-.01*chip
    border = np.minimum(dist_x, dist_y) - .006*cell()+.001*grain
    cavity = 1-smooth(-.007,.048,border)
    bevel = smooth(.008,.132,border)
    damp = smooth(.43,.97,a.v+rough*.085+streak*.051)
    mortar = 1-smooth(.002,.019,border)
    oxidation = cell()+.7*streak
    wash = .58*a.noise(3)+.39*a.noise(20)+.31*rough
    l = 182+14*cell()+11*wash+9*streak+14*rough+6*pores+6*grain-13*chip
    l = (l*(1-mortar)+(83+15*rough+12*grain)*mortar)*(1-.45*cavity)
    l *= 1-.56*damp
    moss = np.clip(.61*damp+.08*wash,0,1)
    rgb = (l*1.045+oxidation*4-29*moss,l*.914+6*moss,l*.739-3*oxidation+9*moss)
    h = 2.8*bevel-3.44*cavity+.22*grain+.26*pores+.48*rough-.57*chip
    a.save('ashlar', rgb, h, .79-.29*damp+.06*wash+.08*rough+.07*grain)


def basalt():
    a = Surface(768, 567)
    grain = a.random()
    fine = a.noise(257)
    warp = .016*a.noise(4)+.008*a.noise(11)+.002*a.noise(48)
    u,v = a.u+warp,a.v+warp
    shelves = a.noise(6,31,u,v)
    flows = .6*a.noise(4,5,u,v)+.3*a.noise(14,26,u,v)+.19*a.noise(51,75,u,v)
    splinter = .24*a.noise(78,123,u,v)+.21*fine+.12*grain
    split = np.minimum(np.abs(a.noise(8,4,u,v)),np.abs(a.noise(4,13,u,v)))
    split = np.exp(-np.abs(split+.016*splinter)*49)
    salt = np.clip(np.abs(flows)-.6+.36*splinter,0,1)
    bands = np.tanh(flows*4)*.46+.18*shelves+.33*flows
    specks = np.maximum(0, fine+.11*grain-1.5)
    l = 133+24*bands+9*shelves+21*splinter+7*grain+23*salt+21*specks-67*split
    h = 1.14*bands+.31*shelves+.61*splinter+.157*grain+.41*specks-1.87*split
    a.save('basalt', (l*1.013+7*salt,l,l*.968-6*salt), h, .658+.138*splinter+.09*bands+.11*split)


def saltwood():
    a=Surface(768, 612)
    grain=a.random()
    warp=.021*a.noise(4,5)+.006*a.noise(8,19)
    v=a.v+warp
    fibres=a.noise(7,257,a.u,v)
    streak=a.noise(3,72,a.u,v)
    wood=a.noise(4,19,a.u,v)
    scar=a.marks(441)
    split=np.maximum(0, .68*fibres+.45*streak+.17*grain-.95)
    peel=smooth(.56,1.19,a.noise(6,17)+.28*a.noise(42)+.24*streak+.21*grain)
    l=182+15*fibres+13*streak+11*wood+6*grain-39*scar-39*split-39*peel
    h=.13*fibres+.14*streak+.116*grain-.63*scar-1.06*split-.74*peel
    a.save('weathered',(l+8,l,l-8-14*peel),h,.63+.08*streak+.084*fibres+.094*peel+.091*split)


def linen():
    a=Surface(512, 313)
    weave=np.cos(2*np.pi*a.u*209)*np.cos(2*np.pi*a.v*209)
    thread=.47*weave+.21*a.noise(84,8)+.17*a.noise(3,208)+.09*a.random()
    stains=a.noise(6)+.47*a.noise(29)+.31*a.noise(64)
    dirt=np.clip(stains-.87,0,1.47)
    fold=a.noise(4,21)
    l=218+24*thread+7*stains-24*dirt+4*fold
    a.save('linen',(l+4,l,l-13-8*dirt),.52*thread+.19*fold,.81+.14*thread+.05*stains)


def beach():
    a=Surface(768, 86)
    grain=a.random()
    fine=a.noise(288)
    ripples=np.cos(2*np.pi*(a.v*14+.85*a.noise(3,4)+.17*a.noise(15,8)))
    ash=a.noise(9)+.5*a.noise(28)+.25*a.noise(112)
    chips=np.maximum(0, fine+.21*grain-1.39)
    pebbles=np.maximum(0, a.noise(119)+.19*grain-2)
    l=203+14*grain+9*ash+8*fine+5*ripples-57*pebbles-43*chips
    a.save('dune',(l*1.112,l,l*.817),.31*grain+.26*fine+.54*pebbles+.29*chips+.56*ripples,.85+.083*ash+.13*grain)


if __name__ == '__main__':
    alloy()
    tile(True)
    tile(False)
    timber()
    plaster()
    limestone()
    basalt()
    saltwood()
    linen()
    beach()
