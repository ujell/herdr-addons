# The office's people, drawn as text grids and built from layers so that a new
# animation is drawn once and every character gets it. build-assets.py turns
# them into the mod's pictures; this file only draws (26x28 RGBA frames).
#
# Layers, drawn in this order (later ones cover earlier ones):
#   legs      LEGS[pose]                          fixed to the floor
#   torso     TORSO + the outfit's overlay        moves with the body bob
#   head      HEAD + FACES[face] + identity       moves with the bob and its own offset
#   arms      ARMS[pose], left and right          hang from the shoulders
# A character = an identity (who: skin, hair, extras) + an outfit (the model).
# Grid letters: "." empty; s/S skin; e eye; w white; r blush; m mouth; p pants;
# b shoes; c/C clothes and their shade; others are colours an identity or an
# outfit defines. An outline is added around it all.
import random
from pathlib import Path
from PIL import Image

HERE = Path(__file__).resolve().parent
# Grids are drawn 22 wide; the canvas adds PAD columns on each side so arms can
# reach past the body (grid x may go down to 1 - PAD).
GRID_W, PAD = 22, 2
W, H = GRID_W + 2 * PAD, 28
OUTLINE = "#3b2a2a"
BASE_COLORS = {
    "e": "#3b2a2a", "w": "#ffffff", "m": "#c8564c", "p": "#4b5878", "P": "#38425c",
    "b": "#5b3a2c",
    # A coffee cup and its coffee; a cookie.
    "k": "#f4f6fa", "K": "#6b4226", "o": "#d99a48", "O": "#5b3a2c",
    # A game controller and its buttons.
    "q": "#3a3f4a", "Q": "#e0504a", "u": "#7fe0ff",
    # Soot.
    "x": "#5e5650",
}

# ---------------------------------------------------------------- body parts

# The head, in canvas rows 0-15 when its offset is (0, 0).
HEAD = [
    "......................",
    "......................",
    "......................",
    "........ssssss........",
    "......ssssssssss......",
    ".....ssssssssssss.....",
    "....ssssssssssssss....",
    "....ssssssssssssss....",
    "...ssssssssssssssss...",
    "...sssseesssseessss...",
    "...sssseesssseessss...",
    "...ssrrsssmmsssrrss...",
    "...ssssssssssssssss...",
    "....SssssssssssssS....",
    ".....SSssssssssSS.....",
    ".......SSSSSSSS.......",
]

# Expressions: patches on the head (head rows), "." keeps the head below.
FACES = {
    "open": {},
    "blink": {9: ".......ss....ss......."},
    # Mouth open (talking), and wide (chewing).
    "talk": {11: "...ssrrsssmmsssrrss...", 12: "...sssssssmmsssssss..."},
    "chew": {11: "...ssrrssmmmmssrrss..."},
    "sip": {9: ".......ss....ss.......", 11: "...ssrrssssssssrrss..."},
    # The mouth's corners down; the same with the eyes shut.
    "sad": {11: "...ssrrsssmmsssrrss...", 12: ".........m..m........."},
    "slump": {9: ".......ss....ss.......", 12: ".........m..m........."},
    # The laptop blew up: eyes wide, then only puzzled, with soot on the face.
    "shock": {8: "......wwww..wwww......", 9: "......weew..weew......", 10: "......weew..weew......",
              11: "....xxs...mm...sxx....", 12: "....xxx...mm....xx....", 13: "......x.........x....."},
    "soot": {8: ".....xx...............", 11: "....xxs...mm...sxx....", 12: "....xxx.........xx....",
             13: "......x.........x....."},
}

# The torso without arms, from canvas row 16.
TORSO_Y = 16
TORSO = [
    ".......cccccccc.......",
    ".....ccccccccccCC.....",
    ".....ccccccccccCC.....",
    ".....cccccccccccC.....",
    ".....cccccccccccC.....",
    ".....cccccccccccC.....",
    ".....CCCCCCCCCCCC.....",
]

