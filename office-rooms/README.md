# Office rooms

Your agents have an office. This pixel-art strip for a Herdr layout gives every space
with agents a room in the space's color, with a desk per agent, so one look tells you
who works, who waits for you and who is on the sofa.

![Two rooms with agents at their desks, two more chatting on a sofa, and a garden with blossoming trees](../docs/office-rooms.png)

It follows your sun, your weather and the calendar:

![The office on a summer night, the lamps on and the garden dark](../docs/office-rooms-night.png)
![The office on Halloween, with pumpkins, bats and cobwebs](../docs/office-halloween.png)

## What you see

### The agents

- Working agents sit at their desk, and their laptop blinks.
- Agents that are only waiting on a shell command lean back with their hands
  behind their neck. For OpenCode that's a running shell tool, seen by the
  [ujell core](../ujell-core/README.md) mod; for Claude Code, a status
  saying a shell is still running. An agent whose turn ended (done or idle)
  while a task it started still runs in the background stays at its desk
  that way too, the task in its tooltip: the terminal's records say so, and
  the office asks `hc get` about such agents every 10 seconds while the
  window is active.
- Blocked agents wave with a red "!".
- Done agents show a green check and wave both hands.
- When an OpenCode agent's model gives an error instead of an answer, you see it.
  Out of quota, the agent puts its head on the desk under an empty battery. For any
  other error the laptop blows up, and the agent wonders what that was, with soot on
  its face. Then it walks off under a rain cloud, which stays until a message works
  again. Hover the agent for what the provider said.

  ![Three desks: a head on the desk under an empty battery, a laptop blowing up, and an agent with soot on its face scratching its head; a fourth agent drinks coffee under a rain cloud](../docs/office-errors.png)

- Idle agents get up and walk along the corridor at the front to the waiting
  room, with a tag in their space's color. It grows with them: a sofa (where
  they chat, or doze when alone), a coffee machine, a snack machine, a nap
  nook with curtains and a game console with two beanbags turn up as needed,
  in a different order each time the office opens, only as many as it takes
  for everyone. Now and then (every minute or two) someone gets up and goes
  to a free place at another station, if there is one.
  A station stays once it's there, so the office keeps its size, until the
  office opens again or the pane gets too narrow for it. When they have work
  again, they walk back. No trip takes more than 3 seconds: from far rooms
  they run.
- Comings and goings: a new agent walks in through its office's door to its
  desk (or straight to the waiting room when idle), and one you close walks
  out through it and fades. On another machine they use that office's door.
  A new room, desk, station or bin fades in. (What's there when the office
  opens is just there.)

### The building and the garden

- Spaces without agents are free rooms behind a door in a hall between the
  rooms and the waiting room; a dot-matrix board over it shows how many.
  Click the door for a key to each.
- With few agents the office stays small: the waiting room takes a little of
  the spare width, and the rest becomes a garden behind a brick wall, with
  trees, bushes, tulips, daisies and a sunflower, a lamp, and birds perched
  in the trees (asleep at night). A dog sits by its house (inside it at night
  or in bad weather), a cat on the fence; by day a rabbit and butterflies, at
  night a hedgehog. Now and then a bird flies to another tree, the dog wanders
  off and back, or the cat walks along the fence. Rain and snow send them in. Too little
  room for one, and there's no garden. With other machines and still more
  room (once this garden has room for the doghouse), smaller gardens with
  trees, flowers and a lamp go between their offices too, each behind a brick
  wall.

### Racks, lamps and the bin

- Terminals that aren't agents (a shell, a dev server, an editor) are server
  racks at the end of their space's room: only the power lights on while the
  shell waits for a command, blinking green and amber while something runs.
  Hover one for what runs; click it to open its tab. A room shows three; more
  get a "+N". A space with only such terminals stays a free room. A command that
  Claude Code runs in the background is a rack too, blinking; click it for its agent.
- A small lamp on the floor right of each desk shows the git status of the
  agent's folder, when it's a repository: green when clean, amber with changes
  not committed, blue with commits to push or pull, blinking red with merge
  conflicts (gray until known). Hover it for the branch and counts.
- In a corner left of the rooms stands a bin. When you close an agent, the
  mess on its desk goes in it: the messier the desk, the more. It fills up and
  then overflows with bags beside it, until now and then a janitor comes in
  through the hall's door, empties it and leaves with the bag. When the pane
  is short of room, the bin's corner goes first. (The count is kept in the
  shared `office-rooms.waste` key, so every window shows the same bin.)

### Other computers

