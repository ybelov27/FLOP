"""Generate the pier, raft and market surface maps. Requires NumPy and Pillow."""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from props_textures import noise, ramp, save, cuts, unit_grid, rng, TAU, OUT

rng.bit_generator.state = np.random.default_rng(81582).bit_generator.state


def rope():
    # A three-strand hawser. U follows the rope for four circumferences,
    # V wraps once, and each bundle has a counter-twisted lay of smaller cords.
    v, u = np.indices((192, 768), dtype=np.float32)
    u /= 768
    v /= 192
    warp = (.0017 * noise(u, v, 24, 6) + .00056 * noise(u, v, 68, 14))
    t = (v + 2 * u + warp) * 3
    phase = t - t.round()
    height = np.sqrt(np.maximum(0, 1 - (2 * phase) ** 2))
    lay = v * 26 - u * 83 + .51 * height + 31 * warp
    thread = (.5 + .5 * np.cos(TAU * lay)) ** 3
    fibre = np.cos(TAU * (3 * lay + 42 * warp))
    weather = noise(u, v, 42, 15) + .5 * noise(u, v, 11, 3)
    fuzz = rng.normal(size=u.shape)
    tone = 97 * (height - .8) - 19 * thread + 7 * fibre + 9 * weather + 17 * fuzz
    light = np.stack((179 + tone, 145 + tone * .91, 104 + tone * .81), -1)
    relief = 10.6 * height - .61 * thread + .156 * fibre + .143 * fuzz
    save('rope', light, relief, .78 + .1 * weather + .14 * fuzz)


def timber():
    """A 6×4 m sheet of worn salt-bleached hardwood, split into boards at runtime."""
    v, u = np.indices((1024, 1536), dtype=np.float32)
    u /= 1536
    v /= 1024
    warp = v + .009 * noise(u, v, 2, 10) + .0028 * noise(u, v, 9, 41)
    knots = np.zeros_like(v)
    for _ in range(23):
        cx, cy = rng.random(2)
        r = rng.uniform(.006, .022)
        x = (u - cx) * rng.uniform(.61, 1.07)
        y = v - cy + .0031 * noise(u, v, 34, 46)
        t = np.hypot(x, y)
        warp -= y * .81 * np.exp(-(t / (2.79 * r)) ** 2)
        bark = np.exp(-(t / r) ** 2)
        knots += bark * (1.23 + .23 * np.sin(19 * t / r + 11 * bark))
    ring = (.5 + .5 * np.cos(TAU * (72 * warp + .49 * noise(u, warp, 4, 22)))) ** 5
    weathered = noise(u, v, 5, 5) + .55 * noise(u, v, 13, 15)
    lichen = ramp(weathered + .28 * noise(u, v, 88), 1.06, 1.98)
    grain = noise(u, warp, 8, 132)
    pore = noise(u, warp, 32, 680)
    splinter = np.maximum(0, noise(u, warp, 17, 430) - 1.45)
    fibre = (.5 + .5 * np.sin(TAU * (353 * warp + .68 * noise(u, warp, 8, 83)))) ** 4
    dust = rng.normal(size=u.shape)
    # Tapered hairline splits with irregular forks, clustered near exposed ends.
    splits = Image.new('L', (1536, 1024))
    draw = ImageDraw.Draw(splits)
    for _ in range(190):
        x = rng.choice([0, 1536, rng.uniform(0, 1536)])
        y = rng.uniform(0, 1024)
        sign = -1 if x > 768 else 1
        angle = rng.normal(0, .023)
        ln = rng.uniform(14, 341)
        depth = rng.uniform(33, 205)
        for j in range(15):
            dx = ln / 15
            nx = x + dx * sign
            ny = y + rng.normal(0, .78) + dx * angle
            width = int(1 + (1 - j / 15) * ln / 141)
            draw.line((x, y, nx, ny), fill=int(depth * (1 - .69 * j / 15)), width=width)
            if j in (5, 11):
                draw.line((x, y, x + sign * 3.3 * dx, y + rng.normal(0, 2.4)), fill=41)
            x, y = nx, ny
    crack = np.asarray(splits.filter(ImageFilter.GaussianBlur(.49)), dtype=np.float32) / 255
    light = (13 * grain + 11 * pore - 26 * splinter + 9 * dust - 18 * ring - 11 * fibre
             - 61 * knots - 121 * crack + 11 * weathered + 5 * noise(u, v, 86, 70))
    albedo = np.stack((178 + light - 44 * lichen, 153 + .91 * light - 23 * lichen,
                       129 + .84 * light - 32 * lichen), -1)
    relief = (.062 * dust + .135 * pore - .48 * splinter - .22 * ring - .13 * fibre
              - 1.34 * crack - .48 * knots + .11 * grain)
    rough = .64 + .092 * weathered + .039 * pore + .06 * dust - .24 * lichen + .14 * crack
    save('timber', albedo, relief, rough)