# Arms are drawn for the viewer's left and mirrored for the right. Each pose:
# (grid, dx, dy) from the shoulder, the grid's top-left at (dx, dy).
SHOULDER_L = (3, 18)
SHOULDER_R = (18, 18)
ARMS = {
    "down": ([
        ".c",
        "cC",
        "cC",
        "cC",
        "ss",
    ], 0, 0),
    # Bent at the elbow, the hand pumped up to the chest (running).
    "pump": ([
        ".c",
        "cC",
        "ss",
    ], 0, 0),
    # Holding a mug at the chest.
    "cup": ([
        ".c...",
        "cC...",
        "cC...",
        "ssKKK",
        "..kkk",
        "..kkk",
    ], 0, 0),
    # The mug raised to the mouth.
    "cup_up": ([
        ".....KKK",
        ".....kkk",
        "....sskk",
        "...cC...",
        "..cC....",
        ".cC.....",
        "cC......",
    ], 0, -7),
    # A cookie in hand, then at the mouth.
    "snack": ([
        ".c...",
        "cC...",
        "cC...",
        "ssooo",
        "..oOo",
    ], 0, 0),
    "snack_up": ([
        ".....ooo",
        "....ssOo",
        "...cC...",
        "..cC....",
        ".cC.....",
        "cC......",
    ], 0, -6),
    # Holding one half of a game controller at the lap: the two arms meet in the
    # middle. pad2: a thumb on a button.
    "pad": ([
        ".c......",
        "cC......",
        "cC......",
        "ssqqqqqq",
        "..qqQqqq",
    ], 0, 0),
    "pad2": ([
        ".c......",
        "cC......",
        "cC......",
        "ssqqqqqq",
        "..qquqqq",
    ], 0, 0),
    # Raised out and up beside the head, hand at eye height (a wave, a question, a cheer).
    "up": ([
        "ss....",
        "ss....",
        "cC....",
        ".cC...",
        ".cC...",
        "..cC..",
        "..cC..",
        "...cC.",
        "...cC.",
        "....cC",
    ], -4, -9),
    # Hand close above the shoulder, and further out than "up": swing between the
    # three to wave (the canvas leaves 5 px beside the left shoulder).
    "up_near": ([
        "ss..",
        "ss..",
        "cC..",
        "cC..",
        ".cC.",
        ".cC.",
        "..cC",
        "..cC",
        "..cC",
    ], -2, -8),
    "up_far": ([
        "ss.....",
        "ss.....",
        "cC.....",
        ".cC....",
        ".cC....",
        "..cC...",
        "...cC..",
        "....cC.",
        ".....cC",
    ], -5, -8),
    # Hands behind the neck, elbows out to the sides at jaw height: leaning back,
    # waiting. Drawn behind the head (a pose with "arms_back"), so the forearms
    # disappear behind it.
    "behind": ([
        "cc.....",
        "cCccc..",
        "cCCCcc.",
        ".cC....",
        ".cC....",
        "..cC...",
        "..cC...",
        "...cC..",
        "...cC..",
        "....cC.",
    ], -4, -9),
    # Scratching the head: the arm up beside it, the hand on top; then a pixel further.
    "scratch": ([
        "..sss",
        ".ccss",
        "cC...",
        "cC...",
        "cC...",
        "cC...",
        "cC...",
        "cC...",
        "cC...",
        "cC...",
        "cC...",
        "cC...",
        "cC...",
        ".cC..",
        ".cC..",
        "..cC.",
    ], -3, -15),
    "scratch2": ([
        "...sss",
        ".cccss",
        "cC....",
        "cC....",
        "cC....",
        "cC....",
        "cC....",
        "cC....",
        "cC....",
        "cC....",
        "cC....",
        "cC....",
        "cC....",
        ".cC...",
        ".cC...",
        "..cC..",
    ], -3, -15),
    # The forearm flat on the desk, beside a head that lies on it.
    "flat": ([
        ".cc",
        "cCC",
        "sss",
    ], -1, 0),
    # The same, the hand a pixel lower: alternate with "up" to wave.
    "up2": ([
        "ss....",
        "ss....",
        "cC....",
        "cC....",
        ".cC...",
        ".cC...",
        "..cC..",
        "...cC.",
        "....cC",
    ], -4, -8),
}

# Legs, from canvas row 23. They stay put when the body bobs.
LEGS_Y = 23
LEGS = {
    "stand": [
        ".....pppppppppppp.....",
        ".....ppppp..ppppp.....",
        ".....ppppp..ppppp.....",
        "....bbbbbb..bbbbbb....",
    ],
    # Seated, seen from the front: thighs toward the viewer, shins hanging.
    "sit": [
        ".....pppppppppppp.....",
        ".....PPPPP..PPPPP.....",
        "......pp......pp......",
        ".....bbb......bbb.....",
    ],
    # Walking toward the viewer: one foot lifted, then the other.
    "walk1": [
        ".....pppppppppppp.....",
        ".....ppppp..ppppp.....",
        "....bbbbbb..ppppp.....",
        "............bbbbbb....",
    ],
    "walk2": [
        ".....pppppppppppp.....",
        ".....ppppp..ppppp.....",
        ".....ppppp..bbbbbb....",
        "....bbbbbb............",
    ],
    # Running toward the viewer: a knee pulled high, the other foot planted.
    "run1": [
        ".....pppppppppppp.....",
        "....bbbbbb..ppppp.....",
        "............ppppp.....",
        "............bbbbbb....",
    ],
    "run2": [
        ".....pppppppppppp.....",
        ".....ppppp..bbbbbb....",
        ".....ppppp............",
        "....bbbbbb............",
    ],
}

