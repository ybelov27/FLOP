"""Texture atlas for the Blender garnishes. Run with Python after props_textures.py."""
import numpy as np
from props_textures import noise, ramp, save, unit_grid, TAU, rng

rng.bit_generator.state = np.random.default_rng(93134).bit_generator.state
u, v = unit_grid(512)


def cells(u, v, nx, ny):
    """Wrapped distances to the nearest two randomly offset cell nuclei."""
    x = nx * u
    y = ny * v
    ix = np.floor(x).astype(int)
    iy = np.floor(y).astype(int)
    sites = rng.uniform(.063, .94, size=(ny, nx, 2))
    first = np.ones_like(u) * 8
    second = first.copy()
    for j in (-1, 0, 1):
        for i in (-1, 0, 1):
            px, py = ix + i, iy + j
            offset = sites[py % ny, px % nx]
            d = np.hypot(px + offset[..., 0] - x, py + offset[..., 1] - y)
            second = np.minimum(second, np.maximum(first, d))
            first = np.minimum(first, d)
    return first, second


def blend(colors, tint, opacity):
    return colors * (1 - opacity[..., None]) + np.array(tint) * opacity[..., None]


def flesh():
    x, y = u - .48, v - .514
    r = np.hypot(x, y) * 2
    t = np.arctan2(y, x) / TAU
    warp = t - .012 * np.sin(3 * TAU * t + r) + .004 * np.sin(7 * TAU * t + .98 * r)
    theta = warp + .0014 * noise(u, v, 29)
    s = np.abs(theta * 10 - (theta * 10).round())
    boundary = s * r * 3.14
    dist = np.hypot(u - .5, v - .5) * 2
    next_rind = 1 - dist + .006 * noise(u, v, 41) + .011 * noise(u, v, 6)
    pith = ramp(next_rind, .118, .145) * ramp(r, .068, .123)
    pulp = pith * ramp(boundary, .012, .031)
    # Citrus vesicles radiate from the pith. Most are cut across at an angle.
    a, b = cells(warp + .0017 * noise(u, v, 25), r + .016 * noise(u, v, 15), 137, 11)
    packed = ramp((b - a), .012, .21)
    diffuse = noise(u, v, 14) * 10 + noise(u, v, 52) * 7 + rng.normal(size=u.shape) * 6
    cell = np.minimum(1, a) * 22 + 21 * (1 - packed)
    albedo = np.stack((202 + .8 * diffuse + cell, 156 + diffuse + cell,
                       37 + diffuse + 1.43 * cell), -1)
    albedo = blend(albedo, [239, 220, 150], 1 - pulp)
    albedo = blend(albedo, [221, 148, 12], ramp(next_rind, .046, .011))
    albedo += (rng.normal(size=u.shape) * 8 + noise(u, v, 92) * 7)[..., None]
    height = (1.04 * packed + .64 * np.exp(-a ** 2 * 4.2)) * pulp - .86 * pith * (1 - pulp)
    height += rng.normal(size=u.shape) * .09 + .23 * noise(u, v, 67)
    rough = .52 - .27 * pulp + .052 * noise(u, v, 63)
    return albedo, height, rough


def peel():
    d, _ = cells(u, v, 96, 39)
    oil = np.exp(-13 * d * d)
    spot = np.exp(-36 * d * d)
    skin = noise(u, v, 98, 73)
    mottle = noise(u, v, 13, 8) + .46 * noise(u, v, 19, 26)
    scar = ramp(noise(u, v, 64, 36) + .61 * noise(u, v, 185), 2.28, 3.09)
    tone = (7.8 * skin + 7 * mottle - 29 * oil - 17 * spot - 68 * scar
            + rng.normal(size=u.shape) * 4.5)
    albedo = np.stack((223 + tone - 24 * v, 159 + .85 * tone + 6 * mottle,
                       16 + .34 * tone + 4 * mottle), -1)
    height = -1.66 * oil + .46 * skin + .28 * mottle + .67 * scar
    rough = .43 + .083 * mottle + .027 * skin - .09 * oil
    return albedo, height, rough


def basil():
    x, t = 2 * u - 1, v
    ax = np.abs(x)
    centre = np.exp(-(x / (.048 - .033 * t)) ** 2)
    curl = t - .219 * ax ** 1.38 + .039 * np.sign(x) + .005 * noise(u, v, 10)
    vein = np.exp(-290 * (curl * 6.6 - (curl * 6.6).round()) ** 2) * (1 - .85 * ax)
    a, b = cells(u + .013 * noise(u, v, 14), v + .012 * noise(u, v, 14), 19, 37)
    minor = ramp(b - a, .091, .013)
    ribs = np.clip(.94 * centre + .56 * vein + .154 * minor, 0, 1)
    crinkle = noise(u, v, 76, 104)
    spots = noise(u, v, 11) + .52 * noise(u, v, 36)
    light = 8 * spots + 4 * crinkle + rng.normal(size=x.shape) * 4 + 11 * a
    albedo = np.stack((45 + light, 86 + light * 1.29, 19 + .62 * light), -1)
    albedo = blend(albedo, [149, 168, 75], ribs)
    albedo = blend(albedo, [142, 93, 29], ramp(spots + .5 * crinkle, 2, 3.1) * ramp(ax, .82, .99))
    height = 1.96 * centre + .83 * vein + .22 * minor + .22 * spots + .11 * crinkle
    rough = .42 + .062 * spots - .026 * crinkle + ribs * .14
    return albedo, height, rough


def pepper():
    d, e = cells(u, v, 16, 10)
    speckle = noise(u, v, 83)
    cracks = ramp(e - d, .18, .029)
    grain = noise(u, v, 33) + .5 * speckle
    tint = noise(u, v, 6)
    tone = 42 + grain * 12 + 9 * tint - 24 * cracks
    albedo = np.stack((tone * 1.14, tone * .87, tone * .66), -1)
    height = .48 * grain + .68 * speckle - 1.84 * cracks
    return albedo, height, .63 + .14 * grain


def atlas():
    maps = [flesh(), peel(), basil(), pepper()]
    channels = []
    for tiles in zip(*maps):
        channels.append(np.vstack((np.hstack(tiles[:2]), np.hstack(tiles[2:]))))
    save('garnish', *channels)


def nori():
    x, y = unit_grid(256)
    bark = noise(x, y, 18, 38) + .7 * noise(x, y, 39, 31)
    pores = noise(x, y, 88)
    sheen = noise(x, y, 14)
    grain = rng.normal(size=x.shape)
    tone = 27 + 4 * bark + 6 * pores + 5 * sheen + 4 * grain
    save('nori', np.stack((tone - 8, tone + 3, tone - 5), -1),
         .41 * bark + .25 * pores + .12 * grain, .41 + .073 * sheen + .05 * grain)


if __name__ == '__main__':
    atlas()
    nori()
