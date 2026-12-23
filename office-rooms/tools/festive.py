# The seasons' and festive days' pictures, drawn for build-assets.py, which calls
# save_all(). Names begin with "f-", but for the garden's own things in another
# season ("tree-winter", "fence-snow"). festive.js says which day gets which.
import math
import random
from PIL import Image, ImageDraw

import characters as C

A = None  # build-assets.py itself, for its drawings and its save functions
K = C.OUTLINE
RED, WHITE, GOLD, GREEN, BLUE = "#e0433e", "#ffffff", "#ffd24a", "#3f9a50", "#3f7fd0"
PINK, SKY, LIME, VIOLET, ORANGE = "#f48ab8", "#7fc8ff", "#a0d86a", "#a070e0", "#f28a2a"
TR = "#e30a17"
DE = ("#2a2a2a", "#dd1c1a", "#ffce00")
RAINBOW = (RED, ORANGE, GOLD, "#3fae5a", BLUE, "#8a4ab8")
rgba = C.rgba


def mix(a, b, t):
    a, b = rgba(a), rgba(b)
    return "#%02x%02x%02x" % tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def blank(w, h):
    return Image.new("RGBA", (w, h), (0, 0, 0, 0))


class Pic:
    """A small drawing board; out() puts the office's outline around the drawing."""

    def __init__(self, w, h):
        self.im = blank(w, h)
        self.d = ImageDraw.Draw(self.im)

    def rect(self, x, y, w, h, c):
        self.d.rectangle((x, y, x + w - 1, y + h - 1), fill=rgba(c))
        return self

    def disc(self, x, y, w, h, c):
        self.d.ellipse((x, y, x + w - 1, y + h - 1), fill=rgba(c))
        return self

    def poly(self, pts, c):
        self.d.polygon(pts, fill=rgba(c))
        return self

    def line(self, pts, c):
        self.d.line(pts, fill=rgba(c))
        return self

    def dots(self, pts, c):
        for x, y in ((round(x), round(y)) for x, y in pts):
            if 0 <= x < self.im.width and 0 <= y < self.im.height:
                self.im.putpixel((x, y), rgba(c))
        return self

    def out(self):
        w, h = self.im.size
        im = blank(w + 2, h + 2)
        im.paste(self.im, (1, 1))
        res = im.copy()
        for y in range(h + 2):
            for x in range(w + 2):
                if not im.getpixel((x, y))[3] and any(
                        0 <= x + dx < w + 2 and 0 <= y + dy < h + 2 and im.getpixel((x + dx, y + dy))[3]
                        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                    res.putpixel((x, y), rgba(K))
        return res


def grid(rows, colors, outline=True):
    w = max(len(r) for r in rows)
    return A.sprite([r.ljust(w, ".") for r in rows], colors, outline)


def swap(pic, table):
    """A picture in other colours."""
    t = {rgba(a): rgba(b) for a, b in table.items()}
    out = pic.copy()
    for y in range(out.height):
        for x in range(out.width):
            p = out.getpixel((x, y))
            if p in t:
                out.putpixel((x, y), t[p])
    return out


def beside(*pics, gap=1):
    """Pictures in a row, standing on the same ground."""
    im = blank(sum(p.width + gap for p in pics) - gap, max(p.height for p in pics))
    x = 0
    for p in pics:
        im.alpha_composite(p, (x, im.height - p.height))
        x += p.width + gap
    return im


def table(w, *things):
    """A table w wide with things on it, each (picture, x)."""
    t = Pic(w, 9).rect(0, 0, w, 3, "#d6a86f").rect(0, 0, w, 1, "#f6dcae").rect(2, 3, 2, 6, "#b88a54").rect(w - 4, 3, 2, 6, "#b88a54").out()
    up = max(p.height for p, _ in things) - 2
    im = blank(t.width, t.height + up)
    im.alpha_composite(t, (0, up))
    for p, x in things:
        im.alpha_composite(p, (x, up + 2 - p.height))
    return im


# ---------------------------------------------------------------- hats

def _hat(rows, colors):
    return {y: r.ljust(C.GRID_W, ".") for y, r in rows.items()}, colors


HATS = {
    "santa": _hat({0: ".........111111..33", 1: ".......1111111113333", 2: "......11111111112333", 3: ".....1111111111112..",
                   4: "....11111111111111", 5: "...3333333333333333", 6: "...3333333333333333"},
                  {"1": "#e0433e", "2": "#b8322f", "3": "#ffffff"}),
    "party": _hat({0: "..........33", 1: "..........11", 2: ".........1122", 3: "........112211", 4: ".......11221122", 5: ".......22112211"},
                  {"1": "#f0609a", "2": "#ffd24a", "3": "#7fe0ff"}),
    "jester": _hat({0: "....33..........33", 1: "...3311........2233", 2: "...11111......22222", 3: "....1111111222222",
                    4: "....11111112222222", 5: "...1111111122222222", 6: "...3333333333333333"},
                   {"1": "#e0433e", "2": "#3f7fd0", "3": "#ffd24a"}),
    "witch": _hat({0: "..........111", 1: ".........1111", 2: "........11111", 3: ".......1111111", 4: "......3332233333",
                   5: "..111111111111111111", 6: ".11111111111111111111"},
                  {"1": "#4a3a6a", "2": "#ffd24a", "3": "#e88a3a"}),
    "crown": _hat({4: ".....3..1..2..3..1", 5: "....31411243311412", 6: "....4344344434434"},
                  {"1": "#ffffff", "2": "#f48ab8", "3": "#ffd24a", "4": "#5fa84f"}),
    "tyrol": _hat({0: "...............33", 1: ".......1111...33", 2: "......111111113", 3: ".....111111111111",
                   4: ".....222222222222", 5: "..1111111111111111", 6: "..1111111111111111"},
                  {"1": "#5a7a4a", "2": "#d8c088", "3": "#ffffff"}),
    "clover": _hat({0: "......1111111111", 1: "......1111111111", 2: "......1111111111", 3: "......2222332222", 4: "......2222332222",
                    5: "...1111111111111111"}, {"1": "#3f9a50", "2": "#2b3a2e", "3": "#ffd24a"}),
    "marigold": _hat({4: "....11.22.11.22.11", 5: "...1121221121221121", 6: "....11.22.11.22.11"},
                     {"1": "#f28a1e", "2": "#ffc23a"}),
}


def hat(name):
    """A hat alone, where it sits on a person's picture: main.js lays it over them. Heads
    move by no more than a pixel in any animation, so it needn't follow."""
    rows, colors = HATS[name]
    canvas = [["."] * C.W for _ in range(C.H)]
    C.stamp(canvas, [rows.get(y, "." * C.GRID_W) for y in range(7)], 0, 0)
    return C.render(canvas, colors).crop((0, 0, C.W, 8))


def hats_that_fit(style, extras):
    """1: a hat that covers the head, but not hair that stands up or out; 2: a small one
    (a party hat, flowers), but not over a beanie or a cap; 3: both; 0: neither."""
    return int(style not in ("buns", "spiky", "curly")) + 2 * int(not any(e in ("beanie", "cap") for e, _ in extras))


# ---------------------------------------------------------------- the seasons' garden

LEAF, SHADE, TRUNK = "#6cbf6a", "#4f9a50", "#7a5a44"
GRASS = {"spring": "#9bd07e", "summer": "#8fc47a", "autumn": "#b0b268", "winter": "#a3b890", "snow": "#f4f8fc"}


def bare_tree(big, snow):
    """A tree without leaves, as large as the one it stands for."""
    if big:
        p = Pic(26, 30).rect(11, 12, 4, 18, TRUNK).rect(14, 12, 1, 18, "#5e4230").rect(9, 29, 8, 1, "#5e4230")
        limbs = ([(12, 14), (4, 6), (4, 2)], [(13, 14), (21, 6), (22, 1)], [(12, 12), (12, 1)], [(13, 12), (13, 3)],
                 [(7, 9), (1, 9)], [(18, 9), (24, 10)], [(12, 7), (8, 1)], [(13, 8), (17, 1)], [(4, 5), (1, 3)], [(20, 6), (24, 5)])
    else:
        p = Pic(14, 15).rect(6, 7, 2, 8, TRUNK).rect(5, 14, 4, 1, "#5e4230")
        limbs = ([(6, 9), (2, 5), (2, 2)], [(7, 9), (11, 5), (11, 1)], [(6, 8), (6, 1)], [(7, 6), (9, 2)], [(3, 6), (0, 6)], [(10, 6), (13, 6)])
    for pts in limbs:
        p.line(pts, TRUNK)
    im = p.out()
    if snow:
        for x in range(im.width):
            for y in range(1, im.height - 8):
                if im.getpixel((x, y))[:3] == rgba(TRUNK)[:3] and im.getpixel((x, y - 1))[:3] != rgba(TRUNK)[:3]:
                    im.putpixel((x, y - 1), rgba(WHITE))
    return im


def snow_cap(pic, depth=2):
    """Snow lying on top of a picture."""
    out = pic.copy()
    for x in range(out.width):
        for y in range(out.height):
            if out.getpixel((x, y))[3]:
                for k in range(min(depth, out.height - y)):
                    out.putpixel((x, y + k), rgba(WHITE if k < depth - 1 or depth == 1 else "#dfe9f5"))
                break
    return out


def drifting(colors, n, frame, frames, size=48, seed=2):
    """A tile of petals or leaves on the wind; it falls one tile in a loop."""
    r, im = random.Random(seed), blank(size, size)
    for k in range(n):
        x0, y0, c = r.randrange(size), r.randrange(size), colors[k % len(colors)]
        x = round(x0 + 2 * math.sin(2 * math.pi * (frame / frames + k / n))) % size
        y = round(y0 + size * frame / frames) % size
        im.putpixel((x, y), rgba(c))
        if (frame + k) % 4 < 2:
            im.putpixel(((x + 1) % size, y), rgba(mix(c, WHITE, 0.3)))
    return im


# ---------------------------------------------------------------- things that hang

def sag(w, depth, span, y=0):
    for x in range(w):
        yield x, y + depth * math.sin(math.pi * (x % span) / span)


def bulbs(colors, f=None, w=30, every=5):
    """A tile of fairy lights; f None: switched off."""
    p = Pic(w, 9)
    for x, y in sag(w, 4, 30):
        p.dots([(x, y)], "#5a6a5a")
        if x % every == 2:
            n = x // every
            c = colors[n % len(colors)]
            if f is None:
                c = mix(c, "#8a8f98", 0.65)
            elif (n + f) % 4 == 0:
                c = mix(c, K, 0.35)
            p.dots([(x, y + 1), (x, y + 2), (x + 1, y + 2)], c).dots([(x + 1, y + 1)], mix(c, WHITE, 0.6 if f is not None else 0.1))
            p.dots([(x, y + 3), (x + 1, y + 3)], mix(c, "#a86a2a", 0.45))
    return p.im


def bunting(colors):
    """A tile of flags, as long as it takes for its colours to come round."""
    w = 42 if 6 % len(colors) == 0 else 84
    p = Pic(w, 11)
    for x, y in sag(w, 4, 42):
        p.dots([(x, y)], K)
    ys = [y for _, y in sag(w, 4, 42)]
    for n in range(w // 7):
        x = n * 7 + 1
        for row, (a, long) in enumerate(((0, 5), (0, 5), (1, 3), (1, 3), (2, 1))):
            p.dots([(x + a + k, ys[x] + 1 + row) for k in range(long)], colors[n % len(colors)])
    return p.im


def streamers():
    r, p = random.Random(4), Pic(45, 20)
    for k in range(5):
        c, n = (RED, GOLD, "#5fc07a", "#5b8def", "#f0609a")[k], r.randrange(9, 19)
        for y in range(n):
            x = 9 * k + 3 + round(1.6 * math.sin(y * 1.1 + k))
            p.dots([(x, y), (x + 1, y)], c)
    return p.im


def hearts():
    p, ys = Pic(42, 10), [y for _, y in sag(42, 4, 42)]
    for x, y in enumerate(ys):
        p.dots([(x, y)], K)
    for n in range(6):
        x, y = n * 7 + 2, round(ys[n * 7 + 2]) + 1
        p.dots([(x, y), (x + 2, y), (x, y + 1), (x + 1, y + 1), (x + 2, y + 1), (x + 1, y + 2)], (RED, PINK)[n % 2])
    return p.im


def flower_chain(colors, w, depth, thick):
    p = Pic(w, depth + thick + 1)
    for x, y in sag(w, depth, w):
        for d in range(thick):
            p.dots([(x, y + d)], colors[(x // 2 + d) % len(colors)])
    return p.im


def papel():
    im = blank(55, 9)
    rows = ["ccccccccc", "c.c.c.c.c", "cc.ccc.cc", "c.c.c.c.c", "cc.c.c.cc", "ccccccccc", "c.c.c.c.c"]
    for k, c in enumerate(("#f0609a", "#ffb02a", "#3fae9a", "#8a5ad0", "#e8504a")):
        im.alpha_composite(grid(rows, {"c": c}, False), (k * 11 + 1, k % 2 + 1))
    ImageDraw.Draw(im).line((0, 0, 54, 0), fill=rgba(K))
    return im


def small_lantern(lit, c="#e8382e"):
    c, y = (c, GOLD) if lit else (mix(c, "#5a4a4a", 0.35), "#b8a060")
    return grid(["..yyy..", ".rRrrr.", "rrRrrrr", "rrRrrrr", ".rRrrr.", "..yyy..", "...y..."], {"r": c, "R": mix(c, "#ffd08a", 0.5 if lit else 0.15), "y": y})


def lantern_line(lit, c="#e8382e"):
    """A tile of paper lanterns on a string across the garden."""
    im, ys = blank(56, 15), [y for _, y in sag(56, 5, 56)]
    for x, y in enumerate(ys):
        im.putpixel((x, round(y)), rgba(K))
    for x in (8, 26, 43):
        im.alpha_composite(small_lantern(lit, c), (x - 4, round(ys[x]) + 1))
    return im


def web(flip):
    p = Pic(18, 14)
    for end in ((17, 0), (15, 7), (9, 12), (0, 13)):
        p.line([(0, 0), end], "#c4c8d4")
    for r in (5, 10):
        p.line([(r + 1, 0), (r, r // 2), (r // 2 + 1, r - 2), (0, r)], "#c4c8d4")
    return p.im.transpose(Image.FLIP_LEFT_RIGHT) if flip else p.im


def red_lantern():
    p = Pic(13, 19).rect(6, 0, 1, 3, GOLD).rect(4, 2, 5, 1, GOLD).disc(0, 3, 13, 10, "#e8382e").rect(4, 13, 5, 1, GOLD).rect(6, 14, 1, 5, GOLD)
    return p.line([(6, 3), (6, 12)], "#ff8a5a").line([(3, 4), (3, 11)], "#c42a24").line([(9, 4), (9, 11)], "#c42a24").out()


def night_lantern():
    return grid(["..y..", "..y..", ".ggg.", "gyyyg", "gyWyg", "gyyyg", "gyWyg", "gyyyg", ".ggg.", "..g.."], {"y": GOLD, "g": "#2f8a8a", "W": "#fff6c8"})


# The Chinese years' animals, from the rat on, for the scroll.
ZODIAC = (
    [".........", ".........", "......kk.", "..kkkkkk.", ".kkkkkkkk", "kkkkkkkk.", "k.k..k...", "k........", ".kk......"],
    [".........", "......k.k", "......kkk", "..kkkkkkk", ".kkkkkkk.", "kkkkkkk..", "k.kkkk...", "..k..k...", "..k..k..."],
    [".........", "......k.k", "k.....kkk", "k.rkrkkkk", "kkkrkrkk.", ".krkrkk..", "..kkkkk..", "..k..k...", "..k..k..."],
    [".....k.k.", ".....k.k.", ".....k.k.", ".....kkk.", "..kkkkkkk", ".kkkkkk..", "kkkkkkk..", ".kkkkkk..", ".kk..kk.."],
    ["......k.k", "kk...kkkk", ".kk.kkkk.", "..kkk.k..", "...kk....", "..kkkk.k.", ".kk..kkk.", ".k....k..", ".kk......"],
    ["......kk.", ".....kkkr", ".....kk..", "...kkk...", "..kk.....", "..kkkkk..", ".....kkk.", ".kkkkkk..", "kkk......"],
    ["......k..", "....kkkk.", "...kkkkkk", "k..kkk.kk", "kkkkkk...", ".kkkkk...", ".kkkkk...", ".k...k...", ".k...k..."],
    [".....k.k.", "......k.k", "......kkk", "......kkk", ".kkkkkkk.", "kkkkkkk..", ".kkkkkk..", ".k...k...", ".k...k..."],
    [".....kkk.", "....krrrk", "k...krkrk", "k....rrr.", "k..kkkk..", "k.kkkkkk.", "kkkkkk.k.", "..kk.kk..", ".kk...kk."],
    ["......rr.", "k.....kk.", "kk...kkkr", "kkk.kkkr.", ".kkkkkk..", ".kkkkkk..", "..kkkk...", "...r.r...", "..rr.rr.."],
    [".........", "......kk.", "k.....kkk", "k....kkkk", ".kkkkkk..", ".kkkkkk..", ".kkkkkk..", ".k...k...", ".k...k..."],
    [".........", ".........", "......k..", ".kkkkkkk.", "kkkkkkkkr", "kkkkkkkkr", ".kkkkkkk.", ".k.k.k.k.", ".k.k.k.k."],
)


def scroll(animal):
    p = Pic(13, 21).rect(0, 0, 13, 21, "#d8302a").rect(1, 2, 11, 17, "#fbe8b8").rect(0, 0, 13, 1, GOLD).rect(0, 20, 13, 1, GOLD)
    for y, row in enumerate(ZODIAC[animal]):
        for x, ch in enumerate(row):
            if ch != ".":
                p.dots([(x + 2, y + 6)], "#5a3a26" if ch == "k" else RED)
    return p.dots([(5, 4), (7, 4), (6, 3)], RED).out()


def gate():
    """A picture of the Brandenburg Gate."""
    p = Pic(29, 20).rect(0, 0, 29, 20, "#8a6040").rect(1, 1, 27, 18, "#bfe4f6").rect(1, 16, 27, 3, "#9bd07e")
    p.rect(4, 7, 21, 3, "#e8d0a0").rect(4, 9, 21, 1, "#c0a070").rect(10, 5, 9, 2, "#e8d0a0").rect(12, 3, 5, 2, "#5a9a88").dots([(14, 2)], "#5a9a88")
    for x in (4, 8, 12, 16, 20, 23):
        p.rect(x, 10, 2, 7, "#e8d0a0")
    return p.out()


def advent_calendar():
    """24 closed doors; main.js opens them, day by day, by the same sums."""
    p = Pic(20, 15).rect(0, 0, 20, 15, "#2f6a48")
    for k in range(24):
        p.rect(1 + (k % 6) * 3, 1 + (k // 6) * 3 + (k // 6 > 1), 2, 2, (RED, GOLD, WHITE)[k % 3])
    return p.out()


def door_wreath():
    p = Pic(11, 11).disc(0, 0, 11, 11, "#3f8f56")
    p.d.ellipse((3, 3, 7, 7), fill=(0, 0, 0, 0))
    return p.dots([(1, 4), (5, 0), (9, 5), (3, 9)], RED).rect(4, 9, 3, 2, RED).out()


def heart(c):
    return grid([".cc.cc.", "ccccccc", "ccccccc", ".ccccc.", "..ccc..", "...c..."], {"c": c})


def clover():
    return grid(["..g.g..", "..ggg..", "gg.g.gg", "ggggggg", ".ggsgg.", "...s...", "..s...."], {"g": "#4fae5a", "s": "#2f7a40"})


def tr_flag(w=15, h=10):
    """Turkey's flag: the crescent opens to the star."""
    p = Pic(w, h).rect(0, 0, w, h, TR)
    if w >= 21:
        p.disc(3, 2, 9, 9, WHITE).disc(6, 3, 7, 7, TR)
        p.dots([(13, 4), (12, 5), (13, 5), (12, 6), (13, 6), (14, 6), (11, 6), (12, 7), (13, 7), (13, 8)], WHITE)
    else:
        p.dots([(4, 2), (5, 2), (3, 3), (4, 3), (2, 4), (3, 4), (2, 5), (3, 5), (3, 6), (4, 6), (4, 7), (5, 7)], WHITE)
        p.dots([(7, 4), (8, 4), (7, 5), (8, 5), (9, 4), (8, 3)], WHITE)
    return p.out()


def stripes(cols, w, h):
    p = Pic(w, h)
    for y in range(h):
        p.rect(0, y, w, 1, cols[y * len(cols) // h])
    return p.out()


def pole_flag(pic, h=46):
    im = blank(pic.width + 2, h)
    d = ImageDraw.Draw(im)
    d.rectangle((0, 0, 2, h - 1), fill=rgba(K))
    d.line((1, 1, 1, h - 1), fill=rgba("#c4c8d4"))
    im.alpha_composite(pic, (2, 1))
    return im


def splash(c, seed, r=8):
    rn, p = random.Random(seed), Pic(int(r * 2.6) + 1, r * 2 + 1)
    for _ in range(r * r * 2):
        a, d = rn.random() * 6.28, r * rn.random() ** 0.7
        p.dots([(r * 1.3 + math.cos(a) * d * 1.3, r + math.sin(a) * d)], c)
    return p.im


# ---------------------------------------------------------------- things that stand indoors

def xmas_tree(f):
    p = Pic(25, 33).rect(11, 29, 3, 4, "#7a5230")
    for y0, y1, w in ((3, 12, 13), (9, 21, 19), (17, 29, 25)):
        p.poly([(12, y0), (12 - w // 2, y1), (12 + w // 2, y1)], "#3f8f56").line([(12 - w // 2, y1), (12 + w // 2, y1)], "#2f7044")
    for i, (x, y) in enumerate(((12, 8), (9, 12), (15, 13), (12, 17), (7, 20), (17, 20), (12, 23), (4, 27), (9, 26), (15, 27), (20, 26))):
        c = (RED, GOLD, SKY, "#ff9ac0")[i % 4]
        p.rect(x, y, 2, 2, c if (i + f) % 4 else mix(c, WHITE, 0.6))
    return p.dots([(12, 0), (11, 1), (12, 1), (13, 1), (10, 2), (11, 2), (12, 2), (13, 2), (14, 2), (12, 3)], GOLD).out()


def gift(w, h, c, r):
    p = Pic(w, h + 2).rect(0, 2, w, h, c).rect(w // 2 - 1, 2, 2, h, r).rect(0, 2 + h // 2, w, 1, r)
    return p.dots([(w // 2 - 2, 0), (w // 2 + 1, 0), (w // 2 - 1, 1), (w // 2, 1)], r).out()


def tree_with_gifts(f):
    """The gifts lie under it, a step nearer."""
    im = blank(29, 36)
    im.alpha_composite(xmas_tree(f), (1, 0))
    im.alpha_composite(gift(9, 6, "#5b8def", GOLD), (0, 26))
    im.alpha_composite(gift(6, 4, RED, WHITE), (20, 28))
    return im


def wreath(candles, f):
    p = Pic(23, 13)
    for i, x in enumerate((3, 8, 13, 18)):
        p.rect(x, 4, 2, 6, RED)
        if i < candles:
            p.rect(x, 1 + (f + i) % 2, 2, 3 - (f + i) % 2, GOLD).dots([(x, 3)], "#ff9a3a")
    p.disc(0, 7, 23, 6, "#3f8f56")
    return p.dots([(2, 9), (6, 11), (11, 9), (16, 11), (20, 9)], RED).dots([(4, 10), (9, 8), (14, 10), (18, 9)], "#2f7044").out()


def balloon(c, string=14):
    top = Pic(7, 9).disc(0, 0, 7, 8, c).rect(3, 8, 1, 1, c).dots([(2, 2), (2, 3)], mix(c, WHITE, 0.7)).out()
    im = blank(9, 10 + string)
    im.alpha_composite(top)
    ImageDraw.Draw(im).line((4, 11, 4, 9 + string), fill=rgba("#6a6f78"))
    return im


def egg(a, b):
    return grid([".aa.", "aaaa", "bbbb", "aaaa", "bbbb", ".aa."], {"a": a, "b": b})


EGGS = ((PINK, WHITE), (SKY, GOLD), (LIME, WHITE), (GOLD, "#ff9a5a"), ("#b890e8", WHITE))


def egg_tree():
    p = Pic(23, 27).rect(8, 19, 7, 8, "#7fb4e8").rect(8, 19, 7, 1, "#a8d0f4")
    for pts in ([(11, 19), (11, 1)], [(11, 14), (3, 5)], [(11, 14), (19, 5)], [(11, 9), (6, 1)], [(11, 9), (16, 1)], [(6, 9), (1, 10)], [(16, 9), (22, 10)]):
        p.line(pts, "#8a6040")
    for (x, y), c in zip(((2, 6), (18, 6), (5, 2), (15, 2), (0, 11), (20, 11), (10, 5)), (PINK, GOLD, SKY, LIME, "#b890e8", "#ff9a5a", WHITE)):
        p.rect(x, y, 3, 4, c).rect(x, y + 2, 3, 1, mix(c, K, 0.25))
    return p.out()


def pretzel():
    return grid([".bbb.bbb.", "b...b...b", "b..b.b..b", ".bb...bb.", ".b.bbb.b.", "..b...b.."], {"b": "#b8692c"})


def stein():
    return grid(["wwwww..", "wwwwwyy", "yyyyy.y", "yYyYy.y", "yYyYyyy", "yyyyy.."], {"w": "#fffdf4", "y": "#f2b83a", "Y": "#d8962a"})


def ginger_heart():
    return grid([".bb...bb.", "bwwb.bwwb", "bwbbbbbwb", "bwbrbrbwb", ".bwbrbwb.", "..bwbwb..", "...bwb...", "....b...."], {"b": "#9a5a30", "w": WHITE, "r": "#f0609a"})


def weckmann():
    return grid(["..bbb..", "..kbk..", "..bbb..", "bbbbbbb", "..bkb..", "..bkb..", ".bb.bb.", ".bb.bb."], {"b": "#d89a4a", "k": "#5a3420"})


def berliner():
    p = Pic(21, 9).rect(0, 7, 21, 2, "#f4f6fa")
    for x, y in ((1, 3), (8, 3), (15, 3), (5, 0), (11, 0)):
        p.disc(x, y, 6, 5, "#d8903e").rect(x + 1, y, 4, 1, WHITE)
    return p.out()


def tea():
    return grid(["g.g", "ttt", ".t.", "ttt", "www"], {"g": "#dff0f8", "t": "#b8401c", "w": "#f4f6fa"})


def baklava():
    p = Pic(17, 6).rect(0, 4, 17, 2, "#c4c8d4")
    for k in range(4):
        p.rect(k * 4 + 1, 1, 3, 3, "#e0a03a").rect(k * 4 + 1, 1, 3, 1, "#7ab84a")
    return p.out()


def candy_bowl():
    return grid(["..r.y.b..", ".rybprygb", ".wwwwwwww", "..wwwwww.", "...wwww.."], {"r": RED, "y": GOLD, "b": SKY, "p": PINK, "g": LIME, "w": "#cfe8f4"})


def pide():
    p = Pic(17, 8).disc(0, 0, 17, 8, "#d8923e").disc(2, 1, 13, 5, "#ecb260")
    return p.line([(4, 5), (9, 1)], "#c07a2c").line([(8, 5), (13, 2)], "#c07a2c").dots([(5, 2), (7, 4), (11, 4), (11, 2)], "#fff0c8").out()


def grass_pot():
    return grid(["g.g.g.g.g", "ggggggggg", "ggggggggg", ".rrrrrrr.", "wwwwwwwww", ".wwwwwww."], {"g": LEAF, "r": TR, "w": "#f4f0e6"})


def mooncake():
    return grid([".bbbb.", "bBbbBb", "bbBBbb", "BBBBBB"], {"b": "#d8963e", "B": "#a8662a"})


def pie(c):
    return grid(["...www...", "ccccccccc", "bbbbbbbbb", ".mmmmmmm."], {"w": WHITE, "c": c, "b": "#d8a860", "m": "#c4c8d4"})


def may_punch():
    """Woodruff and strawberries in it."""
    return grid(["..g.r.g..", "yygyyryyy", "wyyyyyyyw", ".wyyyyyw.", "..wwwww.."], {"g": "#4f9a50", "r": RED, "y": "#e4ec9a", "w": "#cfe8f4"})


def powder(c):
    return grid(["...c...", "..ccc..", ".ccccc.", "wwwwwww", ".wwwww."], {"c": c, "w": "#c88a50"})


def skull():
    return grid([".wwwww.", "wwpwpww", "wbbwbbw", "wbbwbbw", "wwwkwww", ".wwwww.", ".wkwkw."], {"w": WHITE, "p": "#f0609a", "b": BLUE, "k": "#2e3040"})


def candle(f):
    p = Pic(3, 10).rect(0, 4, 3, 6, "#fff6e0").rect(1, f % 2, 1, 4 - f % 2, GOLD)
    return p.dots([(0, 2), (2, 2), (1, 3)], "#ff9a3a").out()


def ofrenda(f):
    p = Pic(38, 22).rect(0, 12, 38, 10, "#a04a8a").rect(5, 5, 28, 7, "#c8609a").rect(0, 12, 38, 1, GOLD).rect(5, 5, 28, 1, GOLD)
    im = blank(40, 36)
    im.alpha_composite(p.out(), (0, 12))
    im.alpha_composite(skull(), (15, 8))
    for x, y in ((6, 6), (28, 6), (1, 13), (34, 13)):
        im.alpha_composite(candle(f + x), (x, y))
    for x in range(4, 36, 5):
        ImageDraw.Draw(im).rectangle((x, 29, x + 2, 31), fill=rgba("#f28a1e" if x % 2 else "#ffc23a"))
    return im


def hanukkiah(lit, f):
    p = Pic(29, 23)
    xs = [1, 4, 7, 10, 14, 18, 21, 24, 27]
    for k, r in enumerate((4, 7, 10, 13)):
        y = 13 + k * 2
        p.line([(14 - r, 12), (14 - r, y - 1), (13 - r + 2, y), (14 + r - 1, y), (14 + r, y - 1), (14 + r, 12)], "#a87418")
    p.rect(14, 8, 1, 13, "#a87418").rect(9, 21, 11, 2, "#a87418")
    left = [x for x in xs if x != 14][::-1]  # lit from one side to the other, the middle one always
    for i, x in enumerate(xs):
        top = 4 if x == 14 else 7
        p.rect(x, top, 1, 5, SKY if x != 14 else WHITE)
        if x == 14 or x in left[:lit]:
            p.rect(x, top - 2 - (f + i) % 2, 1, 2 + (f + i) % 2, "#f2902a")
    return p.im  # no outline: it would fill the gaps between the arms


def cake(f):
    p = Pic(19, 15).rect(0, 7, 19, 8, "#f8c8d8").rect(0, 7, 19, 2, WHITE).rect(0, 11, 19, 1, "#f0609a").dots([(2, 9), (6, 9), (10, 9), (14, 9), (17, 9)], WHITE)
    for i, x in enumerate((4, 9, 14)):
        p.rect(x, 3, 1, 4, (SKY, RED, LIME)[i]).rect(x, 1 + (f + i) % 2, 1, 2 - (f + i) % 2, GOLD)
    return p.out()


def pizza():
    p = Pic(21, 14).rect(0, 0, 21, 6, "#e8d4b0").rect(0, 7, 21, 7, "#c8a878").disc(2, 6, 17, 7, "#e0a040").disc(3, 7, 15, 5, "#f8d060")
    return p.dots([(6, 8), (7, 8), (12, 8), (13, 9), (9, 10), (10, 10), (15, 10), (5, 10)], RED).dots([(10, 8), (13, 11)], GREEN).out()


def pizza_boxes():
    im = blank(21, 16)
    box = Pic(19, 8).rect(0, 0, 19, 4, "#f0e2c8").rect(0, 4, 19, 4, "#e8d4b0").rect(0, 3, 19, 1, "#c8a878").rect(6, 5, 7, 2, RED).out()
    im.alpha_composite(box, (0, 6))
    im.alpha_composite(box.crop((0, 0, 20, 10)), (1, 0))
    return im


def pumpkin(lit):
    """lit None: not carved."""
    w = 13
    p = Pic(w, 11).disc(0, 2, w, 9, ORANGE).rect(w // 2, 0, 2, 2, "#4f7a3a").line([(w // 2, 3), (w // 2, 9)], "#d06a1c")
    if lit is None:
        return p.line([(3, 4), (3, 8)], "#d06a1c").line([(9, 4), (9, 8)], "#d06a1c").out()
    c = "#ffe27a" if lit else "#6a3214"
    return p.dots([(3, 5), (4, 5), (3, 4), (w - 4, 5), (w - 5, 5), (w - 4, 4)], c).rect(3, 7, w - 6, 1, c).dots([(4, 8), (6, 8), (w - 5, 8)], c).out()


def umbrellas():
    return grid(["h...h..", "r...b..", "rr.bb..", "rr.bb..", "rrrbb..", "mmmmmmm", "mMmMmMm", "mmmmmmm", "mMmMmMm", ".mmmmm."],
                {"h": "#8a6040", "r": RED, "b": BLUE, "m": "#9aa4b0", "M": "#7a8490"})


def radiator():
    p = Pic(24, 11).rect(0, 1, 24, 9, "#f4f6fa")
    for x in range(2, 24, 4):
        p.rect(x, 1, 1, 9, "#c4ccd8")
    return p.out()


def ghost():
    return grid(["..www..", ".wwwww.", "wkwwkww", "wkwwkww", "wwwwwww", "wwkkwww", "wwwwwww", "wwwwwww", "w.ww.ww"], {"w": "#f8f8ff", "k": "#2e3040"})


# ---------------------------------------------------------------- on a desk: 9 wide at most

def rose():
    return grid([".rRr.", ".RrR.", ".rRr.", "..s..", ".ss..", "..s..", ".vvv.", ".vvv."], {"r": "#e0344a", "R": "#a82034", "s": GREEN, "v": "#cfe8f4"})


def letter():
    return grid(["wwwwwww", "wpwrwpw", "wwprpww", "wwwwwww"], {"w": WHITE, "r": RED, "p": "#e8c8d0"})


def carnation():
    return grid([".r.r.r.", "rrrrrrr", ".r.r.r.", ".s.s.s.", ".s.s.s.", "..sss..", ".vvvvv.", ".vvvvv.", "..vvv.."], {"r": "#d8242e", "s": "#4f9a50", "v": "#cfe8f4"})


def red_envelope():
    return grid(["rrrrr", "rryrr", "ryyyr", "rryrr", "rrrrr"], {"r": "#d8302a", "y": GOLD})


def dreidel():
    return grid(["...b...", "...b...", "bbbbbbb", "bbwwwbb", "bbwbwbb", "bbwbwbb", ".bbbbb.", "...b..."], {"b": "#3f6fd0", "w": WHITE})


def desk_flag(cols):
    return pole_flag(stripes(cols, 5, 6), 14)


def fan(f):
    p = Pic(7, 11).disc(0, 0, 7, 7, "#dff0f8").rect(3, 7, 1, 3, "#6a7482").rect(1, 10, 5, 1, "#6a7482")
    return p.line([(1, 3), (5, 3)] if f % 2 else [(3, 1), (3, 5)], "#5b8def").line([(2, 2), (4, 4)] if f % 2 else [(2, 4), (4, 2)], "#5b8def").out()


def steaming_mug(f):
    mug = grid(["ccccc.", "cwwwcc", "ccccc.", "ccccc."], {"c": "#c4504a", "w": "#6b4226"})
    im = blank(mug.width, mug.height + 5)
    im.alpha_composite(mug, (0, 5))
    for k, x in enumerate((3, 5)):
        for y in range(4):
            if (y + f + k) % 4 < 2:
                im.putpixel((x + (y + f) % 2, y), rgba("#ffffff")[:3] + (190,))
    return im


# ---------------------------------------------------------------- outside

def snowman():
    p = Pic(13, 22).disc(0, 11, 13, 11, WHITE).disc(2, 4, 9, 9, WHITE)
    p.rect(3, 3, 7, 1, "#2e3040").rect(4, 0, 5, 3, "#2e3040").rect(2, 11, 9, 2, RED).rect(8, 13, 2, 3, RED)
    return p.dots([(5, 7), (8, 7), (6, 15), (6, 18)], "#2e3040").dots([(6, 9), (7, 9), (8, 9)], "#f28a2a").out()


def maypole():
    p = Pic(29, 44).rect(13, 0, 3, 44, "#4f9a50")
    for y in range(2, 44, 6):
        p.rect(13, y, 3, 2, WHITE)
    p.rect(2, 9, 25, 2, "#4f9a50")
    for x in (0, 20):
        p.disc(x, 13, 9, 9, "#5fae5a")
        p.d.ellipse((x + 2, 15, x + 6, 19), fill=(0, 0, 0, 0))
        p.dots([(x + 4, 13), (x, 17), (x + 8, 17), (x + 4, 21)], GOLD).dots([(x + 1, 14), (x + 7, 20)], WHITE).rect(x + 4, 11, 1, 2, "#4f9a50")
    return p.dots([(5, 9), (11, 10), (18, 9), (24, 10), (13, 1), (15, 4)], GOLD).dots([(8, 10), (21, 9)], "#5b8def").out()


def maibaum(f):
    """A birch with paper ribbons and a heart, as set up on the night before 1 May."""
    im = blank(32, 60)
    p = Pic(3, 40).rect(0, 0, 3, 40, "#f4f4ee")
    im.alpha_composite(p.dots([(0, 4), (1, 4), (2, 11), (0, 17), (1, 23), (2, 23), (0, 30), (2, 35)], "#4a4a4a").out(), (14, 18))
    crown = Pic(24, 28).disc(3, 0, 18, 27, "#8fd06a").disc(0, 9, 24, 16, "#8fd06a")
    crown.dots([(6, 6), (11, 3), (16, 8), (8, 13), (14, 16), (19, 14), (3, 16), (11, 22), (17, 21), (6, 20)], "#5fae4a")
    im.alpha_composite(crown.out(), (3, 0))
    d = ImageDraw.Draw(im)
    for k, (x, y, n) in enumerate(((5, 14, 16), (9, 5, 15), (13, 20, 14), (18, 7, 17), (22, 18, 14), (26, 12, 16))):
        c = rgba((RED, GOLD, "#5b8def", PINK, WHITE, VIOLET)[k])
        for i in range(n):
            at = x + (i // 3 + f + k) % 2
            d.line((at, y + i, at + 1, y + i), fill=c)
    im.alpha_composite(heart(RED), (11, 32))
    return im


def stick_lantern(c, shape, lit):
    c = c if lit else mix(c, "#6a6470", 0.4)
    p = Pic(9, 22).line([(4, 8), (4, 21)], "#8a6040")
    if shape == "round":
        p.disc(0, 1, 9, 9, c).rect(3, 0, 3, 1, "#8a4a2a").rect(3, 9, 3, 1, "#8a4a2a").line([(4, 2), (4, 8)], mix(c, WHITE, 0.5 if lit else 0.2))
    else:
        p.poly([(4, 0), (5, 3), (8, 3), (6, 5), (7, 9), (4, 7), (1, 9), (2, 5), (0, 3), (3, 3)], c)
    return p.out()


def fire(f):
    a = ["...o....", "..oo.o..", ".ooyoo..", ".oyyyoo.", "ooyWyyo.", ".oyWWyo.", "bbBbbBbb", ".bBbBbb."]
    b = ["....o...", ".o.oo...", "..oyoo..", ".ooyyoo.", ".oyyWyoo", ".oyWWyo.", "bbBbbBbb", ".bBbBbb."]
    return grid(a if f % 2 else b, {"o": "#f2702a", "y": GOLD, "W": "#fff6c8", "b": "#7a5230", "B": "#5a3a26"})


def wish_bush():
    p = Pic(28, 18).disc(0, 2, 28, 16, "#5fb86a").dots([(4, 13), (9, 15), (16, 14), (22, 13), (13, 5), (19, 6)], "#3f8a4a")
    for x, y in ((3, 8), (9, 5), (15, 9), (21, 8), (12, 13)):
        p.rect(x, y, 3, 3, "#e8506a").dots([(x + 1, y + 1)], "#ffb0c0")
    for x, y, c in ((7, 9, WHITE), (13, 3, GOLD), (19, 12, SKY), (24, 9, WHITE), (6, 13, PINK)):
        p.rect(x, y, 1, 4, c)
    return p.out()


def ram():
    g = ["............hh...", "...........hHwwh.", "..wwwwwwww.hhkww.", ".wwwwwwwwwwwwwwwn", ".wWwwWwwWwwrrww..", ".wwwwwwwwwwwr....",
         ".wwWwwWwwww.r....", "..wwwwwwww.......", "..k.k...k.k......", "..k.k...k.k......"]
    return grid(g, {"w": "#fbf6ea", "W": "#dcd2bc", "h": "#b8925a", "H": "#8a6a3a", "k": "#4a3a34", "n": "#e8a0a0", "r": TR})


def gold_pot():
    return grid(["..yYyyY..", ".yyYyyyy.", "kkkkkkkkk", ".kkkkkkk.", ".kkkkkkk.", ".kkkkkkk.", "..k...k.."], {"y": GOLD, "Y": "#e8a82a", "k": "#3a4048"})


def rainbow(r=34):
    p, cx = Pic(int(r * 2.6) + 2, r + 1), r * 1.3
    for k, c in enumerate((RED, ORANGE, GOLD, "#5fc07a", "#5b8def", VIOLET)):
        for a in range(0, 361):
            for h in (0, 0.5):
                t = math.radians(a / 2)
                p.dots([(cx - math.cos(t) * (r - k - h) * 1.3, r - math.sin(t) * (r - k - h))], c)
    p.im.putalpha(p.im.getchannel("A").point(lambda v: v * 170 // 255))
    return p.im


def diya(f):
    """f None: not lit."""
    if f is None:
        return grid([".......", ".......", "...k...", "b..k..b", "bbbbbbb", ".bbbbb."], {"b": "#b8562c", "k": "#5a3a26"})
    return grid([("...y...", "..y....")[f % 2], "..yWy..", "..oyo..", "b.....b", "bbbbbbb", ".bbbbb."], {"y": GOLD, "W": "#fff6c8", "o": "#ff9a3a", "b": "#b8562c"})


def rangoli():
    p = Pic(41, 14)
    for r, c in ((13, "#f0609a"), (11, GOLD), (9, "#3fae9a"), (6, WHITE), (4, VIOLET), (2, ORANGE)):
        p.d.ellipse((20 - r * 1.5, 7 - r * 0.5, 20 + r * 1.5, 7 + r * 0.5), fill=rgba(c))
    for k in range(12):
        a = math.pi * k / 6
        p.dots([(20 + math.cos(a) * 15, 7 + math.sin(a) * 5)], WHITE)
    return p.im


def turkey():
    p = Pic(21, 16)
    for k, c in enumerate(("#c8502c", "#f2a03a", "#8a4a2a", "#f2a03a", "#c8502c")):
        a = math.pi * (0.12 + k * 0.19)
        p.disc(round(10 + math.cos(a) * 8) - 3, round(9 - math.sin(a) * 7) - 2, 6, 6, c)
    p.disc(4, 6, 13, 10, "#7a4a2a").rect(9, 2, 3, 7, "#8a5a34").dots([(9, 3), (11, 3)], WHITE).dots([(10, 5)], "#f2a03a")
    return p.dots([(10, 6), (10, 7)], RED).dots([(8, 15), (12, 15)], "#f2a03a").out()


def picnic():
    p = Pic(34, 9)
    for y in range(9):
        for x in range(34):
            p.dots([(x, y)], "#e8504a" if (x // 3 + y // 3) % 2 else "#fff4ea")
    im = blank(36, 15)
    im.alpha_composite(p.out(), (0, 4))
    dango = grid([".pp.", ".pp.", "wwww", "wwww", ".gg.", ".gg.", "..s.", "..s."], {"p": "#f8a8c0", "w": WHITE, "g": "#a0cc6a", "s": "#a87c50"})
    im.alpha_composite(dango, (8, 0))
    im.alpha_composite(dango, (17, 2))
    return im


def rabbit_with_basket(f):
    basket = grid([".bbbb.", "bpybgb", "bbbbbb", ".bbbb."], {"b": "#a8743a", "p": PINK, "y": GOLD, "g": SKY})
    r = A.rabbit("ab"[f % 2])
    im = blank(16, 12)
    im.alpha_composite(r, (0, 12 - r.height))
    im.alpha_composite(basket, (8, 12 - basket.height))
    return im


def pool():
    p = Pic(27, 9).disc(0, 0, 27, 6, "#7fd0f4").rect(0, 3, 27, 5, "#f0609a").disc(2, 1, 23, 4, "#a8e4fa")
    for x in range(1, 26, 5):
        p.rect(x, 5, 2, 2, WHITE)
    return p.rect(14, 0, 3, 2, GOLD).dots([(17, 1)], ORANGE).out()


def leaf_pile(w, h, seed):
    r, p = random.Random(seed), Pic(w, h).poly([(0, h - 1), (w // 3, 0), (w * 2 // 3, 1), (w - 1, h - 1)], "#e08a34")
    for _ in range(w * 2):
        x, y = r.randrange(w), r.randrange(h)
        if p.im.getpixel((x, y))[3]:
            p.dots([(x, y)], r.choice(["#c8502c", "#f2c04a", "#a8562a"]))
    return p.out()


def mushroom():
    return grid(["..rrr..", ".rwrrr.", "rrrrwrr", "..www..", "..www.."], {"r": RED, "w": "#fff6ea"})


def squirrel(f):
    return grid(["bb.....", "bbb..b.", ".bb.bbb", ".bbbbkb", "..bbbbo" if f % 2 else "..bbbb.", "..bbbb.", "..b..b."], {"b": "#b8602c", "k": "#2b2020", "o": "#f2c04a"})


def feeder(f):
    im = Pic(13, 26).rect(6, 9, 2, 17, "#8a6040").poly([(6, 0), (0, 4), (12, 4)], "#c4504a").rect(2, 5, 1, 3, "#8a6040").rect(10, 5, 1, 3, "#8a6040").rect(0, 8, 13, 1, "#a87c50").out()
    ImageDraw.Draw(im).rectangle((5, 6, 7, 8), fill=rgba("#e8604a" if f % 2 else "#6a7aa8"))
    return im


def bat(f):
    return grid(["k..k.k..k", "kkkkkkkkk", ".kk.k.kk.", "........."] if f % 2 else [".........", ".kkkkkkk.", "kk.kkk.kk", "k...k...k"], {"k": "#8272b0"}, False)  # pale enough for a night sky


def full_moon():
    p = Pic(21, 21).disc(0, 0, 21, 21, "#fff2c0")
    return p.rect(6, 5, 3, 2, "#f0dc98").rect(13, 12, 3, 2, "#f0dc98").rect(8, 15, 3, 2, "#f0dc98").im


def burst(c, s):
    """A firework: 0 rising, 1 open, 2 wide, 3 gone to sparks."""
    p = Pic(25, 25)
    if s == 0:
        return p.dots([(12, 14 + k * 2) for k in range(5)], mix(c, WHITE, 0.5)).im
    rad = 11 * (0.45, 0.8, 1)[s - 1]
    for k in range(12):
        a = math.pi * k / 6
        for part in ((0.4, 0.7, 1) if s < 3 else (1,)):
            p.dots([(12 + math.cos(a) * rad * part, 12 + math.sin(a) * rad * part)], WHITE if part == 0.4 else c)
    return p.im


def soft_glow(c, r=12):
    im = blank(2 * r, 2 * r)
    for y in range(2 * r):
        for x in range(2 * r):
            d = math.hypot(x + 0.5 - r, y + 0.5 - r) / r
            if d < 1:
                im.putpixel((x, y), rgba(c)[:3] + (18 if d > 0.7 else 38 if d > 0.4 else 66,))
    return im


# ---------------------------------------------------------------- on the corridor's floor

def confetti(sweets):
    r, p = random.Random(5), Pic(64, 16)
    for k in range(30):
        p.dots([(r.randrange(64), r.randrange(16))], ("#f0609a", GOLD, "#5b8def", "#5fc07a", WHITE)[k % 5])
    if sweets:
        for k in range(5):
            x, y, c = k * 13 + r.randrange(6), r.randrange(4, 13), (RED, GOLD, SKY, LIME, PINK)[k]
            p.rect(x + 1, y, 2, 2, c).dots([(x, y), (x + 3, y + 1)], WHITE)
    return p.im


def floor_powder():
    im = blank(96, 16)
    for k, c in enumerate(("#ffb02a", "#f0609a", "#5fc07a")):
        im.alpha_composite(splash(c, k + 20, 6), (k * 32 + 6, 1 + k % 2 * 2))
    return im


# ---------------------------------------------------------------- output


def save_all(art, sizes):
    """Writes every picture; returns the names of the animated ones."""
    global A
    A = art
    live = []

    def still(name, im):
        art.save_still(name, im, sizes)

    def anim(name, draw, n=2, ms=320):
        art.save_anim(name, [draw(f) for f in range(n)], ms, sizes)
        live.append(name)

    for name in HATS:
        still(f"f-hat-{name}", hat(name))

    # The garden's own things through the year; "snow" is winter while it snows.
    leaves = {"spring": (("#f8b8d0", "#e88fb4"), (WHITE, "#f4c8dc")), "autumn": (("#ec8f3c", "#c8602c"), ("#f2c04a", "#d8902e"))}
    for season, ((b1, b2), (s1, s2)) in leaves.items():
        still(f"tree-big-{season}", swap(art.tree_big(), {LEAF: b1, SHADE: b2}))
        still(f"tree-{season}", swap(art.tree(), {LEAF: s1, SHADE: s2}))
    for season in ("winter", "snow"):
        still(f"tree-big-{season}", bare_tree(True, season == "snow"))
        still(f"tree-{season}", bare_tree(False, season == "snow"))
    for season, c in GRASS.items():
        if season != "summer":
            still(f"grass-path-{season}", swap(art.grass_path(), {"#8fc47a": c, "#76ad62": mix(c, "#50704a", 0.12 if season == "snow" else 0.3)}))
    still("bush-autumn", swap(art.bush(None), {"#5fb86a": "#c8923e", "#3f8a4a": "#a06a2c"}))
    still("bush-winter", swap(art.bush(None), {"#5fb86a": "#7a9a6a", "#3f8a4a": "#5e7a52"}))
    still("bush-snow", snow_cap(swap(art.bush(None), {"#5fb86a": "#7a9a6a", "#3f8a4a": "#5e7a52"}), 3))
    still("fence-snow", snow_cap(art.fence(), 1))
    still("doghouse-snow", snow_cap(art.doghouse(False)))
    still("doghouse-dog-snow", snow_cap(art.doghouse(True)))
    anim("f-petals", lambda f: drifting(["#fcd0e0", "#f8b8d0"], 4, f, 12), 12, 220)
    anim("f-petals-many", lambda f: drifting(["#fcd0e0", "#f8b8d0"], 11, f, 12), 12, 220)
    anim("f-leaves", lambda f: drifting(["#e08a34", "#c8502c", "#f2c04a"], 4, f, 12), 12, 220)

    # Hung along the walls: tiles.
    white = ("#ffd860",)  # warm, and all the same, unlike the git lamps
    anim("f-bulbs", lambda f: bulbs(white, f), 4)
    still("f-bulbs-off", bulbs(white))
    anim("f-bulbs-tr", lambda f: bulbs((TR, WHITE), f), 4)
    for name, colors in (("new-year", (GOLD, "#c4c8d4", "#5b6ad0")), ("bavaria", ("#6ab0f0", WHITE)), ("sweet", (PINK, GOLD, SKY, LIME)),
                         ("ireland", (GREEN, WHITE, ORANGE)), ("rainbow", RAINBOW), ("hanukkah", ("#3f6fd0", WHITE, "#c4c8d4")), ("germany", DE)):
        still(f"f-bunting-{name}", bunting(colors))
    still("f-streamers", streamers())
    still("f-hearts", hearts())
    still("f-greens", flower_chain(("#5fae5a", GOLD, "#4f9a50", WHITE, "#5fae5a", "#5b8def"), 36, 3, 2))
    still("f-marigolds", flower_chain(("#f28a1e", "#ffc23a"), 28, 5, 3))
    still("f-papel", papel())
    for lit in (True, False):
        end = "" if lit else "-off"
        still(f"f-lanterns{end}", lantern_line(lit))
        still(f"f-lanterns-orange{end}", lantern_line(lit, "#ff9a4a"))
        still(f"f-pumpkin{end}", pumpkin(lit))
        for k, (c, shape) in enumerate((("#f2702a", "round"), (GOLD, "star"), ("#e8504a", "round"), (SKY, "star"), (LIME, "round"), (TR, "round"), ("#f8f4ea", "round"))):
            still(f"f-stick-{k + 1}{end}", stick_lantern(c, shape, lit))

    # On the walls and the hall's door.
    still("f-web-l", web(False))
    still("f-web-r", web(True))
    still("f-lantern-red", red_lantern())
    still("f-lantern-night", night_lantern())
    for k in range(12):
        still(f"f-scroll-{k}", scroll(k))
    still("f-gate", gate())
    still("f-advent-calendar", advent_calendar())
    for k, c in enumerate(("#f0609a", "#3fbfd0", "#ffb02a")):
        still(f"f-splash-{k + 1}", splash(c, k))
    still("f-pretzel", pretzel())
    still("f-ghost", ghost())
    still("f-radiator", radiator())
    still("f-wreath", door_wreath())
    still("f-ginger-heart", ginger_heart())
    still("f-knot", grid(["...r...", "...r...", "..rrr..", ".rryrr.", "rryryrr", ".rryrr.", "..rrr..", "...y...", "..rrr..", "..r.r..", "..r.r.."], {"r": "#e0342e", "y": GOLD}))
    still("f-heart", heart("#f0609a"))
    still("f-clover", clover())
    still("f-flag-tr", tr_flag())
    still("f-eye-beads", grid(["..bb..bb..bb..", ".bWWbbWWbbWWb.", ".bWkbbWkbbWkb.", "..bb..bb..bb.."], {"b": "#2f6fc8", "W": WHITE, "k": "#16306a"}))

    # In the waiting room.
    anim("f-tree", xmas_tree, 4)
    anim("f-tree-gifts", tree_with_gifts, 4)
    still("f-table-wreath-0", table(27, (wreath(0, 0), 2)))
    for n in range(1, 5):
        anim(f"f-table-wreath-{n}", lambda f, n=n: table(27, (wreath(n, f), 2)))
    for n in range(1, 9):
        anim(f"f-table-hanukkah-{n}", lambda f, n=n: table(33, (hanukkiah(n, f), 3)))
    for name, w, things in (
            ("berliner", 26, ((berliner(), 3),)), ("stein", 24, ((stein(), 3), (stein(), 14))), ("weckmann", 24, ((weckmann(), 3), (weckmann(), 14))),
            ("pide", 28, ((pide(), 2), (tea(), 22))), ("sweets", 34, ((candy_bowl(), 2), (baklava(), 15))),
            ("baklava", 34, ((baklava(), 2), (tea(), 22), (tea(), 28))), ("nowruz", 34, ((grass_pot(), 2), (egg(*EGGS[0]), 14), (egg(*EGGS[1]), 20), (tea(), 28))),
            ("mooncakes", 28, tuple((mooncake(), 2 + k * 9) for k in range(3))), ("pies", 28, ((pie("#e08a3a"), 3), (pie("#c84a4a"), 16))),
            ("may-punch", 26, ((may_punch(), 3), (grid(["w.w", "yyy", ".w.", "www"], {"y": "#e4ec9a", "w": "#cfe8f4"}), 18))),
            ("pizza", 26, ((pizza(), 3),))):
        still(f"f-table-{name}", table(w, *things))
    anim("f-table-cake", lambda f: table(26, (cake(f), 4)))
    anim("f-ofrenda", ofrenda)
    still("f-pizza-boxes", pizza_boxes())
    for name, a, b in (("gold", GOLD, "#c4c8d4"), ("love", "#e8405a", "#f8a0b8"), ("party", "#f0609a", SKY)):
        still(f"f-balloons-{name}", beside(balloon(a), balloon(b, 10)))
    still("f-egg-tree", egg_tree())
    still("f-pumpkin-whole", pumpkin(None))
    still("f-powders", beside(*(powder(c) for c in ("#f0609a", "#ffb02a", "#5fc07a", "#7a6ae0"))))
    still("f-umbrellas", umbrellas())

    # On the desks.
    still("f-desk-rose", rose())
    still("f-desk-letter", letter())
    still("f-desk-carnation", carnation())
    still("f-desk-envelope", red_envelope())
    still("f-desk-dreidel", dreidel())
    still("f-desk-tea", tea())
    still("f-desk-rainbow", desk_flag(RAINBOW))
    still("f-desk-germany", desk_flag(DE))
    anim("f-desk-fan", fan, 2, 120)
    anim("f-desk-mug", steaming_mug, 4, 300)

    # In the garden.
    still("f-snowman", snowman())
    still("f-maypole", maypole())
    anim("f-maibaum", maibaum, 2, 500)
    anim("f-fire", fire, 2, 220)
    still("f-wish-bush", wish_bush())
    still("f-ram", ram())
    still("f-gold-pot", gold_pot())
    still("f-rainbow", rainbow())
    anim("f-diya", diya, 2, 260)
    still("f-diya-off", diya(None))
    still("f-rangoli", rangoli())
    still("f-turkey", turkey())
    still("f-picnic", picnic())
    anim("f-rabbit-basket", rabbit_with_basket, 2, 600)
    for k, (a, b) in enumerate(EGGS):
        still(f"f-egg-{k + 1}", egg(a, b))
    for name, flag in (("tr", tr_flag(21, 14)), ("rainbow", stripes(RAINBOW, 21, 12)), ("germany", stripes(DE, 21, 12))):
        still(f"f-pole-{name}", pole_flag(flag))
    still("f-pool", pool())
    still("f-leaf-pile-1", leaf_pile(22, 6, 1))
    still("f-leaf-pile-2", leaf_pile(15, 5, 4))
    still("f-mushroom", mushroom())
    anim("f-squirrel", squirrel, 2, 400)
    anim("f-feeder", feeder, 2, 700)
    anim("f-bat", bat, 2, 200)
    still("f-moon", full_moon())
    for k, c in enumerate(("#ff6a8a", GOLD, "#7fe0ff", "#ff5a5a", LIME)):
        for s in range(4):
            still(f"f-burst-{k + 1}-{s}", burst(c, s))
    still("f-glow", soft_glow("#ffa040"))
    # The office cat in black, for Halloween: the same poses as build-assets.py's.
    dark = {"#5a5a66": "#23232e", "#44444e": "#16161e"}
    black = lambda im: swap(im, dark)
    flip = lambda im: im.transpose(Image.FLIP_LEFT_RIGHT)
    for side, turn in (("r", lambda im: im), ("l", flip)):
        art.save_anim(f"black-cat-{side}", [turn(black(art.cat(p))) for p in "aaaabbbb"], 500, sizes)
        live.append(f"black-cat-{side}")
        art.save_strip(f"black-cat-walk-{side}", [turn(black(art.cat_walk(p))) for p in "ab"], 200, sizes)
    still("black-cat-sleep", black(art.cat("sleep")))

    # On the corridor's floor: tiles.
    still("f-confetti", confetti(False))
    still("f-confetti-sweets", confetti(True))
    still("f-floor-powder", floor_powder())

    # What the janitor carries.
    still("f-sack", Pic(12, 11).disc(0, 2, 12, 9, "#a8743a").rect(4, 0, 5, 3, "#c08a4c").out())
    still("f-drum", Pic(11, 8).disc(0, 0, 11, 8, "#f4ead4").rect(3, 0, 5, 8, TR).rect(3, 0, 1, 8, GOLD).rect(7, 0, 1, 8, GOLD).out())
    return live