# ---------------------------------------------------------------- animations

# A frame: bob (body down 1px), head (dx, dy on top of the bob), face, the two
# arms (viewer's left, viewer's right) and legs. Missing keys take the defaults.
POSE = {"bob": 0, "head": (0, 0), "face": "open", "arm_l": "down", "arm_r": "down", "legs": "stand"}

ANIMATIONS = {
    # Breathing and a blink: up, up, down, down, up, blink, down, down.
    "idle": (160, [
        {}, {}, {"bob": 1}, {"bob": 1}, {}, {"face": "blink"}, {"bob": 1}, {"bob": 1},
    ]),
    # Walking toward the viewer (the mod slides the sprite where it has to go).
    "walk": (120, [
        {"legs": "walk1", "bob": 1}, {}, {"legs": "walk2", "bob": 1}, {},
    ]),
    # Running: knees up, the opposite hand pumped, a bounce on every step. Between
    # two steps always the same pose, so it can be drawn as a strip (build-assets.py).
    "run": (70, [
        {"legs": "run1", "arm_r": "pump"}, {"bob": 1}, {"legs": "run2", "arm_l": "pump"}, {"bob": 1},
    ]),
    # Done: both hands up, waving in turn, with a little hop.
    "cheer": (180, [
        # Both hands high, swinging left and right together.
        {"arm_l": "up_far", "arm_r": "up_near"}, {"arm_l": "up", "arm_r": "up", "bob": 1},
        {"arm_l": "up_near", "arm_r": "up_far"}, {"arm_l": "up", "arm_r": "up", "bob": 1},
    ]),
    # Chatting on the sofa: seated, talking, a tilt of the head, a hand to make a point.
    "chat": (200, [
        {"legs": "sit"}, {"legs": "sit", "face": "talk"}, {"legs": "sit"}, {"legs": "sit", "face": "talk"},
        {"legs": "sit", "head": (1, 0)}, {"legs": "sit", "head": (1, 0), "face": "talk", "arm_r": "pump"},
        {"legs": "sit", "face": "blink"}, {"legs": "sit", "face": "talk"},
    ]),
    # Coffee: holding the cup, then a sip with eyes shut.
    "sip": (220, [
        {"arm_l": "cup"}, {"arm_l": "cup", "bob": 1}, {"arm_l": "cup"}, {"arm_l": "cup", "face": "blink"},
        {"arm_l": "cup_up", "face": "sip"}, {"arm_l": "cup_up", "face": "sip"}, {"arm_l": "cup"}, {"arm_l": "cup", "bob": 1},
    ]),
    # Playing a game, seated: thumbs busy, leaning in now and then.
    "play": (180, [
        {"legs": "sit", "arm_l": "pad", "arm_r": "pad"}, {"legs": "sit", "arm_l": "pad2", "arm_r": "pad"},
        {"legs": "sit", "arm_l": "pad", "arm_r": "pad2", "bob": 1}, {"legs": "sit", "arm_l": "pad2", "arm_r": "pad2"},
        {"legs": "sit", "arm_l": "pad", "arm_r": "pad", "face": "talk"}, {"legs": "sit", "arm_l": "pad2", "arm_r": "pad", "bob": 1},
    ]),
    # A snack: a bite, chewing.
    "munch": (200, [
        {"arm_r": "snack"}, {"arm_r": "snack_up", "face": "chew"}, {"arm_r": "snack", "face": "chew"},
        {"arm_r": "snack"}, {"arm_r": "snack", "face": "chew", "bob": 1}, {"arm_r": "snack"},
    ]),
    # Dozing on the couch: seated, eyes shut, a slow breath.
    # Slow breathing: about three seconds a breath.
    "sleep": (400, [{"legs": "sit", "face": "blink", "bob": b} for b in (0, 0, 0, 0, 1, 1, 1, 1)]),
    # Waiting on a command they started: leaning back, hands behind the head,
    # a glance to each side now and then.
    "wait": (300, [{"arm_l": "behind", "arm_r": "behind", "arms_back": True, **f} for f in (
        {}, {}, {"bob": 1}, {"bob": 1}, {"head": (1, 0)}, {"head": (1, 0)},
        {"face": "blink"}, {}, {"bob": 1}, {"head": (-1, 0)}, {"head": (-1, 0)}, {},
    )]),
    # Out of quota: the head on the desk, a slow sigh. Only what lies on the desk or
    # shows above it is drawn (cut), as this picture goes in front of the desk.
    "slump": (450, [{"face": "slump", "bob": 3, "head": (0, 6 + d), "arm_l": "flat", "arm_r": "flat", "cut": 25}
                    for d in (0, 0, 0, 1, 1, 1)]),
    # The laptop blew up: hands up, trembling; then scratching the head.
    "shock": (90, [{"face": "shock", "arm_l": "up", "arm_r": "up", "head": (d, 0)} for d in (0, 1, 0, -1)]),
    "scratch": (260, [{"face": "soot", "arm_r": a, "bob": b} for a, b in (
        ("scratch", 0), ("scratch2", 0), ("scratch", 0), ("scratch2", 0), ("scratch", 1), ("scratch", 1))]),
    # Walking off with the head down.
    "trudge": (190, [
        {"legs": "walk1", "bob": 1, "head": (0, 1), "face": "sad"}, {"head": (0, 1), "face": "sad"},
        {"legs": "walk2", "bob": 1, "head": (0, 1), "face": "sad"}, {"head": (0, 1), "face": "sad"},
    ]),
    # Waving with the viewer's-right hand.
    "wave": (180, [
        {"arm_r": "up"}, {"arm_r": "up2"}, {"arm_r": "up"}, {"arm_r": "up2"},
    ]),
}

