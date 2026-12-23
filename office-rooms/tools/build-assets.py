# Builds the office rooms' pictures from text grids: the people (characters.py)
# and the furniture (below). Run from anywhere, with Python 3 and Pillow:
#
#   python3 office-rooms/tools/build-assets.py
#
# Writes office-rooms/assets/<name>@4x.<ext> and @6x: one art pixel is 4 or 6
# image pixels, so the mod draws them pixel for pixel at 2 or 3 px per art pixel
# on a 2x display. Animations are animated WebP, stills PNG. It also writes
# office-rooms/assets.js with each picture's size in art pixels.
import json
import shutil
import sys
from pathlib import Path
from PIL import Image, ImageOps

import characters as C
import festive

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets"
SCALES = (4, 6)
OUTLINE = C.OUTLINE
# The sidebar's space colours (ANSI slots), as the mod maps them; "plain" for the rest.
MARK = {"ansi1": "#d9649a", "ansi2": "#3fae6a", "ansi3": "#e3814f", "ansi4": "#5b8def",
        "ansi5": "#8b7cf6", "ansi6": "#22a99a", "plain": "#9aa0aa"}
PEOPLE_PER_OUTFIT = 6
# Animations the mod uses, with their frame time in ms (from characters.ANIMATIONS).
PEOPLE_ANIMS = ("idle", "wave", "cheer", "walk", "run", "sleep", "chat", "sip", "munch", "play", "wait",
                "slump", "shock", "scratch", "trudge")
# Of these, the ones that go on while the window isn't focused (see save_strip):
# who crosses the floor, and who waves for you, next to a "!" that moves anyway.
# The rest stand still then, so a quiet office doesn't keep the window drawing.
PEOPLE_STRIPS = ("walk", "run", "wave", "trudge")


def rgba(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4)) + (255,)


def tint(hexs, white):
    r, g, b, _ = rgba(hexs)
    mix = lambda c: round(c + (255 - c) * white)
    return "#%02x%02x%02x" % (mix(r), mix(g), mix(b))


