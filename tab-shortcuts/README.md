# Tab shortcuts

Your next agent is one click away. This is Herdr's tab bar with shortcuts right after
the last tab: **+ Terminal**, and one for each installed agent, such as
**+ Claude Code** or **+ OpenCode**. A click opens it in a new tab of the current space.

![Two open tabs, followed by faded shortcuts for Terminal, Claude Code, Codex and OpenCode](../docs/tab-shortcuts.png)

- They are faded, with a dashed outline and a **+**, so they don't look like open
  tabs.
- Only agents installed on the space's machine are there. It is asked when you
  first show one of its spaces, then at most every five minutes while you're in
  one. Until it answers, only **+ Terminal** shows.
- The agents are in order of name, so a shortcut keeps its place.
- With many tabs the shortcuts scroll out of view along with them. The **+** at
  the right keeps its menu, with new spaces and worktrees.

It has no settings beyond being on or off. Everything else is Herdr's own `tabs`
mod, copied: later changes to that one don't reach this one by themselves.

## Install

Use Herdr 0.1.21 or newer. From the root of the checkout, run the commands for
your OS. They stop if the mod is already installed.

**macOS / Linux**

```sh
mods="${HERDR_APP_HOME:-${XDG_CONFIG_HOME:-$HOME/.config}/herdr-app}/mods"
mkdir -p "$mods" &&
  mkdir "$mods/tab-shortcuts" &&
  cp -R tab-shortcuts/. "$mods/tab-shortcuts/"
```

**Windows (PowerShell)**

```powershell
& {
    $app = if ($env:HERDR_APP_HOME) { $env:HERDR_APP_HOME }
           elseif ($env:XDG_CONFIG_HOME) { Join-Path $env:XDG_CONFIG_HOME "herdr-app" }
           else { Join-Path $HOME ".config\herdr-app" }
    $mods = Join-Path $app "mods"
    $target = Join-Path $mods "tab-shortcuts"
    New-Item -ItemType Directory -Force -Path $mods -ErrorAction Stop | Out-Null
    New-Item -ItemType Directory -Path $target -ErrorAction Stop | Out-Null
    Copy-Item -Path ".\tab-shortcuts\*" -Destination $target -Recurse -ErrorAction Stop
}
```

## Setup

Turn it on in [ujell's mod set](../mod-settings/README.md), or in a custom layout
put `tab-shortcuts` in place of `tabs`:

```json
{
  "id": "tabs",
  "type": "block",
  "content": { "mod": "tab-shortcuts" },
  "size": { "px": 42 },
  "window_drag": true
}
```

It takes the place of the `tabs` mod only. Herdr's default layout has another tab
bar, `sheet-tabs`, which this one doesn't replace.

## Verify

Run `node --test` from this folder, and `herdr-app check tab-shortcuts` from the
root of the checkout. Then click a shortcut: a tab with that program opens at the
end of the bar, before the shortcuts.