# ---------------------------------------------------------------- identities

SKINS = {
    "light": {"s": "#ffdcc0", "S": "#f2bc98", "r": "#ff9e94"},
    "warm": {"s": "#f6c79c", "S": "#e0a878", "r": "#f08a7a"},
    "tan": {"s": "#d9a070", "S": "#bb8254", "r": "#d9765e"},
    "brown": {"s": "#a8714a", "S": "#8a5836", "r": "#b85c48"},
    "deep": {"s": "#845236", "S": "#6a3e26", "r": "#a04a3a"},
}

HAIR_COLORS = {
    "brown": {"h": "#7a4a30", "H": "#5e3622", "j": "#a26a48"},
    "black": {"h": "#2c2c3a", "H": "#1e1e2a", "j": "#4a4a62"},
    "blonde": {"h": "#f0c460", "H": "#d0a040", "j": "#ffe49a"},
    "ginger": {"h": "#d0683a", "H": "#a84e28", "j": "#ec9060"},
    "pink": {"h": "#f08aa8", "H": "#d06c8c", "j": "#ffb4c8"},
    "blue": {"h": "#3a5aa8", "H": "#2c4688", "j": "#5f80cc"},
    "silver": {"h": "#c4c8d4", "H": "#9ea4b4", "j": "#e6e8f0"},
    "green": {"h": "#4f9a6a", "H": "#3a7a52", "j": "#78c08e"},
}