- Behind a brick wall where this office ends, each other Herdr machine has an
  office of its own, each in a different style (floor, desks, screens, walls):
  the machine's name on a wooden sign hanging on chains at the top middle, a
  hall with its own free rooms' door and board, then a room per space. Their
  agents show up only while they work or wait for you; done, they stay at
  their desk with the check until you've looked; idle, they've gone home, and
  with nobody at work the lights are off over an empty desk.
  When the machine can't be reached, everyone leaves, its whole office is dark
  and its board says OFFLINE.
- While another computer's Herdr is connected to this one (someone controls
  this computer from theirs), a security camera hangs high in the corner of
  each of this office's rooms, its red light blinking. Nobody connected, no
  cameras. Hover one for who. The
  [remote-clients](../remote-clients/README.md) mod sees the connections: it
  has to be in a layout on this computer too (it shares the shared
  `remote.clients` key).

### Day, weather and seasons

- With a location set, the office follows the sun and the weather: at dusk the
  windows show a sunset, at night stars, and the lamps come on; clouds, rain,
  snow, fog or a storm show in the windows and the garden, and on a clear day
  the sun.
- After dark, the lights in the waiting room are off while nobody is in it,
  and come on when someone walks in. Decorations with lights or candles of
  their own, like the Christmas tree, stay on.
