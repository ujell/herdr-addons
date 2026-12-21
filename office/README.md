# Office

A pixel-art office strip for a Herdr layout. Every agent is a coworker with a
desk: working agents type, idle ones chat at the water cooler and later nap on
the couch, blocked ones raise a hand (five minutes and the fire alarm goes),
and done ones cheer until you look. Sub-agents sit by their parent as interns.
New agents come in the door; closed ones leave with a box. A cat lives here.
Hover anyone to see what they're working on; click them to go to their
terminal.

Agents on other Herdr machines join on a video wall. It shows the ones that need
you first, then done, working, and idle ones last, and says how many more there
are than fit (`REMOTE · +4 more · host`).

Optionally the windows show the real weather and the office day follows the
sun at a place you choose (see Setup).

## Origin and license

This is a modified copy of the office mod from
[DustyPolk/herdr-office](https://github.com/DustyPolk/herdr-office) (MIT, see
[LICENSE](LICENSE)). The sprites in `assets/` and `sprites.js` are the
original's, made with [PixelLab](https://pixellab.ai); their sources and the
build script stay in that repository. Changes here:

- The sky and the lights follow the real sunrise and sunset, not fixed hours.
- Weather uses a place from the layout props instead of looking up your
  location from your IP address.
- The remote video wall shows agents that need you first, fits its tiles to the
  strip, counts the ones it leaves out, and moves to a side wall when the room
  is too narrow.

## Install

Use Herdr 0.1.21 or newer. From the root of the checkout, run the commands for
your OS. They stop if a mod named `office` is already installed.

**macOS / Linux**

```sh
mods="${HERDR_APP_HOME:-${XDG_CONFIG_HOME:-$HOME/.config}/herdr-app}/mods"
mkdir -p "$mods" &&
  mkdir "$mods/office" &&
  cp -R office/. "$mods/office/"
```

**Windows (PowerShell)**

```powershell
& {
    $app = if ($env:HERDR_APP_HOME) { $env:HERDR_APP_HOME }
           elseif ($env:XDG_CONFIG_HOME) { Join-Path $env:XDG_CONFIG_HOME "herdr-app" }
           else { Join-Path $HOME ".config\herdr-app" }
    $mods = Join-Path $app "mods"
    $target = Join-Path $mods "office"
    New-Item -ItemType Directory -Force -Path $mods -ErrorAction Stop | Out-Null
    New-Item -ItemType Directory -Path $target -ErrorAction Stop | Out-Null
    Copy-Item -Path ".\office\*" -Destination $target -Recurse -ErrorAction Stop
}
```

Add a block to a **custom** layout (the shipped layouts are restored on
startup, so edit a copy), for example above the terminals:

```json
{
  "content": { "mod": "office" },
  "id": "office",
  "min": 170,
  "max": 520,
  "size": { "px": 250 },
  "type": "block"
}
```

## Setup

Weather is off unless you give a place. Add its latitude and longitude to the
block's props:

```json
"content": { "mod": "office", "props": { "weather": { "lat": 52.5, "lon": 13.4 } } }
```

The mod then asks [Open-Meteo](https://open-meteo.com) for that place's
current weather, sunrise, and sunset every 30 minutes. Those coordinates are
sent to Open-Meteo, so use a rounded position. Without a place the office uses
fixed hours (day from 7 to 17) and makes no network requests.

Space colors and icons come from the shared `space.colors` and `space.icons`
keys that a spaces sidebar mod may set; without them the defaults are used.

## Verify

```sh
herdr-app check office
```

`herdr-app check` covers the initial rendering. Then watch the strip in the
app: start an agent and it walks in; leave one idle and it heads for the water
cooler. Tested on macOS, with agents on one Linux machine for the video wall.