# Hairstyles in h (hair), H (shade) and j (shine), in head rows.
HAIR = {
    "messy": {
        1: "..........hh..........",
        2: ".......hhhhhhhh.......",
        3: ".....hhhhhhhhhhhh.....",
        4: "....hhhhhhhhhhhhHH....",
        5: "...hhhhhhhhhhhhhHHH...",
        6: "...hhhjjhhhhhhhhhHH...",
        7: "...hhhhh.hhhh.hhhhH...",
        8: "...hh............hH...",
        9: "...h..............H...",
    },
    "buns": {
        0: "...hhh..........hhh...",
        1: "..hhjhh........hhjhh..",
        2: "..hhhhhhhhhhhhhhhhHh..",
        3: "..hhhhhhhhhhhhhhhHHh..",
        4: "...hhhhhhhhhhhhhhhH...",
        5: "...hhhhhhhhhhhhhhhH...",
        6: "...hhhhjhhhhhhhhhhH...",
        7: "...hh.hh.hhhh.hh.hH...",
        8: "...hh............hH...",
        9: "...h..............H...",
        10: "...h..............H...",
    },
    "long": {
        2: ".......hhhhhhhh.......",
        3: ".....hhhhhhhhhhhh.....",
        4: "....hhhhhhhhhhhhhh....",
        5: "...hhhhhhhhhhhhhhhH...",
        6: "...hhhjjhhhhhhhhhHH...",
        7: "...hhhhhhh..hhhhhhH...",
        8: "...hhh..........hhH...",
        9: "..hhh............hHH..",
        10: "..hhh............hHH..",
        11: "..hhh............hHH..",
        12: "..hh..............HH..",
        13: "..hh..............HH..",
        14: "..hh..............HH..",
        15: "..hh..............HH..",
        16: "..hh..............HH..",
    },
    "swept": {
        2: ".......hhhhhhhh.......",
        3: ".....hhhhhhhhhhhh.....",
        4: "....hhhhhhhhhhhhhh....",
        5: "...hhhjjhhhhhhhhhhh...",
        6: "...hhhhhhhhhhhhhhhH...",
        7: "...hhhhhhhhhhh....H...",
        8: "...hhhhh..........H...",
    },
    "short": {
        3: "........hhhhhh........",
        4: "......hhhhhhhhhh......",
        5: ".....hhhhhhhhhhhH.....",
        6: "....hhhjhhhhhhhhHH....",
        7: "....hhhhhhhhhhhhhH....",
        8: "...hh............hH...",
    },
    "spiky": {
        0: ".....h...h...h..h.....",
        1: "....hhh.hhh.hhh.hhh...",
        2: "....hhhhhhhhhhhhhhH...",
        3: "...hhhhhhhhhhhhhhhH...",
        4: "...hhjjhhhhhhhhhhhH...",
        5: "...hhhhhhhhhhhhhhhH...",
        6: "...hhhhhhhhhhhhhhhH...",
        7: "...hh.hhh.hhhh.hhhH...",
        8: "...h..............H...",
    },
    "curly": {
        0: ".....hhhhhhhhhhhh.....",
        1: "...hhhhhhhhhhhhhhhh...",
        2: "..hhhhhjhhhhhhhhhhhh..",
        3: ".hhhhjhhhhhhhhhhhhhhH.",
        4: ".hhhhhhhhhhhhhhhhhhHH.",
        5: ".hhhhhhhhhhhhhhhhhhHH.",
        6: ".hhhhhhhhhhhhhhhhhhHH.",
        7: ".hhhhh.h.hhhh.h.hhhHH.",
        8: ".hhh..............hHH.",
        9: ".hhh..............hHH.",
        10: "..hh..............hH..",
    },
    "bob": {
        2: ".......hhhhhhhh.......",
        3: ".....hhhhhhhhhhhh.....",
        4: "....hhhhhhhhhhhhhH....",
        5: "...hhhjjhhhhhhhhhHH...",
        6: "...hhhhhhhhhhhhhhHH...",
        7: "...hhhhhhhhhhhhhhHH...",
        8: "..hhh............hHH..",
        9: "..hhh............hHH..",
        10: "..hhh............hHH..",
        11: "..hhh............hHH..",
        12: "..hhH............HHH..",
    },
    "ponytail": {
        2: ".......hhhhhhhh.......",
        3: ".....hhhhhhhhhhhh.....",
        4: "....hhhhhhhhhhhhhh....",
        5: "...hhhjjhhhhhhhhhhH...",
        6: "...hhhhhhhhhhhhhhhHhh.",
        7: "...hhhhh.hhhhhhhhhHhh.",
        8: "...hh.............hhh.",
        9: "...h...............hh.",
        10: "...................hh.",
        11: "...................hH.",
        12: "....................H.",
    },
}

# Extras on top of the hair, in head rows. Each has fixed colours or a choice.
EXTRAS = {
    "beanie": {
        "rows": {
            0: "..........nn..........",
            1: ".........aaaa.........",
            2: "......aaaaaaaaaa......",
            3: ".....aaaaaaaaaaaa.....",
            4: "....aaaaaaaaaaaaaa....",
            5: "...aaaaaaaaaaaaaaaa...",
            6: "...AAAAAAAAAAAAAAAA...",
        },
        "colors": [{"a": "#34344a", "A": "#4c4c68", "n": "#e8e8f0"},
                   {"a": "#c0504a", "A": "#9c3a36", "n": "#fff4ea"},
                   {"a": "#4f9a6a", "A": "#3a7a52", "n": "#fff4ea"}],
    },
    "cap": {
        "rows": {
            2: ".......aaaaaaaa.......",
            3: ".....aaaaaaaaaaaa.....",
            4: "....aaaaaannaaaaaa....",
            5: "...aaaaaaannaaaaaaa...",
            6: "..AAAAAAAAAAAAAAAAAA..",
        },
        "colors": [{"a": "#f2c94c", "A": "#d8a92a", "n": "#ffffff"},
                   {"a": "#4a6cc0", "A": "#3a56a0", "n": "#ffffff"},
                   {"a": "#e06a6a", "A": "#c04e4e", "n": "#ffffff"}],
    },
    "headphones": {
        "rows": {
            1: "......aaaaaaaaaa......",
            2: ".....a..........a.....",
            3: "....a............a....",
            4: "...a..............a...",
            5: "..a................a..",
            6: "..a................a..",
            7: "..a................a..",
            8: ".AAA..............AAA.",
            9: ".AAA..............AAA.",
            10: ".AAA..............AAA.",
            11: ".AAA..............AAA.",
        },
        "colors": [{"a": "#f4f4f8", "A": "#ff8f7a"},
                   {"a": "#3a3a48", "A": "#5fc0d8"},
                   {"a": "#f4f4f8", "A": "#9a82cc"}],
    },
    "star": {
        "rows": {
            3: "................y.....",
            4: "...............yyy....",
            5: "................y.....",
        },
        "colors": [{"y": "#ffd45e"}],
    },
    "flower": {
        "rows": {
            4: ".....y................",
            5: "....yYy...............",
            6: ".....y................",
        },
        "colors": [{"y": "#ff8fb4", "Y": "#ffd45e"}, {"y": "#ffffff", "Y": "#ffd45e"}],
    },
    "glasses": {
        "rows": {
            8: ".....ggggg..ggggg.....",
            9: ".....g...gggg...g.....",
            10: ".....g...g..g...g.....",
            11: ".....ggggg..ggggg.....",
        },
        "colors": [{"g": "#6a5a8c"}, {"g": "#8a6a4a"},
                   {"g": "#c0504a"}, {"g": "#4a7ac0"}],
    },
    "freckles": {
        "rows": {12: "....S.S.......S.S....."},
        "colors": [{}],
    },
}
HAT_OK = {"messy", "long", "swept", "short", "curly", "bob", "ponytail"}
PHONES_OK = {"messy", "long", "swept", "short", "bob"}
CLIP_OK = {"messy", "long", "swept", "short", "bob", "ponytail", "buns", "curly"}