- The garden follows the seasons, and the office is decorated on festive days
  (see [Seasons and festive days](#seasons-and-festive-days)).

### Hover and click

Hover a person for their space, title and status; click them or their desk to
open their tab. Click a room's nameplate, or a key behind the door, to show
that space.

### Clothes and desks

An agent's clothes show its model: Claude Code agents wear a terracotta hoodie;
OpenCode agents wear their model's outfit (Qwen, DeepSeek, Gemma, Llama,
Mistral, Nemotron, NuExtract, GLM), and anything else a plain grey tee. Who the
person is (hair, skin, glasses, hats) is separate from the model: each outfit
comes with six different people.

Desks fill up as a session goes on, in six steps: papers; a mug; books and a
phone; a folder under the books and a pile of books behind the desk; a tall
stack of paper, a second pile and paper balls on the floor; a higher pile,
another mug and more paper balls (the desk's flowers make way). An OpenCode
session counts by its tokens (100k, 400k, 1M, 2.5M, 6M, 15M), from the shared
`opencode.tokens` key that [ujell core](../ujell-core/README.md) writes. Other
agents, and all of them without the core, count by time (10
and 30 minutes, then 1, 2, 3 and 5 hours) since their session started
(`opencode.started`) or since the office first saw them, kept in the shared
`office-rooms.seen` key so a restart doesn't tidy every desk. A demo agent can
give its `tokens`, or its `age` in minutes.

An OpenCode agent's running subagents each get a screen of their own on its
desk, which grows to make room: the first on the right, the second on the
left, the third on the right again; with more, a small "+N" shows how many
more (hover a screen or the badge for what they're doing). They come from the
shared `opencode.subagents` key that ujell core writes; a demo
agent can give `subagents` as a number or a list of `{ "title", "agent" }`.
A tab opened on a subagent gets no desk of its own: it's already on its agent's.
Once the subagent has finished, its screen is off, and goes when you close the tab.

OpenCode's errors come from the shared `opencode.errors` key that ujell core
writes. It asks OpenCode after each turn, so an agent waits at its desk for up
to 5 seconds until that is known. On another machine, an agent that is done stays at
its desk with its error until you've looked. A demo agent that is idle or done can
have an `error`: `limit` or `error`.

Claude Code's subagents and workflows get screens the same way, on this machine
and on others; its background commands get server racks. Claude can't be asked for
them: the hook of
[Spaces with their agents](../spaces-agents/README.md#claude-codes-subagents)
labels Claude's terminal with each, and ujell core reads those labels. Claude tells
of its background commands only when its turn ends or a subagent stops, so a rack
comes, and goes, no sooner than that. An agent whose turn ended stays at its desk
while a subagent of its own still works.

The git lamp, which needs ujell core too, runs
`git --no-optional-locks status --porcelain=v2 --branch` in
each agent's folder every 15 seconds (on that agent's machine, through Herdr,
for other machines), and only while the window is active after the first
look. It needs `git` on the machine's PATH; it takes no locks, so it doesn't
get in the way of an agent's own git commands.

A sticker on each desk names who provides the
model: OpenCode's provider, or `anthropic` for Claude Code (hover it for the
full model).

## Install

What is needed:

| For | You need |
|---|---|
| The office | Herdr 0.1.21 or newer, and [a layout that shows it](#setup) |
| Git lamps, and OpenCode's subagents, errors and model outfits | [ujell core](../ujell-core/README.md) in the layout; without it there are no lamps, and OpenCode agents have no screens for subagents and plain clothes, and just leave when their model gives an error |
| Claude Code's subagents and background commands | ujell core, and the [five hooks in Claude's settings](../spaces-agents/README.md#claude-codes-subagents) that come with Spaces with their agents, on each machine Claude runs on; without them these screens and racks never appear, and nothing says so |

Only the first row is a must. From the root of the checkout, run the commands for
your OS. They stop if the mod is already installed.

**macOS / Linux**

```sh
test ! -e ~/.config/herdr-app/mods/office-rooms && mkdir -p ~/.config/herdr-app/mods/office-rooms && cp -R office-rooms/main.js office-rooms/mod.json office-rooms/assets.js office-rooms/calendar.js office-rooms/claude.js office-rooms/festive.js office-rooms/trouble.js office-rooms/assets ~/.config/herdr-app/mods/office-rooms/
```

**Windows (PowerShell)**

```powershell
$dest = "$env:USERPROFILE\.config\herdr-app\mods\office-rooms"
if (Test-Path $dest) { throw "office-rooms is already installed" }
New-Item -ItemType Directory -Path $dest | Out-Null
Copy-Item office-rooms\main.js, office-rooms\mod.json, office-rooms\assets.js, office-rooms\calendar.js, office-rooms\claude.js, office-rooms\festive.js, office-rooms\trouble.js -Destination $dest
Copy-Item office-rooms\assets -Destination $dest -Recurse
```

## Setup

Add a block to your layout where the strip should go, for example in the column
with your terminals:

```json
{
  "id": "office-rooms",
  "type": "block",
  "content": { "mod": "office-rooms" },
  "size": { "px": 160 },
  "min": 156,
  "max": 400
}
```

The scene is 78 art pixels tall and is drawn at 3 px per art pixel when it fits
(about 234 px tall and wide enough for every room), else at 2 px (156 px). A
taller block shows more wall above the rooms. When the rooms don't fit the
width at 2 px, the strip is cut off on the right.

Room colors come from the shared `space.colors` key that a spaces sidebar mod
sets (as [Spaces with their agents](../spaces-agents/README.md) does); without
it each space gets a color from its ID.

OpenCode models come from the shared `opencode.models` key that
[ujell core](../ujell-core/README.md) writes. Without that mod, OpenCode
agents wear the plain tee. Herdr doesn't say which model a Claude Code agent
runs, so all of them wear the Claude hoodie.

To dress another model in one of the outfits, give the block an `outfits` prop:
part of the model's name (case ignored) to an outfit, tried before the built-in
matches.

```json
"content": { "mod": "office-rooms", "props": { "outfits": { "my-model": "scarf" } } }
```

Outfits: `plain`, `claude`, `qwen4`, `qwen3.6`, `qwen3.8`, `deepseek-v4`,
`deepseek-v4.1`, `gemma`, `scarf` (green hoodie and pink scarf, matched by no
model), `llama`, `mistral`, `nemotron`, `nuextract`, `glm`, and for GPT
`gpt-terra`, `gpt-sol` and `gpt-astra`, each also as `-6.1`, `-6.2` and `-6.3`
(for example `gpt-sol-6.2`).

GPT models dress by tier: Terra in green with a leaf, Sol in orange with a
sun, Astra in deep blue with a star. One, two or three marks on the hem tell
6.1, 6.2 and 6.3 apart; other versions (such as 6 or 5.6) wear the tier
without marks, and other tiers (such as Luna) the plain outfit. Ids written
`gpt-6.1-sol`, `gpt-6-1-sol` or `gpt-61-sol` all match.

To follow the sun, give the block a `location` prop with your latitude and
longitude in degrees (north and east positive). The sun's position is computed
in the mod from the clock. The weather is asked of
[Open-Meteo](https://open-meteo.com) for that latitude and longitude every half
hour; that's the only thing the mod sends anywhere. Without a location the
office stays in clear daylight. A `sky` prop of `"day"`, `"dusk"` or `"night"`
fixes the light instead, and a `weather` prop of `"clear"`, `"clouds"`,
`"rain"`, `"snow"`, `"fog"` or `"storm"` fixes the weather (and asks nothing
online).

```json
"props": { "location": { "lat": 48.1, "lon": 11.6 } }
```

### Seasons and festive days

![Christmas in the snow, with a tree, string lights and a snowman](../docs/office-christmas.png)
![Cherry blossom at dusk, with lanterns and a picnic](../docs/office-cherry-blossom.png)
![Midsummer, with a maypole and flower wreaths](../docs/office-midsummer.png)

All of it is on until you turn it off, each by itself, in the
[settings panel](../mod-settings/README.md) or with the props below.

- **Seasons** (`seasons`): blossom, full green, falling leaves, bare trees. They
  go by the month, and are half a year apart south of the equator (from
  `location`). Snow lies only while it snows there.
- **Festive days**, in the order of the year: `carnival`, `lunar-new-year`,
  `ramadan`, `valentines-day`, `sugar-feast`, `st-patricks-day`, `nowruz`,
  `holi`, `easter`, `cherry-blossom`, `1-may`, `hidrellez`,
  `feast-of-sacrifice`, `pride`, `midsummer`, `mid-autumn-festival`,
  `oktoberfest`, `german-unity`, `halloween`, `turkish-republic-day`, `diwali`,
  `dia-de-muertos`, `st-martins-day`, `thanksgiving`, `advent`, `hanukkah`,
  `christmas` and `new-year`.
- **Extras**: the office's birthday (`birthday`), every year on the day it first
  opened, kept in the shared `office-rooms.born` key; and pizza on Fridays from
  3 pm (`friday`).

When days overlap, the shortest shows; if they are equally long, they take turns
each time the office opens. 24 to 26 December is always Christmas. Garlands and
hats leave status, outfits and the free rooms' board readable; someone whose hair
or headwear a hat doesn't fit goes without.

Lanterns and pumpkins in the garden light up after dark, when it's dry. Fires burn
in any weather. Fireworks go up over the garden after dark while the window is
active: three every two minutes at New Year, one every ten minutes at Lunar New
Year, Turkish Republic Day and Diwali. A garden needs its room, so a narrow office
shows only what's inside.

The dates are worked out in the mod for any year; nothing is asked online. Days
that follow the moon can differ by a day from those announced where you live, the
Islamic ones above all, and more likely in far years.

`decorationsOff` lists what you don't want. `decorationsShow` shows one now: a
name from above, a season (`winter`, `spring`, `summer`, `autumn`) or a date such
as `"2027-02-06"`. Take it out to go back to today.

```json
"props": { "decorationsOff": ["carnival", "friday"], "decorationsShow": "halloween", "sky": "night" }
```

### Made-up agents

To see the scene with agents you don't have, give a block a `demo` prop with
made-up spaces and agents (an agent may name a `model`, such as
`"provider/deepseek-v4"`). They are drawn like real ones, and clicking them does
nothing:

```json
"props": { "demo": {
  "spaces": [{ "id": "d1", "name": "api", "machine": "build-box" }],
  "agents": [{ "space": "d1", "status": "working" }, { "space": "d1", "status": "blocked" }]
} }
```

Add `"only": true` to the demo to leave out your real spaces and agents, and
`"doorOpen": true` to start with the free rooms' door open, `"order"` (for
example `["games", "sofa"]`) to fix the order the waiting room's stations
appear in, `"offline"` (a list of machine names) to show those machines
as unreachable, `"waste"` (a number, 0 to 20) to fill the bin, and
`"janitorEvery"` (seconds) to have the janitor come by more often. A demo
agent can `arrive` and `leave` so many seconds after the office opens, and
a working one with `"waiting": true` waits on a shell. A demo agent's `git`
(`"clean"`, `"changes"`, `"ahead"`, `"behind"` or `"conflict"`) lights its
lamp, and `"terminals"` adds racks: `[{ "space": "d1", "name": "npm",
"running": true }]`. `"connected"` (a number) sets how many computers the
camera sees.

## The pictures

Everything is drawn as text grids in Python: people in `tools/characters.py`
(layers for legs, torso and outfit, head with face and identity, and arms, so a
new animation is drawn once for everyone), furniture in
`tools/build-assets.py`, seasons and decorations in `tools/festive.py`. To
rebuild `assets/` and `assets.js` after changing them (Python 3 with Pillow,
WebP support included):

```sh
python3 office-rooms/tools/build-assets.py
```

Each picture is written at 4x and 6x, so it is drawn pixel for pixel at 2 or 3
px per art pixel on a 2x display.

Herdr stops animated pictures while its window isn't focused. Whatever moves
across the scene (people walking or running, the janitor, the dog, the cat,
birds, butterflies) and agents waving for you are strips of two or three frames
instead, flipped by native loops (`save_strip` in `build-assets.py`, `figure` in
`main.js`), so they go on while you work in another app. A loop swings back and
forth, so a strip can only play 0 1 or 0 1 2 1. The rest stands still then, on
purpose: a loop keeps the window drawing as long as it shows.

## Verify

Run `node --test` from this folder for the dates and decorations, and from the root
of the checkout:

```sh
herdr-app check office-rooms
```

Then watch the strip: a room appears for each space with agents; leave an agent
idle and it walks to the waiting room; give it work and it walks back. Set
`"sky": "night"` to see the lamps without waiting for the evening. Tested
on macOS only, with agents on one other machine for the annex. The mod uses
only Herdr's own API, its own files and Open-Meteo, with no paths or commands
of its own, so nothing should differ on Windows or Linux, but it wasn't tried
there.