def sprite(grid, colors, outline=True):
    """A grid of letters -> an RGBA image, with a 1px outline around it."""
    pad = 1 if outline else 0
    w, h = max(len(r) for r in grid) + 2 * pad, len(grid) + 2 * pad
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    for y, row in enumerate(grid):
        for x, ch in enumerate(row):
            if ch != ".":
                im.putpixel((x + pad, y + pad), rgba(colors[ch]))
    if not outline:
        return im
    out = im.copy()
    for y in range(h):
        for x in range(w):
            if im.getpixel((x, y))[3]:
                continue
            if any(0 <= x + dx < w and 0 <= y + dy < h and im.getpixel((x + dx, y + dy))[3]
                   for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                out.putpixel((x, y), rgba(OUTLINE))
    return out

# ---------------------------------------------------------------- furniture


def desk(width=32):
    """Seen from the visitor's side: the top from slightly above, a front edge, a
    plain back panel (the drawers face whoever sits there) and two legs."""
    grid = ["h" * width] + ["t" * width] * 3 + ["T" * width] + ["f" * width] * 4 + ["F" * width]
    for _ in range(4):
        grid.append("fF" + "." * (width - 4) + "Ff")
    return sprite(grid, {"h": "#f6dcae", "t": "#ecc892", "T": "#c99a62", "f": "#d6a86f", "F": "#b88a54"})


def clutter(kind):
    """What piles up on a desk over a long session."""
    grids = {
        "papers": (["..wwwwww", ".Wwwwwwww", "WWWWWWWW."], {"w": "#fbfaf6", "W": "#d8d4ca"}),
        "mug": (["mmmm.", "mmmmm", "mmmmm", "mmm.."], {"m": "#e86a6a"}),
        "books": (["rrrrrrrr", "bbbbbbb.", ".yyyyyyy", "gggggggg"],
                  {"r": "#e0504a", "b": "#4a6cc0", "y": "#f2c84b", "g": "#5fb86a"}),
        "phone": (["kkkkk", "kuukk"], {"k": "#2b2d36", "u": "#7fe0ff"}),
        "folder": ([".ff......", "fffffffff", "fffffffff"], {"f": "#e8c070"}),
        "stack": ([".wwwwwww.", "WWWWWWWW.", ".wwwwwwww", "WWWWWWWW.", "wwwwwwww.", "WWWWWWWWW"],
                  {"w": "#fbfaf6", "W": "#d8d4ca"}),
        "ball": ([".ww.", "wWww", "wwWw", ".ww."], {"w": "#fbfaf6", "W": "#c8c2b4"}),
        "mug2": (["mmmm.", "mmmmm", "mmmmm", "mmm.."], {"m": "#5b8def"}),
    }
    rows, colors = grids[kind]
    width = max(len(r) for r in rows)
    return sprite([r.ljust(width, ".") for r in rows], colors)


def book_pile(rows):
    """Books stacked on the floor, each a little off the last."""
    colors = "rbygpo"
    g = []
    for i in range(rows):
        c = colors[(i * 5 + rows) % len(colors)]
        off = (i * 7 + rows) % 2
        width = 7 - (i % 2)
        row = "." * off + c * width
        g.append(row.ljust(8, "."))
        g.append(row.replace(c, c.upper()).ljust(8, "."))
    return sprite(g, {"r": "#e0504a", "R": "#b83a36", "b": "#4a6cc0", "B": "#36529a", "y": "#f2c84b", "Y": "#c9a032",
                      "g": "#5fb86a", "G": "#3f8a4a", "p": "#a070d0", "P": "#7a50a8", "o": "#f08a4a", "O": "#c46a32"})


SIGN_COLORS = {"k": "#3b2a2a", "f": "#6e4a30", "w": "#b8834a", "W": "#a57440", "n": "#e8d8a8", "c": "#8a8f98", "C": "#5a5f68"}


def sign_piece(part):
    """A wooden sign, in three pieces: its left end, a middle that tiles, its right end.
    11 rows: outline, frame, seven of wood with grain, frame, outline."""
    if part == "m":
        rows = ["kkkk", "ffff"] + ["wwww", "WWWw", "wwww", "wwww", "wWWW", "wwww", "wwww"] + ["ffff", "kkkk"]
    else:
        rows = [".kkk", "kfff"] + ["kfnw", "kfww", "kfww", "kfww", "kfww", "kfww", "kfnw"] + ["kfff", ".kkk"]
        if part == "r":
            rows = [r[::-1].replace("n", "n") for r in rows]
    return sprite(rows, SIGN_COLORS, outline=False)


def chain():
    """A link of chain, 3x4, tiling downwards."""
    return sprite([".c.", "c.c", "c.c", ".C."], SIGN_COLORS, outline=False)


def waste_bin(level):
    """A metal bin: empty, half full, full, or overflowing with paper."""
    g = ["............", "mmmmmmmmmmmm", ".MmmmmmmmmM.", ".MmMmmMmmMM.", ".MmMmmMmmMM.", ".MmMmmMmmMM.",
         ".MmMmmMmmMM.", ".MmMmmMmmMM.", ".MmMmmMmmMM.", ".MMMMMMMMMM."]
    g = [list(r) for r in g]
    if level >= 1:
        for x in (3, 4, 7, 8):
            g[1][x] = "w"
    if level >= 2:
        g[0] = list("..wwW.wwW...")
        g[1] = list("mwwwwwwWwwmm")
    if level >= 3:
        g.insert(0, list("....w..W.w.."))
        g[1] = list(".wWwwWwwwWw.")
    return sprite(["".join(r) for r in g], {"m": "#a8b0bc", "M": "#7a828e", "w": "#fbfaf6", "W": "#d8d4ca"})


def trash_bag():
    g = ["..kk..", ".bbbb.", "bbbbbb", "bBbbbb", "bBbbbb", ".bbbb."]
    return sprite(g, {"k": "#2b2d36", "b": "#3a3f4a", "B": "#565c6a"})


def chair_back(color):
    grid = ["..aaaaaaaaaaaa..", ".aaaaaaaaaaaaaa."] + ["a" * 16] * 4 + ["A" * 16] * 4
    return sprite(grid, {"a": tint(color, 0.25), "A": tint(color, 0.05)})


def laptop(lit):
    grid = ["gggggggggggg", "gggggLLggggg", "gggggggggggg", "GGGGGGGGGGGG"]
    return sprite(grid, {"g": "#c9ced8", "G": "#a7adba", "L": "#9fe6ff" if lit else "#b6bcc8"})


WINDOW_SKIES = {
    "day": ("#bfe4f6", "#d8f0fa"),
    "dusk": ("#e88a7a", "#f6c27a"),
    "night": ("#1e2747", "#2c3864"),
}


OVERCAST = {
    "day": ("#b4c0ca", "#c6cfd6"),
    "dusk": ("#a8949a", "#bca8a4"),
    "night": ("#262c3c", "#2e3446"),
}
WEATHERS = ("clear", "clouds", "rain", "snow", "fog", "storm")
WEATHER_FRAMES = {"rain": 4, "storm": 8, "snow": 6}


def window(when="day", weather="clear", frame=0):
    """A window with the sky of the time of day and the weather: by day a sun when
    it's clear; at night a moon and stars; clouds, rain, snow, fog or a storm
    (rain with a flash of lightning) in the panes. `frame`: of the falling rain
    or snow."""
    overcast = weather != "clear"
    top, low = (OVERCAST if overcast else WINDOW_SKIES)[when]
    flash = weather == "storm" and frame == 5
    if flash:
        top, low = "#e8eef8", "#f4f6fa"
    grid = ["b" * 20]
    for y in range(12):
        sky = "ssssssss" if y < 7 else "SSSSSSSS"
        grid.append("b" + sky + "bb" + sky + "b")
    grid += ["b" * 20, "p" * 20]
    grid = [list(r) for r in grid]
    panes = [x for x in range(1, 19) if x not in (9, 10)]

    def put(x, y, c):
        if x in panes and 1 <= y <= 12:
            grid[y][x] = c

    if weather == "clear":
        if when == "night":
            for x, y in ((3, 2), (7, 5), (13, 3), (17, 7), (4, 9)):
                put(x, y, "*")
            for x, y in ((14, 6), (15, 6), (14, 7), (15, 7), (16, 7), (15, 8)):
                put(x, y, "m")
        elif when == "dusk":
            for x in range(12, 18):
                if 13 <= x <= 16:
                    put(x, 11, "u")
            for x in range(13, 17):
                put(x, 12, "u")
        else:
            # The sun, high in the right pane, with a ray or two.
            for x, y in ((14, 2), (15, 2), (13, 3), (14, 3), (15, 3), (16, 3), (13, 4), (14, 4), (15, 4), (16, 4), (14, 5), (15, 5)):
                put(x, y, "u")
            for x, y in ((12, 2), (17, 2), (12, 6), (17, 6)):
                put(x, y, "U")
    if weather in ("clouds", "rain", "storm", "snow"):
        # Clouds across the top of both panes.
        for x, y in ((2, 2), (3, 2), (4, 2), (1, 3), (2, 3), (3, 3), (4, 3), (5, 3), (6, 3), (12, 3), (13, 3), (14, 3),
                     (11, 4), (12, 4), (13, 4), (14, 4), (15, 4), (16, 4), (17, 4)):
            put(x, y, "c")
        if weather == "clouds":
            for x, y in ((5, 7), (6, 7), (4, 8), (5, 8), (6, 8), (7, 8), (8, 8)):
                put(x, y, "c")
    if weather in ("rain", "storm"):
        for i, (x, y0) in enumerate(((2, 5), (5, 8), (7, 4), (12, 7), (15, 5), (17, 9), (3, 11), (13, 11))):
            y = 5 + (y0 + frame * 3) % 8
            put(x, y, "r")
            put(x, y + 1, "r")
    if weather == "snow":
        for i, (x, y0) in enumerate(((2, 0), (6, 3), (4, 6), (12, 1), (16, 4), (14, 7), (8, 2), (11, 5))):
            y = 5 + (y0 + frame) % 8
            put(x + (1 if (frame + i) % 3 == 0 else 0), y, "w")
    if weather == "fog":
        for y in (4, 5, 8, 9, 11):
            for x in panes:
                if (x + y) % 5:
                    put(x, y, "f")
    colors = {"b": "#fffaf2", "s": top, "S": low, "p": "#e8d8bc", "*": "#fff6c8", "m": "#f4ecc8", "u": "#ffd36a",
              "U": "#ffe9a0", "c": "#5a6074" if when == "night" else "#f4f6f8", "r": "#8fa8d0" if when != "night" else "#7080a8",
              "w": "#ffffff", "f": "#e2e6ea" if when != "night" else "#4a5060"}
    return sprite(["".join(r) for r in grid], colors)


def sky_thing(kind):
    """The garden's sky: the sun, the moon, a star, a cloud (light or dark)."""
    grids = {
        "sun": ["...uu...", ".uuuuuu.", ".uuuuuu.", "uuuuuuuu", "uuuuuuuu", ".uuuuuu.", ".uuuuuu.", "...uu..."],
        "moon": ["..mmm.", ".mm...", "mm....", "mm....", "mm....", ".mm...", "..mmm."],
        "cloud": ["......cccc..........", "....cccccccc..ccc...", "..cccccccccccccccc..",
                  ".cccccccccccccccccccc", "cccccccccccccccccccc", ".CCCCCCCCCCCCCCCCCC."],
    }
    colors = {"u": "#ffd36a", "m": "#f4ecc8", "c": "#f8f9fb", "C": "#dde2e8"}
    if kind == "cloud-dark":
        kind, colors = "cloud", {"c": "#8a92a2", "C": "#727a8a"}
    if kind == "star":
        return sprite([".s.", "sss", ".s."], {"s": "#fff6c8"}, outline=False)
    return sprite(grids[kind], colors, outline=(kind != "cloud"))


def falling(kind, frame, frames):
    """A 16x16 tile of rain or snow, `frame` of `frames`: it falls one tile in a loop."""
    im = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    drops = ((1, 0), (6, 9), (11, 4), (14, 12), (4, 13), (9, 6))
    step = 16 / frames
    for i, (x, y0) in enumerate(drops):
        y = int(y0 + frame * step) % 16
        if kind == "rain":
            for d in range(3):
                im.putpixel((x, (y + d) % 16), (200, 216, 240, 200))
        else:
            xx = (x + (1 if (frame + i) % 4 < 2 else 0)) % 16
            im.putpixel((xx, y), (255, 255, 255, 235))
    return im


def glow(w, h, shape):
    """Lamp light as see-through bands, drawn over the dimmed scene: a cone under a
    ceiling lamp ("cone") or a pool on the ground under a street lamp ("pool")."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    bands = (34, 22, 12)
    for y in range(h):
        for x in range(w):
            if shape == "cone":
                # Wider further down, brighter near the middle.
                half = 3 + (w / 2 - 3) * y / (h - 1)
                off = abs(x + 0.5 - w / 2) / half
                if off > 1:
                    continue
                band = 0 if off < 0.4 else 1 if off < 0.75 else 2
                fade = 1 - 0.5 * y / h
            else:
                off = ((x + 0.5 - w / 2) / (w / 2)) ** 2 + ((y + 0.5 - h / 2) / (h / 2)) ** 2
                if off > 1:
                    continue
                band = 0 if off < 0.3 else 1 if off < 0.65 else 2
                fade = 1
            im.putpixel((x, y), (255, 226, 150, round(bands[band] * fade * 2.2)))
    return im


def plant():
    grid = ["...g..g...", "..ggggggg.", ".gGggGgggg", "gggGgggGgg", ".ggggGggg.", "..gGgggg..",
            "...pppp...", "..pppppp..", "..pppppp..", "...pPPp...", "...PPPP..."]
    return sprite(grid, {"g": "#6cbf6a", "G": "#4f9a50", "p": "#e08a68", "P": "#c46e50"})


COUCH_SEATS = 3
SEAT_W = 22


def floor_deco(kind):
    """Things standing on the floor: a tall plant, a cactus, a pot of flowers, a
    floor lamp (lit at night)."""
    if kind == "tall":
        g = ["....g..g....", "..gGgggGgg..", ".ggggGgggGg.", "gGgggggGgggg", ".ggGgggggGg.", "gggggGgggggg",
             ".gGggggGggg.", "..ggggGggg..", "....gggg....", ".....tt.....", ".....tt.....", ".....tt.....",
             "...pppppp...", "...pPPPPp...", "...pppppp...", "....pppp...."]
        return sprite(g, {"g": "#5fb86a", "G": "#3f8a4a", "t": "#7a5a3c", "p": "#e8e2d6", "P": "#cfc6b4"})
    if kind == "cactus":
        g = ["...cc...", "...cC...", "c..cc...", "cc.cC..c", ".cccc.cc", "...cccc.", "...cC...",
             "..pppp..", ".pPPPPp.", ".pppppp."]
        return sprite(g, {"c": "#6cbf6a", "C": "#4f9a50", "p": "#e08a68", "P": "#c46e50"})
    if kind == "flowers":
        g = [".y..r..y", "yYyrRryY", ".y.grg.y", "..g.g.g.", "...ggg..", ".pppppp.", ".pPPPPp.", "..pppp.."]
        return sprite(g, {"y": "#ffd36a", "Y": "#e0a838", "r": "#f08aa8", "R": "#d06c8c", "g": "#5fb86a",
                          "p": "#7fa8f0", "P": "#5a80d0"})
    # a floor lamp
    g = [".ssss.", "ssssss", "ssssss", "..bb..", "..kk..", "..kk..", "..kk..", "..kk..", "..kk..", "..kk..",
         "..kk..", "..kk..", "..kk..", "..kk..", "..kk..", "..kk..", "..kk..", ".kkkk."]
    return sprite(g, {"s": "#f6e7c8", "b": "#fff3b0", "k": "#5a5048"})


def tv(frame):
    """A TV on a low cabinet with a game console (34x24). frame: "off", or "a"/"b"/"c"
    for a little platformer running on the screen."""
    w = 34
    g = [["b"] * w for _ in range(15)]
    for y in range(1, 14):
        for x in range(1, w - 1):
            g[y][x] = "o" if frame == "off" else "s"
    if frame != "off":
        k = "abc".index(frame)
        for y in range(10, 14):  # ground
            for x in range(1, w - 1):
                g[y][x] = "G" if y == 10 else "D"
        for x in range(3 + k * 4, 6 + k * 4):  # a block to jump on
            for y in range(7, 10):
                g[y][x] = "y"
        hx, hy = 12 + k * 3, (6, 4, 6)[k]  # the hero, mid-jump in the middle frame
        for y in range(hy, hy + 3):
            for x in range(hx, hx + 2):
                g[y][x] = "r"
        for x, y in ((25 - k * 2, 3), (28 - k, 5)):  # coins
            g[y][x] = "y"
        for x in range(20 - k * 3, 24 - k * 3):  # a cloud drifting left
            g[2][x] = "w"
    rows = ["".join(r) for r in g]
    rows += ["..............bb................"[:w].ljust(w, ".")]
    rows += ["." + "c" * (w - 2) + "."] + ["." + "C" * 4 + "kkkkkkkk" + "C" * (w - 14) + "."]
    rows += ["." + "c" * (w - 2) + "."] * 4 + ["." + "C" * (w - 2) + "."]
    return sprite(rows, {"b": "#2b2d36", "o": "#3a3f4a", "s": "#7fc8f4", "G": "#5fb86a", "D": "#a8744a",
                         "y": "#ffd36a", "r": "#e0504a", "w": "#ffffff", "c": "#a8744a", "C": "#8f5f3a",
                         "k": "#2b2d36"})


def beanbag(color, shade):
    """A beanbag to sit on, low and slouchy (22x9)."""
    g = ["....bbbbbbbbbbbbbb....", "..bbbbbbbbbbbbbbbbbb..", ".bbbbBBbbbbbbbbBBbbbb.", "bbbbbbbbbbbbbbbbbbbbbb",
         "bbbbbbbbbbbbbbbbbbbbbb", "BbbbbbbbbbbbbbbbbbbbbB", ".BBBBBBBBBBBBBBBBBBBB."]
    return sprite(g, {"b": color, "B": shade})


def couch():
    """The couch without its armrests (behind the sitters) and the armrests (over them)."""
    w = COUCH_SEATS * SEAT_W + 10
    body, arms = [], []
    for y in range(18):
        if y < 8:
            body.append(".." + ("a" if y < 6 else "A") * (w - 4) + "..")
        elif y < 11:
            body.append(".." + "c" * (w - 4) + "..")
        elif y < 16:
            body.append(".." + "C" * (w - 4) + "..")
        else:
            body.append("..l" + "." * (w - 6) + "l..")
        if y == 5:
            arms.append(".rrr" + "." * (w - 8) + "rrr.")
        elif 5 < y < 16:
            arms.append("rrrr" + "." * (w - 8) + "rrrr")
        else:
            arms.append("." * w)
    colors = {"a": "#a6c8b0", "A": "#8fb39a", "c": "#c2dcc8", "C": "#97bba2", "r": "#86ab92", "l": "#7a5a3c"}
    return sprite(body, colors), sprite(arms, colors)


BUBBLE = [".wwwwwww.", "wwwwwwwww", "wwwwwwwww", "wwwwwwwww", "wwwwwwwww", "wwwwwwwww",
          ".wwwwwww.", "..ww.....", "..w......"]


def bubble(kind):
    g = [list(r) for r in BUBBLE]
    if kind == "alert":
        for y in (1, 2, 3, 5):
            g[y][4] = "x"
    else:
        for x, y in ((6, 1), (5, 2), (6, 2), (4, 3), (5, 3), (2, 3), (3, 4), (4, 4), (2, 2)):
            g[y][x] = "x"
    return sprite(["".join(r) for r in g], {"w": "#ffffff", "x": "#e0504a" if kind == "alert" else "#3aa05a"})


# When a model doesn't answer: an empty battery over who is out of quota; sparks, smoke
# and a "?!" when the laptop blows up; a rain cloud for the way to the waiting room.
def battery(lit):
    red = "r" if lit else "w"
    side, end = f"w{red}{red}" + "w" * 11 + "..", f"w{red}{red}" + "w" * 11 + "kk"
    return sprite(["w" * 14 + "..", side, end, end, side, "w" * 14 + ".."], {"w": "#ffffff", "r": "#e0403a", "k": "#3b2a2a"})


def puzzled():
    g = [list(r) for r in BUBBLE]
    for x, y in ((2, 1), (3, 1), (4, 2), (3, 3), (3, 5), (6, 1), (6, 2), (6, 3), (6, 5)):
        g[y][x] = "x"
    return sprite(["".join(r) for r in g], {"w": "#ffffff", "x": "#e0504a"})


def sparks(frame):
    """Sparks flying up out of the laptop, `frame` of 4, further each time."""
    im = Image.new("RGBA", (38, 16), (0, 0, 0, 0))
    # Mostly to the sides, so the face stays in view: from the laptop's edges outward.
    rays = ((-4, -3), (-3, -4), (-4, -1), (-2, -2), (4, -3), (3, -4), (4, -1), (2, -2))
    for i, (dx, dy) in enumerate(rays):
        t = (frame + 3 * i) % 4
        x, y = (12 if dx < 0 else 25) + dx * t, 14 + dy * t + (t * t) // 2
        color = ("#ffffff", "#fff07a", "#ffc030", "#f0702a")[t]
        for px, py in ((x, y), (x + 1, y), (x, y + 1), (x + 1, y + 1)) if t < 2 else ((x, y), (x + 1, y)):
            if 0 <= px < 38 and 0 <= py < 16:
                im.putpixel((px, py), rgba(color))
    return im


def smoke(frame):
    """Puffs rising and spreading, `frame` of 6."""
    im = Image.new("RGBA", (20, 24), (0, 0, 0, 0))
    for k in range(3):
        t = (frame + 2 * k) % 6
        r = 2 + t * 0.5
        cx, cy = 10 + (1.5 if (t + k) % 4 < 2 else -1.5) * (t / 3), 21 - t * 3.4
        for y in range(24):
            for x in range(20):
                if (x - cx) ** 2 + (y - cy) ** 2 <= r * r:
                    im.putpixel((x, y), rgba("#8a8a92" if (x - cx) + (y - cy) > r * 0.4 else "#a6a6ae"))
    return im


def rain_cloud(frame):
    """A small dark cloud, raining, `frame` of 3."""
    rows = [".....lll........", "...lllccc.lll...", "..llccccclcccc..", ".lccccccccccccc.",
            "lccccccccccccccc", "cccCcccccCccccCc", ".CCCCCCCCCCCCCC."]
    top = sprite(rows, {"l": "#a4acba", "c": "#8a92a2", "C": "#6c7484"})
    im = Image.new("RGBA", (18, 16), (0, 0, 0, 0))
    im.paste(top, (0, 0))
    for i, x in enumerate((3, 7, 11, 14)):
        y = 9 + (2 * frame + 3 * i) % 6
        for d in range(2):
            if y + d < 16:
                im.putpixel((x, y + d), rgba("#5aa0e8"))
    return im


def zzz():
    """Three Zs, growing as they rise: white with thick strokes and an outline, so they
    read on any wall and apart from the nook's blue curtains."""
    big = ["zzzzzzz", "zzzzzzz", "....zz.", "...zz..", "..zz...", "zzzzzzz", "zzzzzzz"]
    mid = ["zzzzz", "...zz", "..zz.", ".zz..", "zzzzz"]
    small = ["zzzz", "..z.", ".z..", "zzzz"]
    g = [["."] * 18 for _ in range(14)]
    for rows, ox, oy in ((big, 11, 0), (mid, 5, 5), (small, 0, 10)):
        for y, row in enumerate(rows):
            for x, ch in enumerate(row):
                if ch != ".":
                    g[oy + y][ox + x] = ch
    return sprite(["".join(r) for r in g], {"z": "#ffffff"})


def floor_wood():
    """A 48x16 tile of the rooms' wooden floor (no outline)."""
    w, h = 48, 16
    g = [["t"] * w for _ in range(h)]
    for n, y in enumerate((4, 9, 14)):
        g[y] = ["s"] * w
        off = 0 if n % 2 else 12
        for x in range(off, w, 24):
            for yy in range(y - 4, y):
                g[yy][x] = "s"
    return sprite(["".join(r) for r in g], {"t": "#dcb68c", "s": "#c9a173"}, outline=False)


def floor_corridor():
    """A 32x16 tile of the corridor's floor (no outline)."""
    w, h = 32, 16
    g = [["t"] * w for _ in range(h)]
    for x in range(0, w, 8):
        for y in range(h):
            g[y][x] = "s"
    g[8] = ["s"] * w
    return sprite(["".join(r) for r in g], {"t": "#ece6da", "s": "#ddd5c4"}, outline=False)

# ---------------------------------------------------------------- decorations


def picture(kind):
    """A small framed picture (18x13): hills, a sunset, shapes, a cat, a mountain, a
    planet, a flower, a wave, a heart or stripes."""
    w, h = 16, 11
    g = [["." for _ in range(w)] for _ in range(h)]
    for y in range(h):
        for x in range(w):
            if kind == "hills":
                g[y][x] = "s" if y < 5 else "g" if (y - 5) * 3 > abs(x - 5) * 1 or y > 7 else "s"
                if y >= 6 and abs(x - 11) < y - 4:
                    g[y][x] = "G"
                if (x, y) in ((3, 1), (4, 1), (2, 2), (3, 2), (4, 2), (5, 2)):
                    g[y][x] = "c"
            elif kind == "sunset":
                g[y][x] = "o" if y < 3 else "p" if y < 6 else "w"
                if (x - 8) ** 2 + (y - 6) ** 2 < 7 and y < 7:
                    g[y][x] = "y"
                if y >= 7:
                    g[y][x] = "W" if (x + y) % 4 else "w"
            elif kind == "shapes":
                g[y][x] = "b"
                if (x - 5) ** 2 + (y - 5) ** 2 < 9:
                    g[y][x] = "y"
                if 9 <= x <= 13 and 2 <= y <= 8 and x - 9 <= (y - 2):
                    g[y][x] = "r"
            elif kind == "mountain":
                g[y][x] = "s"
                peak = 7 - abs(x - 7)  # height of the slope at x
                if y >= 9 - peak:
                    g[y][x] = "c" if y <= 9 - peak + 1 and peak > 4 else "m"
                if y >= 9:
                    g[y][x] = "g"
            elif kind == "planet":
                g[y][x] = "n"
                if (x * 7 + y * 3) % 17 == 0:
                    g[y][x] = "c"
                if (x - 8) ** 2 + (y - 5) ** 2 < 10:
                    g[y][x] = "o"
                if y == 5 and 2 <= x <= 14 and not (6 <= x <= 10):
                    g[y][x] = "y"
                if y == 6 and x in (3, 13):
                    g[y][x] = "y"
            elif kind == "flower":
                g[y][x] = "b"
                if x == 8 and y >= 5:
                    g[y][x] = "g"
                if (x, y) in ((9, 8), (10, 7)):
                    g[y][x] = "G"
                if (x - 8) ** 2 + (y - 3) ** 2 < 8:
                    g[y][x] = "p"
                if (x - 8) ** 2 + (y - 3) ** 2 < 2:
                    g[y][x] = "y"
            elif kind == "wave":
                g[y][x] = "s" if y < 4 else "w"
                crest = 4 + round(2 * __import__("math").sin(x / 2.5))
                if y == crest or (y == crest + 1 and x % 3 == 0):
                    g[y][x] = "c"
                if y > crest + 1:
                    g[y][x] = "W" if (x + y) % 5 == 0 else "w"
            elif kind == "heart":
                g[y][x] = "h"
                heart = ["................", "....rr....rr....", "...rrrr..rrrr...", "...rrrrrrrrrr...",
                         "...rrrrrrrrrr...", "....rrrrrrrr....", ".....rrrrrr.....", "......rrrr......",
                         ".......rr.......", "................", "................"]
                if heart[y][x] != ".":
                    g[y][x] = heart[y][x]
            elif kind == "stripes":
                g[y][x] = "oyrwg"[((x + y) // 3) % 5]
            else:  # a cat
                g[y][x] = "B"
                cat = ["................", "......k...k.....", "......kk.kk.....", "......kkkkk.....",
                       "......kwkwk.....", "......kkkkk.....", ".....kkkkkkk....", "....kkkkkkkkk...",
                       "....kkkkkkkkk.k.", "....kkkkkkkkkk..", "................"]
                if cat[y][x] != ".":
                    g[y][x] = cat[y][x]
    rows = ["F" * (w + 2)] + ["F" + "".join(r) + "F" for r in g] + ["F" * (w + 2)]
    return sprite(rows, {"F": "#8a6040", "s": "#bfe4f6", "g": "#7cc46e", "G": "#5a9a58", "c": "#ffffff",
                         "o": "#f6a05a", "p": "#e86a8a", "y": "#ffd36a", "w": "#4a6aa0", "W": "#6a8ac0",
                         "b": "#f4efe4", "r": "#e0504a", "B": "#f2dcc0", "k": "#4a4040",
                         "m": "#8a94a6", "n": "#22284a", "h": "#ffd6e2"})


def wall_deco(kind):
    """Things on the wall beside the pictures: a clock, a bookshelf, a calendar, a
    corkboard, a hanging plant or a rocket poster."""
    if kind == "clock":
        g = []
        for y in range(11):
            row = ""
            for x in range(11):
                d = (x - 5) ** 2 + (y - 5) ** 2
                row += "r" if 20 <= d <= 30 else "w" if d < 20 else "."
            g.append(row)
        g = [list(r) for r in g]
        for y in range(2, 6):
            g[y][5] = "k"
        for x in range(5, 8):
            g[5][x] = "k"
        return sprite(["".join(r) for r in g], {"r": "#5a6272", "w": "#fbfaf6", "k": "#2b2020"})
    if kind == "shelf":
        books = "abcdabdcab"
        heights = [6, 5, 6, 4, 6, 5, 6, 5, 4, 6]
        g = []
        for y in range(7):
            row = ""
            for x in range(20):
                i = x // 2
                row += books[i] if i < len(books) and x < 18 and y >= 7 - heights[i] else "."
            g.append(row)
        g += ["w" * 20, ".W................W."]
        return sprite(g, {"a": "#e0504a", "b": "#4a6cc0", "c": "#f2c84b", "d": "#5fb86a", "w": "#a8744a", "W": "#8f5f3a"})
    if kind == "calendar":
        g = ["rrrrrrrrrr", "rrrrrrrrrr"] + ["pppppppppp"] * 9
        g = [list(r) for r in g]
        for y in range(3, 10, 2):
            for x in range(1, 10, 2):
                g[y][x] = "d"
        g[5][5] = "x"
        return sprite(["".join(r) for r in g], {"r": "#e0504a", "p": "#fbfaf6", "d": "#9aa0ac", "x": "#e0504a"})
    if kind == "cork":
        g = [["c"] * 20 for _ in range(11)]
        for (x0, y0, col) in ((2, 1, "y"), (9, 2, "p"), (14, 1, "b"), (4, 6, "g"), (12, 6, "y")):
            for y in range(y0, y0 + 4):
                for x in range(x0, x0 + 4):
                    g[y][x] = col
            g[y0][x0 + 1] = "r"
        rows = ["F" * 22] + ["F" + "".join(r) + "F" for r in g] + ["F" * 22]
        return sprite(rows, {"F": "#8f5f3a", "c": "#c99a62", "y": "#fff3a0", "p": "#ffc4d6", "b": "#bfe4f6",
                             "g": "#c8f0c0", "r": "#e0504a"})
    if kind == "hanging":
        g = ["...kk...", "..k..k..", ".k....k.", "pppppppp", "pPPPPPPp", ".pppppp.",
             "gg.gg.gg", "g..g...g", "g..g...g", "...g....", "...g...."]
        return sprite(g, {"k": "#6a5a4a", "p": "#e08a68", "P": "#c46e50", "g": "#5fb86a"})
    # a rocket poster
    g = [["n"] * 12 for _ in range(15)]
    rocket = ["............", ".....ww.....", "....wwww....", "....wbbw....", "....wwww....", "....wwww....",
              "...rwwwwr...", "...r.oo.r...", ".....yy.....", "......y.....", "............"]
    for y, row in enumerate(rocket):
        for x, ch in enumerate(row):
            if ch != ".":
                g[y + 1][x] = ch
    g[2][2] = g[5][9] = g[12][3] = g[10][10] = "s"
    rows = ["F" * 14] + ["F" + "".join(r) + "F" for r in g] + ["F" * 14]
    return sprite(rows, {"F": "#f4efe4", "n": "#22284a", "w": "#e8ecf2", "b": "#7fc0f4", "r": "#e0504a",
                         "o": "#f6a05a", "y": "#ffd36a", "s": "#fff6c8"})


def pendant(lit):
    """A ceiling lamp's shade (12x5); its cord is drawn by the mod."""
    grid = ["....ssss....", "..ssssssss..", ".ssssssssss.", "ssssssssssss", "...bbbbbb..."]
    return sprite(grid, {"s": "#f2c84b" if lit else "#e0b040", "b": "#fff6c8" if lit else "#d8cfa8"})


def vase(kind):
    """A little vase of flowers for a desk (7x9)."""
    flower = {"pink": ("#f08aa8", "#d06c8c"), "yellow": ("#ffd36a", "#e0a838"), "blue": ("#7fa8f0", "#5a80d0")}[kind]
    grid = [".f.f.f.", "fFfFfFf", ".f.f.f.", "..lll..", "...l...", "..vvv..", ".vvvvv.", ".vVvvv.", "..vvv.."]
    return sprite(grid, {"f": flower[0], "F": flower[1], "l": "#5fb86a", "v": "#cfe8f4", "V": "#ffffff"})

# ---------------------------------------------------------------- waiting room stations


def coffee_machine():
    """An espresso machine on a little cabinet (24 wide)."""
    grid = [
        "...mmmmmmmmmmmmmmmm.....",
        "...mMMMMMMMMMMMMMMm.....",
        "...mmmmmmmmmmmmmmmm.....",
        "...mmglmmmmmmmmrmmm.....",
        "...mmmmmmmmmmmmmmmm.....",
        "...mmm.......mmmmmm.....",
        "...mmm..dd...mmmmmm.....",
        "...mmm..dd...mmmmmm.....",
        "...mmm.......mmmmmm.....",
        "...mmm.kkkk..mmmmmm.....",
        "...mmmmkKKkmmmmmmmm.....",
        "...MMMMMMMMMMMMMMMMM....",
        "wwwwwwwwwwwwwwwwwwwwwwww",
        "cccccccccccccccccccccccc",
        "cCCCCCCCCCcCCCCCCCCCCCCc",
        "cCccccccCCcCCccccccCCCCc",
        "cCCCCCCCCCcCCCCCCCCCCCCc",
        "cCCCCCCCCCcCCCCCCCCCCCCc",
        "cCCCCCCCCCcCCCCCCCCCCCCc",
        "cccccccccccccccccccccccc",
    ]
    return sprite(grid, {"m": "#5c6272", "M": "#454a58", "g": "#7fe08a", "l": "#ffd36a", "r": "#e0504a",
                         "d": "#3a2418", "k": "#f4f6fa", "K": "#6b4226",
                         "w": "#efe6d6", "c": "#b88a5a", "C": "#a07448"})


def vending_machine():
    """A snack machine: shelves of snacks behind glass (22 wide)."""
    rows = ["bbbbbbbbbbbbbbbbbbbbbb", "bRRRRRRRRRRRRRRRRRRRRb", "bbbbbbbbbbbbbbbbbbbbbb"]
    snacks = ["yyrrggyyrrbb", "oorryyggoobb", "ggyyoorrggyy", "rrbbyyoorrgg"]
    for line in snacks:
        rows.append("bGGGGGGGGGGGGGGbbbbbbb")
        rows.append("bG" + "".join(c + c if False else c for c in line) + "GGbkkkkb")
        rows.append("bG" + line + "GGbkPPkb")
        rows.append("bGssssssssssssGbkkkkb" + "b")
    rows += ["bGGGGGGGGGGGGGGbbbbbbb", "bddddddddddddddbbbbbbb", "bbbbbbbbbbbbbbbbbbbbbb", ".bb................bb."]
    return sprite(rows, {"b": "#d64a4a", "R": "#ffe9a0", "G": "#cfe8f4", "s": "#a9c4d4",
                         "y": "#f2c84b", "r": "#e0504a", "g": "#5fb86a", "o": "#e0904a", "k": "#3a3f4a",
                         "P": "#7fe08a", "d": "#2f3542"})


POD_W, POD_H = 36, 24
POD_WINDOW = (11, 5, 14, 10)  # x, y, w, h inside the pod


def pod(front):
    """A nap nook: a wooden box bed with curtains half drawn, a pillow inside and a
    moon over the opening. Back: the box with the pillow behind the opening.
    Front: the blanket, pulled up to the sleeper's chin, and the curtains' edges."""
    wx, wy, ww, wh = POD_WINDOW
    g = []
    for y in range(POD_H):
        row = []
        for x in range(POD_W):
            frame = x < 2 or x >= POD_W - 2 or y < 2 or POD_H - 4 <= y < POD_H - 2
            leg = y >= POD_H - 2
            opening = wx - 1 <= x < wx + ww + 1 and wy <= y < wy + wh + 2
            blanket = wx - 1 <= x < wx + ww + 1 and wy + 7 <= y < POD_H - 4
            curtain = not frame and not leg and not opening and not blanket
            if front:
                if blanket:
                    c = "B" if (x + y) % 4 == 0 else "b"
                elif opening and x in (wx - 1, wx + ww) and y >= wy:
                    c = "C"  # the curtains' edges, drawn in front of the head
                else:
                    c = "."
            elif leg:
                c = "W" if x in (2, 3, POD_W - 4, POD_W - 3) else "."
            elif frame:
                c = "w" if y in (0, POD_H - 4) or x in (0, POD_W - 1) else "W"
            elif curtain:
                # Gathered folds, a scalloped hem at the top.
                c = "C" if x % 3 == 0 else "c"
                if y == 2 and x % 3 == 1:
                    c = "C"
            elif blanket:
                c = "b"
            elif wy <= y < wy + 5:
                c = "p"  # the pillow, behind the head
            else:
                c = "i"
            row.append(c)
        g.append(row)
    if not front:
        # A little moon on the top board.
        for x, y in ((17, 0), (18, 0), (16, 1), (17, 1)):
            g[y][x] = "m"
    return sprite(["".join(r) for r in g],
                  {"W": "#b07a4a", "w": "#8f5f3a", "c": "#7fa8f0", "C": "#5a80d0", "p": "#fff3e0",
                   "i": "#5a4050", "b": "#f08aa8", "B": "#d06c8c", "m": "#ffd36a"}, outline=not front)


def door(opened):
    """The door to the free rooms (22x32), shut or swung open onto a dim hall."""
    w, h = 22, 32
    g = []
    for y in range(h):
        row = ""
        for x in range(w):
            frame = x < 2 or x >= w - 2 or y < 2
            if frame:
                row += "f"
            elif opened:
                # The open leaf, seen edge-on at the left; the hall beyond, a lit strip of floor.
                if x < 5:
                    row += "L" if x < 4 else "l"
                else:
                    row += "h" if y < h - 6 else "H"
            else:
                pane = 5 <= x < w - 5 and 5 <= y < 13
                knob = x == w - 5 and y in (17, 18)
                panel = (5 <= x < w - 5 and y in (16, 26)) or (x in (5, w - 6) and 16 <= y <= 26)
                row += "g" if pane else "k" if knob else "P" if panel else "d"
        g.append(row)
    return sprite(g, {"f": "#d9c6a4", "d": "#a8744a", "P": "#8f5f3a", "g": "#cfe8f4", "k": "#f2c84b",
                      "L": "#a8744a", "l": "#8f5f3a", "h": "#4a4458", "H": "#6a6478"})

# ---------------------------------------------------------------- the other building
# Spaces on other machines work in a building of their own across the street:
# a clad facade outside, concrete and metal inside, desktop computers instead of laptops.


def monitor(screen):
    """A desktop monitor on a stand; screen: "off", or "a"/"b" for two lit frames."""
    rows = ["mmmmmmmmmmmm"]
    lit = screen != "off"
    for y in range(6):
        if not lit:
            rows.append("m" + "o" * 10 + "m")
        else:
            line = (y + (0 if screen == "a" else 1)) % 3
            text = {0: "lllllll...", 1: "llll......", 2: "lllllllll."}[line] if y < 5 else ".........."
            rows.append("m" + "".join("L" if c == "l" else "s" for c in text) + "m")
    rows += ["mmmmmmmmmmmm", "....mmmm....", "...MMMMMM..."]
    return sprite(rows, {"m": "#4a5262", "M": "#3a4150", "o": "#5c6678", "s": "#1f3a4a", "L": "#7fe0c8"})


def floor_concrete():
    """A 32x16 tile of polished concrete (no outline)."""
    w, h = 32, 16
    g = [["t"] * w for _ in range(h)]
    for y in range(h):
        g[y][0] = "s"
    g[0] = ["s"] * w
    for x, y in ((7, 4), (20, 9), (13, 12), (26, 3)):
        g[y][x] = "d"
    return sprite(["".join(r) for r in g], {"t": "#c8ccd2", "s": "#b4b9c1", "d": "#bcc1c8"}, outline=False)


def desk_metal(width=32, palette="metal"):
    """A desk on thin legs: brushed metal, white or black with a neon edge."""
    colors = {
        "metal": {"h": "#e4e8ee", "t": "#cdd3dc", "T": "#9aa3b2", "f": "#7d8696", "F": "#626b7a"},
        "white": {"h": "#ffffff", "t": "#f2f4f7", "T": "#d4d9e0", "f": "#c4cad3", "F": "#a9b0bb"},
        "black": {"h": "#5a5f70", "t": "#3a3e4c", "T": "#7fe0ff", "f": "#2a2d38", "F": "#1f222b"},
    }[palette]
    grid = ["h" * width] + ["t" * width] * 3 + ["T" * width] + ["f" * width] * 4 + ["F" * width]
    for _ in range(4):
        grid.append(".f" + "." * (width - 4) + "f.")
    return sprite(grid, colors)


def brick():
    """A 16x8 tile of the brick wall at the end of the building (no outline)."""
    g = []
    for y in range(8):
        if y in (3, 7):
            g.append("m" * 16)
        elif y < 3:
            g.append("bbbbbbbmbbbbbbbm")
        else:
            g.append("bbbmbbbbbbbmbbbb")
    return sprite(g, {"b": "#b0614a", "m": "#d9c3a8"}, outline=False)


def floor_tiles(kind):
    """A 32x16 floor tile (no outline) for the other machines' offices."""
    w, h = 32, 16
    g = [["t"] * w for _ in range(h)]
    if kind == "checker":      # white and grey tiles
        for y in range(h):
            for x in range(w):
                g[y][x] = "t" if (x // 8 + y // 8) % 2 else "s"
        colors = {"t": "#eef0f3", "s": "#d9dde3"}
    elif kind == "dark-wood":  # long dark planks
        for n, y in enumerate((3, 7, 11, 15)):
            g[y] = ["s"] * w
            for yy in range(y - 3, y):
                g[yy][(n * 11) % w] = "s"
        colors = {"t": "#8a5a3c", "s": "#6e4630"}
    elif kind == "carpet":     # green carpet, a woven speckle
        for y in range(h):
            for x in range(w):
                if (x * 3 + y * 5) % 7 == 0:
                    g[y][x] = "s"
        colors = {"t": "#7fae7a", "s": "#6c9a68"}
    else:                      # "neon": dark tiles with glowing seams
        for y in range(h):
            g[y][0] = "s"
        g[0] = ["s"] * w
        g[0][0] = "c"
        colors = {"t": "#2c2a44", "s": "#3e3a5e", "c": "#7fe0ff"}
    return sprite(["".join(r) for r in g], colors, outline=False)


# ---------------------------------------------------------------- the garden


def tree():
    grid = [
        "....gggggg....", "..gggGggggg...", ".ggGggggGgggg.", "gggggGgggggGgg", "gGgggggggGgggg",
        "ggggGgggggggGg", ".gggggGggGggg.", "..ggggggggggg.", "....ggggggg...", "......tt......",
        "......tt......", "......tt......", "......tt......", "......tt......", ".....tTTt.....",
    ]
    return sprite(grid, {"g": "#6cbf6a", "G": "#4f9a50", "t": "#8a6040", "T": "#6e4a30"})


def tree_big():
    """A big round tree (26x30) that reaches above the fence."""
    w, h = 26, 30
    g = [["."] * w for _ in range(h)]
    for y in range(20):
        for x in range(w):
            d = ((x - 12.5) / 12.5) ** 2 + ((y - 9.5) / 10) ** 2
            if d < 1:
                g[y][x] = "G" if (d > 0.7 and (x + y) % 3 == 0) or (x * 3 + y * 5) % 11 == 0 else "g"
    for y in range(18, h):
        for x in (11, 12, 13, 14):
            if y < h - 1 or x in (10, 15) or True:
                g[y][x] = "t" if x < 14 else "T"
    for x in (9, 10, 15, 16):
        g[h - 1][x] = "T"
    return sprite(["".join(r) for r in g], {"g": "#6cbf6a", "G": "#4f9a50", "t": "#8a6040", "T": "#6e4a30"})


def bush(flowers):
    g = ["...gggggg...", ".gggGgggggg.", "ggGggggGgggg", "gggggGgggggg", ".gggggggGgg."]
    g = [list(r) for r in g]
    if flowers:
        for x, y in ((3, 1), (7, 2), (10, 3), (5, 3), (2, 3)):
            g[y][x] = "f"
    return sprite(["".join(r) for r in g], {"g": "#5fb86a", "G": "#3f8a4a", "f": flowers or "#ffffff"})


def fence():
    """A 16x9 piece of white picket fence (no outline: it tiles)."""
    g = []
    for y in range(9):
        row = ""
        for x in range(16):
            post = x % 4 in (1, 2) and (y > 0 or x % 4 == 1)
            rail = y in (3, 6)
            row += "w" if post or rail else "."
        g.append(row)
    g.append("".join("s" if x % 4 in (1, 2) else "." for x in range(16)))
    return sprite(g, {"w": "#fbfaf6", "s": "#c8c2b4"}, outline=False)


def grass_path():
    """A 16x16 tile of stepping stones in the grass, where the corridor would be."""
    g = [["g"] * 16 for _ in range(16)]
    for (x0, y0) in ((1, 2), (9, 9)):
        for y in range(y0, y0 + 5):
            for x in range(x0, x0 + 6):
                if not ((x in (x0, x0 + 5)) and (y in (y0, y0 + 4))):
                    g[y][x] = "s"
    for x, y in ((12, 3), (4, 12), (14, 14)):
        g[y][x] = "G"
    return sprite(["".join(r) for r in g], {"g": "#8fc47a", "G": "#76ad62", "s": "#cfcabd"}, outline=False)


def tulips(color):
    """A row of three tulips."""
    g = ["f.f..f.f..f.f", "fff..fff..fff", "fff..fff..fff", ".s....s....s.", "ls...ls.l..s.", ".sl...sl..ls.", ".s....s....s."]
    return sprite(g, {"f": color, "s": "#4f9a50", "l": "#6cbf6a"})


def sunflower():
    g = [".pppp.", "ppbbpp", "pbbbbp", "pbbbbp", "ppbbpp", ".pppp.", "..s...", "..s.l.", ".lsll.", "..s...",
         "..s...", "ll s..".replace(" ", "s"), "..s...", "..s...", "..s..."]
    return sprite(g, {"p": "#ffd030", "b": "#7a4a20", "s": "#4f9a50", "l": "#6cbf6a"})


def daisies():
    g = [".w...w....w.", "wyw.wyw..wyw", ".w...w....w.", ".s.l.s..l.s.", "lsllls.llls."]
    return sprite(g, {"w": "#ffffff", "y": "#ffd36a", "s": "#4f9a50", "l": "#6cbf6a"})


DOG = {"d": "#c8924a", "D": "#a0703a", "k": "#3b2a2a", "w": "#f2e2c8", "n": "#2b2020", "r": "#e05050"}


def dog(frame):
    """A dog sitting on the grass, wagging ("a"/"b"), or asleep ("sleep")."""
    if frame == "sleep":
        g = ["..........dd..", ".ddddddddDdkd.", "dddddddddddddn", "dDDddddddddww.", ".dd.dd..dd...."]
        return sprite(g, DOG)
    g = ["......dddd...", ".....dddkdd..", ".....Ddddddddn", ".....DD.dddww.", "......dddd...",
         "......dddd...", "....ddddddd..", "...dddddddd..", "...ddddddwd..", "...dd.dd.ww.."]
    g = [list(r.ljust(14, ".")) for r in g]
    for x, y in (((2, 5), (2, 6)) if frame == "a" else ((1, 4), (2, 5))):
        g[y][x] = "D"
    g[6][3] = "D"
    return sprite(["".join(r) for r in g], DOG)


def dog_walk(frame):
    """The dog walking, facing right, legs a or b."""
    g = ["..........Ddd.", ".........Dddkd.", "d........ddddn", ".d.......dddww", "..dddddddddd..",
         "..dddddddddd..", "..ddddddddwd.."]
    g += ["..d.d....d.d..", "..d.d....d.d.."] if frame == "a" else ["...dd....dd...", "..d..d..d..d.."]
    return sprite(g, DOG)


def doghouse(with_dog):
    g = ["......rr......", "....rrrrrr....", "..rrrrrrrrrr..", "rrrrrrrrrrrrrr", ".wwwwwwwwwwww.", ".wwwwkkkkwwww.",
         ".wwwkkkkkkwww.", ".wwwkkkkkkwww.", ".wwwkkkkkkwww.", ".wwwkkkkkkwww.", ".WWWkkkkkkWWW."]
    if with_dog:
        g[7] = ".wwwkddddkwww."
        g[8] = ".wwwdkddkdwww."
        g[9] = ".wwwddnnddwww."
    return sprite(g, {"r": "#c4504a", "w": "#d8b07a", "W": "#b89060", "k": "#3b2a2a", "d": "#c8924a", "n": "#2b2020"})


CAT = {"c": "#5a5a66", "C": "#44444e", "e": "#9be070", "p": "#f0a0b0", "k": "#2b2020"}


def cat(frame):
    """A cat sitting on the fence, its tail swinging ("a"/"b"), or curled up asleep."""
    if frame == "sleep":
        g = ["..cccccc..", ".cccccccc.", "cc.ccccccc", "cCCCCCCCcc"]
        return sprite(g, CAT)
    g = ["c...c.", "cccccc", "cekcek", ".cccc.", ".cccc.", "cccccc", "cccccc", ".c..c."]
    tail = [("c.", 4), (".c", 5), ("c.", 6)] if frame == "a" else [(".c", 4), ("c.", 5), (".c", 6)]
    g = [r + "." * 2 for r in g]
    for t, y in tail:
        g[y] = g[y][:6] + t
    return sprite(g, CAT)


def cat_walk(frame):
    """The cat walking along the fence, facing right, legs a or b."""
    g = ["........c.c.", "c.......cccc", ".c......cecc", ".cccccccccc.", "..ccccccccc."]
    g += ["..c.c...c.c."] if frame == "a" else ["...cc...cc.."]
    return sprite(g, CAT)


def rabbit(frame):
    g = ["w.w...", "w.w...", "wwww..", "wkww..", "wwwwww", ".wwwwW", ".wwwww", ".w..w."]
    if frame == "b":
        g = ["......", "w.w...", "wwww..", "wkww..", "wwwwww", ".wwwwW", ".wwwww", ".w..w."]
    return sprite(g, {"w": "#f4efe6", "W": "#ffffff", "k": "#2b2020"})


def hedgehog():
    g = ["..bBbBb..", ".BbBbBbB.", "bBbBbBbBff", "BbBbBbBfkf", ".f..f..fff"]
    return sprite(g, {"b": "#6a5040", "B": "#4a3628", "f": "#c8a080", "k": "#2b2020"})


def butterfly(frame, color):
    g = ["w.w", "wkw", "w.w"] if frame == "a" else [".k.", "wkw", "..."]
    return sprite(g, {"w": color, "k": "#3b2a2a"}, outline=False)


def bird(frame):
    """A little bird. "up"/"down": flying, seen head on, wings up or down (it looks
    the same either way it flies); "sit"/"peck": on the fence."""
    grids = {
        "up": ["k.....k", "kk...kk", ".kkbkk.", "...k..."],
        "down": [".......", "...b...", ".kkkkk.", "k.....k"],
        "sit": [".bb..", "bbbbo", "bbbb.", ".bb..", ".y.y."],
        "peck": [".....", ".bbb.", "bbbbb", ".bbbo", ".y.y."],
    }
    return sprite(grids[frame], {"k": "#4a4040", "b": "#6a7aa8", "o": "#f2a03a", "y": "#f2a03a"})


def street_lamp(lit):
    grid = [".yyyy.", "yyyyyy", ".pppp.", "..pp..", "..pp..", "..pp..", "..pp..", "..pp..",
            "..pp..", "..pp..", "..pp..", "..pp..", "..pp..", "..pp..", "..pp..", "..pp..", ".pppp."]
    return sprite(grid, {"y": "#ffe9a0" if lit else "#d8dde4", "p": "#4a5262"})


RACK_UNITS = 5


def rack(frame=None):
    """A server rack for a terminal (12 wide): five units, each with a drive bay, a
    power light and an activity light. frame None: idle, only the power lights on;
    else a frame of the activity lights blinking."""
    rows = ["CCCCCCCCCC", "CvCvCvCvCC", "CCCCCCCCCC"]
    for k in range(RACK_UNITS):
        if frame is None:
            act = "o"
        else:
            # Each unit blinks in its own rhythm; two in amber.
            on = (frame * 3 + k * 5 + (frame * k) % 3) % 4 < 2
            act = ("a" if k in (1, 4) else "g") if on else "o"
        rows += ["Cdddu" + act * 2 + "uPC", "CuuuuuuuuC", "CCCCCCCCCC"]
    rows += [".CC....CC."]
    return sprite(rows, {"C": "#3a3f4a", "v": "#2a2e36", "u": "#5c6678", "d": "#2f3542",
                         "P": "#4f9a5a", "o": "#2a2e36", "g": "#9bff8a", "a": "#ffb84a"})


def camera(led):
    """A security camera on a bracket, high on a wall, looking down into the room;
    led: its recording light, "off" or "on"."""
    grid = [
        "bb..............",
        "bbbwwwwwwwwwww..",
        "bb.wWWWWWWWWWwgg",
        "bb.wWrrWWWWWWwgG",
        "bb.wWrrWWWWWWwgg",
        "....wwwwwwwwww..",
    ]
    return sprite(grid, {"b": "#5a5f68", "w": "#e8eaee", "W": "#c8ccd4", "g": "#2a2e36", "G": "#6a7aa8",
                         "r": "#ff3a3a" if led == "on" else "#7a4a4a"})


GIT_LAMP = {"gray": "#c8ccd4", "green": "#6ee07a", "amber": "#ffc24a", "blue": "#6aa8ff", "red": "#ff5a4a"}


def git_lamp(color, lit=True):
    """A small lamp on a post, beside a desk: its color is the folder's git status."""
    c = GIT_LAMP[color] if lit else "#7a6a6a"
    grid = [".ggg.", "ghggg", "ggggg", ".ggg.", "..p..", "..p..", "..p..", "..p..", ".ppp."]
    return sprite(grid, {"g": c, "h": "#ffffff" if lit else c, "p": "#4a5262"})

# ---------------------------------------------------------------- output


def scaled(im, k):
    return im.resize((im.width * k, im.height * k), Image.NEAREST)


def save_still(name, im, sizes):
    sizes[name] = [im.width, im.height]
    for k in SCALES:
        scaled(im, k).save(OUT / f"{name}@{k}x.png", optimize=True)


def save_anim(name, frames, ms, sizes):
    sizes[name] = [frames[0].width, frames[0].height]
    for k in SCALES:
        big = [scaled(f, k) for f in frames]
        big[0].save(OUT / f"{name}@{k}x.webp", save_all=True, append_images=big[1:], duration=ms,
                    loop=0, lossless=True, method=6)


STRIPS = {}  # what is drawn as a strip -> [its frames, ms for one round]
STRIP_GAP = 2  # art pixels between two frames, so none shows at another's edge


def save_strip(name, frames, ms, sizes, key=None):
    """An animation as one still picture, its frames side by side, for main.js's
    figure() to flip with native loops: those go on while the window isn't
    focused, animated pictures don't. A loop swings, so it plays 0 1 or 0 1 2 1:
    two frames, or four with the second and fourth the same."""
    if len(frames) == 4:
        assert frames[1].tobytes() == frames[3].tobytes(), f"{name} doesn't read the same backwards"
    shown = frames[:3]
    w, h = shown[0].size
    strip = Image.new("RGBA", (len(shown) * (w + STRIP_GAP) - STRIP_GAP, h))
    for i, f in enumerate(shown):
        strip.paste(f, (i * (w + STRIP_GAP), 0))
    save_still(name, strip, sizes)
    sizes[name] = [w, h]
    STRIPS[key or name] = [len(shown), ms * len(frames)]


def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir()
    sizes = {}

    # People: six per outfit (two trios, each with distinct hairstyles), in every animation.
    cast, hats_fit = {}, {}
    for outfit_key, outfit in C.OUTFITS.items():
        cast[outfit_key], hats_fit[outfit_key] = [], []
        people = C.pick_trio(outfit_key) + C.pick_trio(outfit_key + "/2")
        for n, (style, hair, skin, extras) in enumerate(people[:PEOPLE_PER_OUTFIT]):
            ident = C.make_identity(style, hair, skin, extras)
            for anim in PEOPLE_ANIMS:
                ms, _ = C.ANIMATIONS[anim]
                frames = C.frames_for(ident, outfit, anim)
                if anim in PEOPLE_STRIPS:
                    # The wave is the same two frames twice.
                    save_strip(f"c-{outfit_key}-{n}-{anim}", frames[:2] if anim == "wave" else frames, ms, sizes, anim)
                else:
                    save_anim(f"c-{outfit_key}-{n}-{anim}", frames, ms, sizes)
            cast[outfit_key].append(f"{style} {hair} hair, {skin} skin"
                                    + (", " + ", ".join(e for e, _ in extras) if extras else ""))
            hats_fit[outfit_key].append(festive.hats_that_fit(style, extras))

    # The janitor, who empties the bin: one person, in overalls.
    style, hair, skin, extras = C.pick_trio("janitor")[0]
    janitor = C.make_identity(style, hair, skin, extras)
    ms, _ = C.ANIMATIONS["walk"]
    save_strip("janitor-walk", C.frames_for(janitor, C.JANITOR, "walk"), ms, sizes)
    ms, _ = C.ANIMATIONS["idle"]
    save_anim("janitor-idle", C.frames_for(janitor, C.JANITOR, "idle"), ms, sizes)
    for level in range(4):
        save_still(f"bin-{level}", waste_bin(level), sizes)
    save_still("trash-bag", trash_bag(), sizes)

    # Furniture.
    save_still("desk", desk(), sizes)
    for kind in ("papers", "mug", "books", "phone", "folder", "stack", "ball", "mug2"):
        save_still(f"clutter-{kind}", clutter(kind), sizes)
    save_still("book-pile-low", book_pile(6), sizes)
    for part in "lmr":
        save_still(f"sign-{part}", sign_piece(part), sizes)
    save_still("chain", chain(), sizes)
    save_still("book-pile-high", book_pile(10), sizes)
    for key, color in MARK.items():
        save_still(f"chair-{key}", chair_back(color), sizes)
    save_still("laptop-off", laptop(False), sizes)
    save_anim("laptop-on", [laptop(True), laptop(False)], 240, sizes)
    for when in ("day", "dusk", "night"):
        for weather in WEATHERS:
            name = f"window-{when}-{weather}"
            n = WEATHER_FRAMES.get(weather)
            if n:
                save_anim(name, [window(when, weather, f) for f in range(n)], 150 if weather != "snow" else 260, sizes)
            else:
                save_still(name, window(when, weather), sizes)
    for kind in ("sun", "moon", "star", "cloud", "cloud-dark"):
        save_still(kind, sky_thing(kind), sizes)
    save_anim("rain", [falling("rain", f, 4) for f in range(4)], 90, sizes)
    save_anim("snow", [falling("snow", f, 8) for f in range(8)], 220, sizes)
    save_still("glow-cone", glow(40, 36, "cone"), sizes)
    save_still("glow-pool", glow(30, 8, "pool"), sizes)
    save_still("tree", tree(), sizes)
    save_still("tree-big", tree_big(), sizes)
    save_still("bush", bush(None), sizes)
    save_still("bush-pink", bush("#f08aa8"), sizes)
    save_still("bush-yellow", bush("#ffd36a"), sizes)
    save_still("fence", fence(), sizes)
    for name, color in (("red", "#e8504a"), ("yellow", "#ffd036"), ("purple", "#a070e0"), ("pink", "#f48ab8")):
        save_still(f"tulips-{name}", tulips(color), sizes)
    save_still("sunflower", sunflower(), sizes)
    save_still("daisies", daisies(), sizes)
    # Sitting and walking, facing right (-r) and left (-l). Sitting, the dog wags now
    # and then; the cat flicks its tail slowly.
    flip = lambda frames: [ImageOps.mirror(f) for f in frames]
    sit = [dog("a")] * 6 + [dog("b"), dog("a"), dog("b")]
    save_anim("dog-r", sit, 260, sizes)
    save_anim("dog-l", flip(sit), 260, sizes)
    walk = [dog_walk("a"), dog_walk("b")]
    save_strip("dog-walk-r", walk, 180, sizes)
    save_strip("dog-walk-l", flip(walk), 180, sizes)
    save_still("dog-sleep", dog("sleep"), sizes)
    save_still("doghouse", doghouse(False), sizes)
    save_still("doghouse-dog", doghouse(True), sizes)
    sit = [cat("a")] * 4 + [cat("b")] * 4
    save_anim("cat-r", sit, 500, sizes)
    save_anim("cat-l", flip(sit), 500, sizes)
    walk = [cat_walk("a"), cat_walk("b")]
    save_strip("cat-walk-r", walk, 200, sizes)
    save_strip("cat-walk-l", flip(walk), 200, sizes)
    save_still("cat-sleep", cat("sleep"), sizes)
    save_anim("rabbit", [rabbit("a"), rabbit("a"), rabbit("a"), rabbit("b"), rabbit("a"), rabbit("b")], 260, sizes)
    save_still("hedgehog", hedgehog(), sizes)
    save_strip("butterfly-a", [butterfly("a", "#ffd036"), butterfly("b", "#ffd036")], 140, sizes)
    save_strip("butterfly-b", [butterfly("a", "#f48ab8"), butterfly("b", "#f48ab8")], 160, sizes)
    save_still("grass-path", grass_path(), sizes)
    save_strip("bird-fly", [bird("up"), bird("down")], 160, sizes)
    # Perched on a tree: mostly still, a look down now and then.
    save_anim("bird-sit", [bird("sit")] * 12 + [bird("peck"), bird("sit"), bird("sit"), bird("peck")], 300, sizes)
    save_still("bird-sleep", bird("sit"), sizes)
    save_still("street-lamp", street_lamp(False), sizes)
    save_still("street-lamp-on", street_lamp(True), sizes)
    save_still("rack", rack(), sizes)
    save_anim("rack-busy", [rack(f) for f in range(4)], 180, sizes)
    for color in GIT_LAMP:
        save_still(f"git-{color}", git_lamp(color), sizes)
    # On a room's right wall, looking left into it.
    save_anim("camera-rec", [ImageOps.mirror(camera("on")), ImageOps.mirror(camera("off"))], 600, sizes)
    save_anim("git-red-blink", [git_lamp("red"), git_lamp("red", False)], 500, sizes)
    save_still("plant", plant(), sizes)
    for kind in ("tall", "cactus", "flowers", "lamp"):
        save_still(f"pot-{kind}" if kind != "lamp" else "floor-lamp", floor_deco(kind), sizes)
    body, arms = couch()
    save_still("couch", body, sizes)
    save_still("couch-arms", arms, sizes)
    save_still("bubble-alert", bubble("alert"), sizes)
    save_still("bubble-done", bubble("done"), sizes)
    save_still("bubble-puzzled", puzzled(), sizes)
    save_anim("battery-empty", [battery(True), battery(False)], 600, sizes)
    save_anim("sparks", [sparks(f) for f in range(4)], 80, sizes)
    save_anim("smoke", [smoke(f) for f in range(6)], 140, sizes)
    save_anim("rain-cloud", [rain_cloud(f) for f in range(3)], 150, sizes)
    save_still("zzz", zzz(), sizes)
    save_still("floor-wood", floor_wood(), sizes)
    save_still("floor-corridor", floor_corridor(), sizes)
    save_still("coffee-machine", coffee_machine(), sizes)
    save_still("tv-off", tv("off"), sizes)
    save_anim("tv-on", [tv("a"), tv("b"), tv("c"), tv("b")], 260, sizes)
    save_still("beanbag-a", beanbag("#e86a6a", "#c44e4e"), sizes)
    save_still("beanbag-b", beanbag("#6a8ae8", "#4e6ac4"), sizes)
    save_still("vending-machine", vending_machine(), sizes)
    save_still("pod", pod(False), sizes)
    save_still("pod-glass", pod(True), sizes)
    for kind in ("hills", "sunset", "shapes", "cat", "mountain", "planet", "flower", "wave", "heart", "stripes"):
        save_still(f"picture-{kind}", picture(kind), sizes)
    for kind in ("clock", "shelf", "calendar", "cork", "hanging", "rocket"):
        save_still(f"deco-{kind}", wall_deco(kind), sizes)
    save_still("pendant", pendant(False), sizes)
    save_still("pendant-on", pendant(True), sizes)
    for kind in ("pink", "yellow", "blue"):
        save_still(f"vase-{kind}", vase(kind), sizes)
    save_still("door", door(False), sizes)
    save_still("door-open", door(True), sizes)
    save_still("desk-metal", desk_metal(), sizes)
    save_still("monitor-off", monitor("off"), sizes)
    save_anim("monitor-on", [monitor("a"), monitor("b")], 400, sizes)
    save_still("floor-concrete", floor_concrete(), sizes)
    save_still("desk-white", desk_metal(palette="white"), sizes)
    save_still("desk-black", desk_metal(palette="black"), sizes)
    save_still("brick", brick(), sizes)
    for kind in ("checker", "dark-wood", "carpet", "neon"):
        save_still(f"floor-{kind}", floor_tiles(kind), sizes)

    # The seasons and the festive days.
    live = festive.save_all(sys.modules[__name__], sizes)

    js = [
        "// Built by tools/build-assets.py: don't edit by hand.",
        "// Each picture's size in art pixels; files are assets/<name>@4x / @6x.",
        f"export const SIZE = {json.dumps(sizes, separators=(',', ':'))};",
        "// Drawn as a strip of frames (SIZE is one frame's), by name or, for people, by",
        "// animation: [frames, ms for one round].",
        f"export const STRIPS = {json.dumps(STRIPS, separators=(',', ':'))};",
        f"export const STRIP_GAP = {STRIP_GAP};",
        f"export const OUTFITS = {json.dumps(list(C.OUTFITS))};",
        f"export const PEOPLE_PER_OUTFIT = {PEOPLE_PER_OUTFIT};",
        f"export const SCALES = {json.dumps(list(SCALES))};",
        "// The festive pictures that are animated, and the festive hats that fit each",
        "// outfit's people, by their number (hats_that_fit in tools/festive.py).",
        f"export const FESTIVE_LIVE = {json.dumps(live)};",
        f"export const HATS_FIT = {json.dumps(hats_fit, separators=(',', ':'))};",
        "// Who each outfit's people are (for reading, not used by the mod).",
        f"export const CAST = {json.dumps(cast, indent=2)};",
        "",
    ]
    (ROOT / "assets.js").write_text("\n".join(js))
    files = list(OUT.iterdir())
    print(f"{len(files)} files, {sum(f.stat().st_size for f in files) // 1024} KB in {OUT}")


if __name__ == "__main__":
    main()