def make_identity(style, hair_color, skin, extras):
    """extras: list of (name, colour index)."""
    rows = dict(HAIR[style])
    colors = {**SKINS[skin], **HAIR_COLORS[hair_color]}
    for name, ci in extras:
        ex = EXTRAS[name]
        for y, line in ex["rows"].items():
            rows[y] = overlay_line(rows.get(y, "." * GRID_W), line)
        colors.update(ex["colors"][ci])
    return {"rows": rows, "colors": colors}


def overlay_line(below, above):
    assert len(below) == GRID_W and len(above) == GRID_W, (below, above)
    return "".join(a if a != "." else b for a, b in zip(above, below))


def pick_trio(seed):
    """Three different people: distinct hairstyles and hair colours, random extras."""
    rng = random.Random(seed)
    styles = rng.sample(sorted(HAIR), 3)
    hair_colors = rng.sample(sorted(HAIR_COLORS), 3)
    people = []
    for style, hair_color in zip(styles, hair_colors):
        skin = rng.choice(sorted(SKINS))
        extras = []
        roll = rng.random()
        if roll < 0.3 and style in HAT_OK:
            hat = rng.choice(["beanie", "cap"])
            extras.append((hat, rng.randrange(len(EXTRAS[hat]["colors"]))))
        elif roll < 0.45 and style in PHONES_OK:
            extras.append(("headphones", rng.randrange(3)))
        elif roll < 0.65 and style in CLIP_OK:
            clip = rng.choice(["star", "flower"])
            extras.append((clip, rng.randrange(len(EXTRAS[clip]["colors"]))))
        if rng.random() < 0.35:
            extras.append(("glasses", rng.randrange(4)))
        if rng.random() < 0.25:
            extras.append(("freckles", 0))
        people.append((style, hair_color, skin, extras))
    return people

# ---------------------------------------------------------------- outfits (one per model)

