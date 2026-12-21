# Agents panel with OpenCode subagents

This is a workspace copy of the Herdr Agents mod, with running
OpenCode subagent jobs shown beneath their parent.
The existing panel's terminal subagents and controls remain unchanged.

While an OpenCode terminal is open and the Herdr window is in front, the mod
polls the local OpenCode V2 service every three seconds using
`opencode api`, and reads session IDs from `hc get` terminal records. A session
is fetched again only while it runs or once as it stops. It
associates jobs only when exactly one local terminal reports the root session
ID. Otherwise it deliberately hides those jobs rather than guessing. Finished or
stopped children stay under their parent while their viewer tab remains open.
OpenCode must be on the PATH available to Herdr or in `~/.opencode/bin/`.
On Windows the mod recognizes `opencode.exe` and the `opencode.cmd` npm shim.

Terminals on other Herdr machines (`hc machine ls`) work the same way: while a
machine runs an OpenCode terminal, the mod asks that machine's OpenCode through
herdr-core and matches its jobs only to that machine's terminals. There it looks
for `opencode`, `opencode.exe` or `opencode.cmd` on the PATH and in
`~/.opencode/bin/`. If a machine can't be reached, the panel header names it.
Standalone OpenCode servers are not supported.
Click a subagent to open its session in a new OpenCode tab; further clicks focus
an existing viewer when one can be identified. The new tab is interactive, so
avoid sending prompts or interrupting the subagent unless you intend to.
Compact badges show the model reported by each OpenCode session; hover for the
full provider and model ID. A badge is omitted when the model is unavailable.

The matched subagents are also shared with other mods under the
`opencode.subagents` key (parent terminal address → its subagents' id, title,
agent and status), written only when they change. The [Office](../office/README.md)
mod draws them as animals. [Spaces with their agents](../spaces-agents/README.md)
does the same matching and sharing itself, so it can replace this panel.

## Install

Use Herdr 0.1.21 or newer and OpenCode V2. From the root of the checkout, run
the commands for your OS. They stop if the mod is already installed.

**macOS / Linux**

```sh
mods="${HERDR_APP_HOME:-${XDG_CONFIG_HOME:-$HOME/.config}/herdr-app}/mods"
mkdir -p "$mods" &&
  mkdir "$mods/agents-opencode" &&
  cp -R agents-opencode/. "$mods/agents-opencode/"
```

**Windows (PowerShell)**

```powershell
& {
    $app = if ($env:HERDR_APP_HOME) { $env:HERDR_APP_HOME }
           elseif ($env:XDG_CONFIG_HOME) { Join-Path $env:XDG_CONFIG_HOME "herdr-app" }
           else { Join-Path $HOME ".config\herdr-app" }
    $mods = Join-Path $app "mods"
    $target = Join-Path $mods "agents-opencode"
    New-Item -ItemType Directory -Force -Path $mods -ErrorAction Stop | Out-Null
    New-Item -ItemType Directory -Path $target -ErrorAction Stop | Out-Null
    Copy-Item -Path ".\agents-opencode\*" -Destination $target -Recurse -ErrorAction Stop
}
```

Point the Agents block of a custom layout at this mod
(`"content": { "mod": "agents-opencode" }`). The shipped `agents` mod is restored
by Herdr on startup; use a custom layout to keep the change.

## Verify

Run `node --test` from this folder to test matching, and `herdr-app check .`
for initial rendering. A live Herdr/OpenCode session is needed to verify the
full integration.