def bamboo():
    v, u = np.indices((256, 768), dtype=np.float32)
    u /= 768
    v /= 256
    warp = v + .004 * noise(u, v, 2, 10)
    stalk = noise(u, warp, 3, 68)
    blemish = noise(u, warp, 13, 33) + .67 * noise(u, warp, 67, 62)
    fibre = noise(u, warp, 18, 192)
    scar = ramp(blemish + fibre * .18, 1.39, 2.63)
    granular = rng.normal(size=u.shape)
    tint = noise(u, v, 5, 6)
    tone = 9 * stalk + 6 * fibre + 6 * granular - 58 * scar + 8 * tint
    albedo = np.stack((185 + tone, 153 + tone * .83 - 15 * scar,
                       83 + tone * .72 + 11 * tint), -1)
    save('bamboo', albedo, .06 * granular + .066 * fibre - .24 * scar,
         .46 + .063 * tint + .041 * fibre + .07 * scar)


def vinyl():
    u, v = unit_grid(384)
    wear = noise(u, v, 6) + .55 * noise(u, v, 13)
    crease = noise(u, v, 2, 27)
    grain = rng.normal(size=u.shape)
    marks = cuts(384, 132)
    albedo = 233 + 4.2 * wear + 4.5 * grain - 26 * marks
    save('vinyl', albedo, .033 * grain + .26 * crease - .16 * marks,
         .34 + .048 * wear + .047 * grain + .073 * marks)


def shell():
    x, y = unit_grid(256)
    tone = noise(x, y, 14, 5)
    growth = (.5 + .5 * np.sin(TAU * (46 * y + 1.2 * x + .5 * tone))) ** 3
    stain = ramp(noise(x, y, 16, 7) + .4 * noise(x, y, 46), .18, 1.52)
    ridge = (.5 + .5 * np.cos(TAU * x * 14)) ** 2
    pigment = (164 + 68 * ridge + 18 * tone + 9 * growth + rng.normal(size=x.shape) * 8)
    save('shell', np.stack((pigment + 21, pigment - 19 - 48 * stain,
                            pigment - 32 - 69 * stain), -1),
         .13 * growth + .47 * ridge + .17 * tone, .47 + .055 * tone)



def label():
    rng.bit_generator.state = np.random.default_rng(81581).bit_generator.state
    from PIL import ImageFont
    from pathlib import Path
    typeface = Path('/System/Library/Fonts/Supplemental/Georgia Bold.ttf')
    def font(size):
        if typeface.exists():
            return ImageFont.truetype(str(typeface), size)
        return ImageFont.load_default(size)
    paper = (228, 211, 169)
    navy = (32, 57, 53)
    orange = (209, 103, 31)
    im = Image.new('RGB', (768, 448), paper)
    pen = ImageDraw.Draw(im)
    pen.rounded_rectangle((13, 13, 754, 434), 12, fill=navy)
    pen.rounded_rectangle((26, 26, 741, 421), 9, outline=paper, width=3)
    pen.rounded_rectangle((34, 34, 733, 413), 6, outline=(188, 137, 69), width=2)
    pen.text((384, 73), 'P  O  R  T  O', font=font(36), fill=paper, anchor='mm')
    pen.text((384, 300), 'LIMONE', font=font(106), fill=paper, anchor='mm')
    pen.text((384, 378), 'A G R U M I   D I   S I C I L I A', font=font(22), fill=paper, anchor='mm')
    for sign in (-1, 1):
        for i in range(3):
            pen.line((384 + sign * (136 + 12 * i), 163 + i * 9,
                      384 + sign * (267 - 16 * i), 163 + i * 9), fill=(184, 133, 69), width=3)
    pen.ellipse((309, 98, 457, 246), fill=orange, outline=paper, width=6)
    pen.ellipse((325, 114, 441, 230), fill=paper)
    for i in range(10):
        pen.pieslice((331, 120, 435, 224), 36 * i + 2, 36 * i + 34, fill=orange)
    pen.ellipse((375, 164, 391, 180), fill=paper)
    for s in (-1, 1):
        pen.polygon([(384 + s * x, y) for x, y in [(69, 138), (91, 105), (128, 92), (177, 85),
                                                     (151, 121), (133, 136), (96, 141)]], fill=(118, 146, 82))
        pen.line((384 + s * 71, 138, 384 + s * 151, 103), fill=paper, width=3)
    v, u = np.indices((448, 768))
    u, v = u / 768, v / 448
    wear = noise(u, v, 41, 21) + .5 * noise(u, v, 122, 105)
    aged = ramp(wear + .81 * rng.normal(size=u.shape), 1.71, 3.68)
    colour = np.array(im) * (1 - aged[..., None]) + np.array(paper) * aged[..., None]
    colour += (9 * wear + rng.normal(size=u.shape) * 10)[..., None]
    Image.fromarray(np.clip(colour, 0, 255).astype('u1')).save(OUT / 'label.webp', quality=84)


if __name__ == '__main__':
    shell()
    rng.bit_generator.state = np.random.default_rng(81582).bit_generator.state
    for fn in (rope, timber, bamboo, vinyl):
        fn()
    label()