# Torso rows 0-6. Arms take the c/C colours, so sleeves match. Keys are what the
# mod matches models to (see MODEL_OUTFITS in main.js); "plain" is for the rest.
OUTFITS = {
    "plain": {
        "label": "Any other model",
        "colors": {"c": "#b8bcc6", "C": "#9a9eaa"},
        "rows": {},
    },
    "claude": {
        "label": "Claude",
        "colors": {"c": "#e08a68", "C": "#c46e50", "d": "#fff4ea"},
        "rows": {1: ".........d..d.........",
                 2: ".........d..d.........",
                 4: "......CCCCCCCCC......."},
    },
    "qwen4": {
        "label": "Qwen4",
        "colors": {"c": "#8a6ad8", "C": "#6e52b8", "d": "#f4f0ff"},
        "rows": {y: ".........dddd........." for y in range(6)},
    },
    "qwen3.6": {
        "label": "Qwen3.6",
        "colors": {"c": "#a585d6", "C": "#8a6abd", "d": "#7a5aa8", "D": "#6a4c96"},
        "rows": {0: ".......dddddddd.......",
                 1: ".......DDDDDDDD......."},
    },
    "qwen3.8": {
        "label": "Qwen3.8",
        "colors": {"c": "#c26aa0", "C": "#a2508a", "d": "#fff0f6"},
        "rows": {0: ".......dd....dd.......",
                 1: "..........d...........",
                 2: "..........d..........."},
    },
    "deepseek-v4": {
        "label": "DeepSeek V4",
        "colors": {"c": "#2e4592", "C": "#223676", "d": "#ffd45e"},
        "rows": {1: "............d.........",
                 2: "...........d..........",
                 3: "..........ddd.........",
                 4: "...........d..........",
                 5: "..........d..........."},
    },
    "deepseek-v4.1": {
        "label": "DeepSeek V4.1",
        "colors": {"c": "#7cc0f4", "C": "#5aa2dc", "d": "#ffd45e", "k": "#eaf4ff"},
        "rows": {0: ".......kkkkkkkk.......",
                 1: "............d.........",
                 2: "...........d..........",
                 3: "..........ddd.........",
                 4: "...........d..........",
                 5: "..........d..........."},
    },
    "gemma": {
        "label": "Gemma",
        "colors": {"c": "#4fb3a9", "C": "#3a958c", "d": "#ffb0cc", "D": "#e0608c"},
        "rows": {2: "..........dd..........",
                 3: ".........dDDd.........",
                 4: "..........dd.........."},
    },
    "scarf": {
        "label": "Green hoodie, pink scarf (free for a model you pick)",
        "colors": {"c": "#3fae6a", "C": "#2e8e52", "d": "#e0509a", "D": "#c0397e"},
        "rows": {0: ".......dddddddd.......",
                 1: ".......dddddddd.......",
                 2: "........dd............",
                 3: "........DD............"},
    },
    "llama": {
        "label": "Llama",
        "colors": {"c": "#efe2c4", "C": "#d4c29c", "d": "#e2cfa6"},
        "rows": {0: ".......dddddddd.......",
                 **{y: "........C....C........" for y in range(1, 6)}},
    },
    "mistral": {
        "label": "Mistral",
        "colors": {"c": "#f6f2ea", "C": "#ddd6c8", "d": "#e8902e", "D": "#c4721c"},
        "rows": {0: ".......dd....dd.......",
                 1: ".....dddd....dddd.....",
                 2: ".....ddddd..ddddd.....",
                 3: ".....dddddddddddD.....",
                 4: ".....dddddddddddD.....",
                 5: ".....dddddddddddD.....",
                 6: ".....DDDDDDDDDDDD....."},
    },
    "nemotron": {
        "label": "Nemotron",
        "colors": {"c": "#9bd056", "C": "#7cb23c", "d": "#2f3a5a", "k": "#f4f8ec"},
        "rows": {0: ".......kk.dd.kk.......",
                 **{y: "..........dd.........." for y in range(1, 6)}},
    },
    "nuextract": {
        "label": "NuExtract",
        "colors": {"c": "#ffd95e", "C": "#e8bc3e", "d": "#6f8fd0", "D": "#56729f"},
        "rows": {0: "........d....d........",
                 1: "........d....d........",
                 2: "........dddddd........",
                 3: "........dddddd........",
                 4: ".....dddddddddddd.....",
                 5: ".....dddddddddddD.....",
                 6: ".....DDDDDDDDDDDD....."},
    },
    "glm": {
        "label": "GLM",
        "colors": {"c": "#f6f8fb", "C": "#d6dde6", "d": "#4cc6d8", "k": "#b8c2cf"},
        "rows": {0: ".........dddd.........",
                 1: "..........dd..........",
                 2: "..........k...d.......",
                 3: "..........k..kk.......",
                 4: "..........k...........",
                 5: "..........k..........."},
    },
}

# GPT models: a color and a sign on the chest by tier (Terra: a leaf, Sol: a sun,
# Astra: a star), and one, two or three marks low on the shirt for 6.1, 6.2, 6.3
# (none for any other version).
GPT_TIERS = {
    "terra": ({"c": "#6a9a4a", "C": "#527c38", "d": "#d4f0a0", "D": "#8a6040", "k": "#f4efe0"},
              [(12, 1, "d"), (11, 1, "d"), (10, 2, "d"), (11, 2, "d"), (12, 2, "d"), (10, 3, "d"), (9, 3, "D")]),
    "sol": ({"c": "#f0a030", "C": "#d4861c", "d": "#fff07a", "D": "#ffd84a", "k": "#fff8e8"},
            [(10, 1, "d"), (11, 1, "d"), (9, 2, "d"), (10, 2, "d"), (11, 2, "d"), (12, 2, "d"), (10, 3, "d"), (11, 3, "d"),
             (8, 1, "D"), (13, 1, "D"), (8, 3, "D"), (13, 3, "D")]),
    "astra": ({"c": "#3c3f9a", "C": "#2e3080", "d": "#ffffff", "D": "#ffd84a", "k": "#c8ccff"},
              [(10, 1, "d"), (9, 2, "d"), (10, 2, "d"), (11, 2, "d"), (10, 3, "d"), (13, 1, "D"), (7, 3, "D")]),
}
GPT_MARKS = {0: [], 1: [10], 2: [8, 12], 3: [7, 10, 13]}


