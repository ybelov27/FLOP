"""Rebuild FLOP's procedural prop textures with Python 3, Pillow and NumPy.

Run from any directory. Pixel heights produce tangent-space normals and a
separate roughness channel. The game ships only the compressed WebP tiles.
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parents[1] / 'public' / 'models' / 'props'
OUT.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(1776)
TAU = 2 * np.pi


def unit_grid(size):
    v, u = np.indices((size, size), dtype=np.float32)
    return (u + .5) / size, (v + .5) / size


def noise(u, v, repeat_x, repeat_y=None):
    """Periodic bicubic-equivalent smooth value noise, approximately unit rms."""
    repeat_y = repeat_y or repeat_x
    data = rng.normal(size=(repeat_y, repeat_x)).astype(np.float32)
    x, y = u * repeat_x, v * repeat_y
    ix, iy = np.floor(x).astype(int), np.floor(y).astype(int)
    tx, ty = x - ix, y - iy
    tx, ty = tx * tx * (3 - 2 * tx), ty * ty * (3 - 2 * ty)
    a = data[iy % repeat_y, ix % repeat_x]
    b = data[iy % repeat_y, (ix + 1) % repeat_x]
    c = data[(iy + 1) % repeat_y, ix % repeat_x]
    d = data[(iy + 1) % repeat_y, (ix + 1) % repeat_x]
    return ((a * (1 - tx) + b * tx) * (1 - ty)
            + (c * (1 - tx) + d * tx) * ty) * 1.35


def channel(c):
    return np.clip(c, 0, 255).astype('u1')


def save(name, albedo, height, roughness):
    dx = (np.roll(height, 1, 1) - np.roll(height, -1, 1)) * .5
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * .5
    normal = np.stack((dx, dy, np.ones_like(dx)), -1)
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
    Image.fromarray(channel(normal * 127 + 128)).save(OUT / (name + '-n.webp'), quality=87)
    r = Image.fromarray(channel(255 * roughness))
    r.resize((r.width // 2, r.height // 2), Image.Resampling.LANCZOS).save(
        OUT / (name + '-r.webp'), quality=80)
    Image.fromarray(channel(albedo)).save(OUT / (name + '.webp'), quality=90)


def ramp(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def cuts(size, count):
    """Pressure variation, grouped knife strokes and occasional crossing cuts."""
    marks = Image.new('L', (size, size))
    draw = ImageDraw.Draw(marks)
    for _ in range(count // 22):
        cx, cy = np.clip(rng.normal(.5, .216, 2), .04, .96) * size
        angle = rng.uniform(0, TAU)
        spread = rng.uniform(.006, .21)
        reach = rng.uniform(.007, .094)
        for _ in range(22):
            x, y = rng.normal([cx, cy], .036 * size)
            turn = angle + rng.normal(0, spread)
            length = rng.uniform(.1, 1.25) * reach * size
            dx, dy = np.sin(turn) * length, np.cos(turn) * length
            draw.line((x - dx, y - dy, x + dx, y + dy),
                      fill=rng.integers(35, 240).item(), width=rng.choice([1, 1, 2]).item())
    return np.asarray(marks.filter(ImageFilter.GaussianBlur(.49)), dtype=np.float32) / 255


def butcher():
    """Slabs of long-grain walnut, with cut marks and a wet fish silhouette."""
    size = 1536
    u, v = unit_grid(size)
    edges = np.array([.102, .237, .407, .568, .712, .889])
    slab = np.searchsorted(edges, v)
    seam = np.zeros_like(u)
    for y in edges:
        seam += np.exp(-((v - y) * size) ** 2)
    warp = v + .008 * noise(u, v, 2, 10) + .002 * noise(u, v, 5, 19)
    knot = np.zeros_like(u)
    # Deflect the growth rings around tiny, roughly elliptical branch scars.
    for x, y, r in ((.22, .298, .021), (.782, .636, .029), (.894, .155, .036),
                    (.36, .837, .018), (.11, .503, .016), (.68, .357, .013)):
        a = (u - x) * .62
        b = (v - y) + .0017 * noise(u, v, 25)
        radius = np.sqrt(a * a + b * b)
        warp -= b * .84 * np.exp(-radius ** 2 / (3 * r) ** 2)
        scar = np.exp(-1.43 * (radius / r) ** 2)
        knot += scar * (1 + .29 * np.sin(28 * radius / r))
    warp += rng.random(7)[slab]
    core = warp + .00095 * noise(u, warp, 7, 43)
    grain = (core * 88 + 1.15 * noise(u, core, 3, 17)
             + .07 * noise(u, core, 8, 110))
    ring = (.5 + .5 * np.sin(TAU * grain)) ** 4
    early = (.5 + .5 * np.sin(TAU * grain + 1.82)) ** 5
    fibre = noise(u, core, 9, 435)
    pores = np.maximum(0, noise(u, core, 69, 830) + .24 * fibre - 1.13)
    streak = noise(u, core, 6, 114)
    worn = np.exp(-18 * ((u - .5) ** 2 + .9 * (v - .5) ** 2))
    warm = noise(u, core, 4, 17)
    dust = rng.normal(size=u.shape).astype(np.float32)
    knives = cuts(size, 2180) * (.77 + .18 * dust)
    grime = .55 * noise(u, v, 7, 6) + .19 * noise(u, v, 49, 40)
    tint = np.array([.98, 1.15, .94, 1.055, .95, 1.1, .99], dtype=np.float32)[slab]
    # Water just beneath Finn and where the chef squeezed the lemon.
    wet = np.zeros_like(u)
    for x, y, a, b in ((.5, .5, .098, .195), (.315, .31, .07, .045),
                        (.573, .20, .092, .055), (.24, .71, .041, .022)):
        d = ((u - x) / a) ** 2 + ((v - y) / b) ** 2
        d += .28 * noise(u, v, 11, 9) + .115 * noise(u, v, 54) + .043 * noise(u, v, 170)
        wet = np.maximum(wet, ramp(d, 1.01, .82))
    spatter = ramp(noise(u, v, 108) + .88 * grime, 2.18, 2.69)
    wet = np.maximum(wet, spatter * (.29 + .65 * worn))
    tone = (12 * streak + 4.4 * warm - 18 * ring + 9 * early + 8 * fibre - 23 * pores
            + 7 * dust - 74 * knot - 43 * seam - 14 * wet + 7 * grime
            + 10 * worn + 38 * knives)
    albedo = np.stack((157 * tint + tone, 95 * tint + tone * .84 + 3 * warm,
                       54 * tint + tone * .63 + 2 * warm), -1)
    relief = (.066 * fibre - .26 * pores - .11 * ring + .059 * dust
              - .78 * seam - knives * 1.06 - .34 * knot)
    height = relief * (1 - wet * .76) + .46 * wet
    rough = (.54 + .066 * grime + .013 * streak + .12 * pores + .25 * knives
             + .046 * dust - .06 * worn)
    rough = rough * (1 - wet) + wet * (.15 + .038 * grime)
    save('butcher', albedo, height, rough)


def steel():
    u, v = unit_grid(512)
    brush = noise(u, v, 4, 420)
    lines = noise(u, v, 16, 229)
    pits = rng.normal(size=u.shape)
    wear = noise(u, v, 7) + .45 * noise(u, v, 39) + .21 * noise(u, v, 138)
    marks = cuts(512, 186)
    tone = 206 + 9 * brush + 4 * lines + 3 * pits + 3 * wear - 26 * marks
    save('steel', np.stack((tone - 4, tone - 1, tone + 1), -1),
         .06 * brush + .019 * lines + .02 * pits - .28 * marks,
         .33 + .044 * brush + .034 * lines + .048 * wear + .17 * marks)


def skillet():
    u, v = unit_grid(512)
    r = np.hypot(u - .5, v - .5)
    patina = noise(u, v, 5) + .55 * noise(u, v, 25) + .27 * noise(u, v, 82)
    steel = np.sin(998 * r + noise(u, v, 40) * .25)
    stipple = noise(u, v, 210)
    flake = np.maximum(stipple - 1.3, 0)
    grain = rng.normal(size=u.shape)
    marks = cuts(512, 198)
    grey = 47 + 3.8 * patina + 2.3 * steel + 3.7 * stipple + 27 * flake + 7 * grain + 18 * marks
    save('skillet', np.stack((grey, grey + 3, grey + 5), -1),
         .087 * grain + .11 * stipple + .065 * steel - .41 * marks,
         .49 + .04 * patina - .07 * flake - .11 * marks)


def salmon():
    u, v = unit_grid(768)
    # Nested chevrons of fat between the salmon's oblique muscle fibres.
    bend = .49 * u + .12 * np.sin(2.1 * v + .22) + .055 * noise(u, v, 2, 3)
    tendon = np.hypot(v - .68 + .13 * u, .12)
    t = (u * 7.2 - bend + 4.85 * tendon + .06 * noise(u, v, 6)
         + .008 * noise(u, v, 25))
    rough = noise(u, v, 34, 27)
    h = t - np.round(t)
    width = np.maximum(.043, .067 + .012 * noise(u, v, 5) + .003 * rough)
    fat = np.exp(-(h / width) ** 2)
    tail = np.exp(-((h - .056) / .033) ** 2)
    strands = noise(u, t, 8, 166)
    secondary = np.maximum(noise(u, t, 36, 310) - 1, 0)
    flesh = (9 * noise(u, v, 8) + 4 * strands + 3.5 * rough
             + rng.normal(size=u.shape) * 3 + 18 * secondary)
    albedo = np.stack((206 + 32 * fat + flesh, 76 + 115 * fat + 32 * tail + flesh,
                       53 + 101 * fat + 26 * tail + .78 * flesh), -1)
    save('salmon', albedo, -.22 * fat + .076 * strands + .004 * flesh,
         .318 - .052 * fat + .0036 * flesh)


def planks():
    u, v = unit_grid(512)
    grain = v + .014 * noise(u, v, 3, 8) + .002 * noise(u, v, 9, 23)
    ring = np.cos(TAU * (grain * 28 + .12 * np.cos(TAU * 5 * grain)))
    late = (.5 + .5 * ring) ** 8
    streaks = noise(u, grain, 19, 150)
    scratches = np.maximum(0, noise(u, v, 24, 280) - 1.2)
    pores = rng.normal(size=u.shape)
    light = 208 + 19 * noise(u, grain, 5, 13) + 10 * streaks - 24 * late + 9 * pores - 44 * scratches
    save('plank', np.stack((light * 1.035, light + 3, light - 3), -1),
         -.24 * late + .10 * streaks + .09 * pores - .66 * scratches,
         .64 + .07 * streaks + .18 * scratches + .06 * pores)


def canvas():
    u, v = unit_grid(256)
    x, y = np.cos(29 * TAU * u), np.cos(29 * TAU * v)
    thread = (x * y + .35 * np.sin(58 * TAU * u) + .4 * np.sin(58 * TAU * v))
    cotton = noise(u, v, 17, 11)
    tone = 238 + thread * 12 + cotton * 4 + rng.normal(size=x.shape) * 5
    save('canvas', tone, .19 * thread + .03 * cotton, .79 + .06 * cotton)


def sand():
    u, v = unit_grid(512)
    ripples = np.sin(TAU * (v * 6 + .28 * noise(u, v, 3, 5)))
    flecks = rng.normal(size=u.shape)
    grit = np.maximum(0, noise(u, v, 160) - 1.44)
    tone = 8 * noise(u, v, 11) + 5 * ripples + 13 * flecks - 52 * grit
    save('sand', np.stack((240 + .73 * tone, 205 + tone, 145 + 1.18 * tone), -1),
         .32 * ripples + .14 * flecks + .6 * grit, .81 + .09 * flecks)


def rice():
    size = 512
    height = np.zeros((size, size))
    for layer in range(3):
        for y in range(0, size, 16):
            for x in range(0, size, 32):
                t = rng.uniform(-1.4, 1.4)
                cy = (y + rng.integers(0, 16))
                cx = (x + rng.integers(0, 32))
                dy, dx = np.indices((48, 48)) - 24
                r = ((dx * np.cos(t) - dy * np.sin(t)) / rng.uniform(7, 11)) ** 2
                r += ((dx * np.sin(t) + dy * np.cos(t)) / rng.uniform(14, 23)) ** 2
                patch = np.sqrt(np.maximum(0, 1 - r)) * rng.uniform(.63, 1.15)
                sl = ((cy + dy) % size, (cx + dx) % size)
                height[sl] = np.maximum(height[sl], patch)
    tone = 160 + 92 * height
    save('rice', np.stack((tone + 10, tone + 6, tone), -1), 5.5 * height,
         .40 + .14 * (1 - height))


if __name__ == '__main__':
    for fn in (butcher, planks, salmon, canvas, sand, rice, steel, skillet):
        fn()
