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


def butcher():
    size = 1024
    u, v = unit_grid(size)
    x, y = u * 8, v * 7
    ix, iy = x.astype(int), y.astype(int)

    def cells():
        return rng.random((7, 8))[iy, ix]

    # Offset the heartwood outside most staves so the end grain opens into arcs.
    a, b = x % 1 - (cells() * 3.6 - 1.3), y % 1 - (cells() * 3.6 - 1.3)
    r = np.sqrt(a * a + b * b)
    theta = np.arctan2(a, b)
    rays = np.sin(theta * 172 + np.sin(39 * theta) + .3 * np.sin(7 * r)) ** 18
    distortion = (.35 * noise(u, v, 9) + .16 * noise(u, v, 31)
                  + .05 * noise(u, v, 109))
    t = r * (9 + cells() * 7) + distortion + .2 * np.sin(19 * r)
    latewood = (.5 + .5 * np.cos(TAU * t)) ** 4
    pores = rng.normal(size=x.shape)
    seams = np.exp(-np.minimum(abs(x - x.round()), abs(y - y.round())) * 170)
    cuts = Image.new('L', (size, size))
    draw = ImageDraw.Draw(cuts)
    for _ in range(340):
        cx, cy = rng.normal(.5, .17, (2,)) * size
        angle = rng.choice([-.9, .2, 1.3, 2.2]) + rng.normal(0, .15)
        length = rng.uniform(4, 130)
        dx, dy = np.sin(angle) * length, np.cos(angle) * length
        draw.line((cx - dx, cy - dy, cx + dx, cy + dy), fill=rng.integers(30, 180).item())
    cuts = np.asarray(cuts.filter(ImageFilter.GaussianBlur(.55))) / 255
    tone = ((cells() - .5) * 39 - 13 * latewood - 7 * rays + 5.5 * pores
            + 5 * noise(u, v, 27, 15) - 52 * seams - 28 * cuts)
    warmth = (cells() - .5) * 11
    albedo = np.stack((225 + .65 * tone, 157 + tone + warmth, 84 + .94 * tone + warmth), -1)
    height = -.06 * latewood - .04 * rays + .075 * pores - seams * .58 - cuts * .92
    roughness = .45 + .055 * distortion + .10 * pores + .21 * seams + .35 * cuts
    save('butcher', albedo, height, roughness)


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


def salmon():
    u, v = unit_grid(512)
    fibre = np.sqrt((v - .5) ** 2 + .025) + .035 * np.sin(TAU * u * 2)
    t = u * 6 + 3.4 * fibre + .05 * noise(u, v, 7)
    fat = np.exp(-(abs(t - t.round()) * 12) ** 2)
    micro = np.cos(t * TAU * 5)
    flesh = noise(u, v, 12) * 6 + micro * 4 + rng.normal(size=u.shape) * 4
    save('salmon', np.stack((243 + 9 * fat + flesh, 102 + 103 * fat + flesh,
                             72 + 95 * fat + flesh), -1),
         -.14 * fat + .027 * micro + .007 * flesh,
         .31 - .04 * fat + .003 * flesh)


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
    for fn in (butcher, planks, salmon, canvas, sand, rice):
        fn()