def gpt_outfit(tier, minor):
    colors, sign = GPT_TIERS[tier]
    rows = {y: ["."] * 22 for y in range(6)}
    # The sign a row higher than drawn (up to the collar), the marks on the hem.
    for x, y, ch in sign:
        rows[y - 1][x] = ch
    for x in GPT_MARKS[minor]:
        for y in (4, 5):
            rows[y][x] = rows[y][x + 1] = "k"
    return {"label": f"GPT {'6.' + str(minor) + ' ' if minor else ''}{tier.title()}", "colors": dict(colors),
            "rows": {y: "".join(r) for y, r in rows.items()}}


for _tier in GPT_TIERS:
    for _minor in GPT_MARKS:
        OUTFITS[f"gpt-{_tier}{'-6.' + str(_minor) if _minor else ''}"] = gpt_outfit(_tier, _minor)

# The janitor's: blue overalls with straps over a white shirt (not for a model).
JANITOR = {
    "label": "Janitor",
    "colors": {"c": "#4a6a9a", "C": "#3a567e", "d": "#f4f0e6", "D": "#f2c84b"},
    "rows": {0: ".......dddddddd.......",
             1: ".......dDddddDd.......",
             2: ".......cDccccDc.......",
             3: ".......cccDDccc......."},
}

# ---------------------------------------------------------------- drawing


def rgba(hexs):
    h = hexs.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4)) + (255,)


def stamp(canvas, grid, ox, oy, mirror=False):
    for y, line in enumerate(grid):
        if mirror:
            line = line[::-1]
        for x, ch in enumerate(line):
            cx, cy = ox + x + PAD, oy + y
            if ch != "." and 0 <= cx < W and 0 <= cy < H:
                canvas[cy][cx] = ch


def patch(grid, rows):
    """A copy of grid with the rows dict laid over it ("." keeps what is below)."""
    out = [list(r) for r in grid]
    for y, line in rows.items():
        assert len(line) == GRID_W, (y, line, len(line))
        while y >= len(out):
            out.append(["."] * GRID_W)
        for x, ch in enumerate(line):
            if ch != ".":
                out[y][x] = ch
    return ["".join(r) for r in out]


def compose(identity, outfit, pose):
    p = {**POSE, **pose}
    bob = p["bob"]
    hx, hy = p["head"]
    canvas = [["."] * W for _ in range(H)]
    stamp(canvas, LEGS[p["legs"]], 0, LEGS_Y)
    stamp(canvas, patch(TORSO, outfit["rows"]), 0, TORSO_Y + bob)
    head = patch(patch(HEAD, FACES[p["face"]]), identity["rows"])

    def arms():
        for side, (sx, sy) in (("arm_l", SHOULDER_L), ("arm_r", SHOULDER_R)):
            grid, dx, dy = ARMS[p[side]]
            if side == "arm_l":
                stamp(canvas, grid, sx + dx, sy + dy + bob)
            else:  # mirrored around the shoulder
                width = max(len(r) for r in grid)
                stamp(canvas, grid, sx - width + 1 - dx, sy + dy + bob, mirror=True)

    # Arms in front of the head, or (hands behind the head) behind it.
    if p.get("arms_back"):
        arms()
        stamp(canvas, head, hx, hy + bob)
    else:
        stamp(canvas, head, hx, hy + bob)
        arms()
    # Below the desk's top only the head shows: the body is behind the desk.
    if p.get("cut"):
        body = [["."] * W for _ in range(H)]
        stamp(body, head, hx, hy + bob)
        canvas[p["cut"] - 1:] = body[p["cut"] - 1:]
    return canvas


def render(canvas, colors):
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    for y, row in enumerate(canvas):
        for x, ch in enumerate(row):
            if ch != ".":
                im.putpixel((x, y), rgba(colors[ch]))
    out = im.copy()
    line = rgba(OUTLINE)
    for y in range(H):
        for x in range(W):
            if im.getpixel((x, y))[3]:
                continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < W and 0 <= ny < H and im.getpixel((nx, ny))[3]:
                    out.putpixel((x, y), line)
                    break
    return out


def frames_for(identity, outfit, animation):
    colors = {**BASE_COLORS, **outfit["colors"], **identity["colors"]}
    _, poses = ANIMATIONS[animation]
    return [render(compose(identity, outfit, pose), colors) for pose in poses]

