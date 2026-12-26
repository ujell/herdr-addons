# ujell core

One look at your agents instead of one per mod: what several mods of this
repository share.

<img src="../docs/ujell-core.png" width="764" alt="The same sidebar twice: without ujell core it lists spaces and agents; with it also an OpenCode subagent, model names and past conversations">

It shows nothing itself. While it runs, it

- asks OpenCode what its agents do: their subagents, model, tokens, shell
  commands, and how their last turn ended;
- reads what Claude Code has running from the labels its
  [hook](../spaces-agents/README.md#claude-codes-subagents) puts on Claude's terminal;
- finds past Claude Code and OpenCode conversations;
- reads the git state of a folder.

| Mod | Without the core |
|---|---|
| [Where was I?](../where-was-i/README.md) | **Doesn't work:** it only says that it needs the core. |
| [Spaces with their agents](../spaces-agents/README.md) | Spaces, agents and sub-agent terminals. No OpenCode subagents or models, nothing of what Claude Code has running, no past conversations. |
| [Office rooms](../office-rooms/README.md) | Rooms, desks and everyone in them. No git lamps, no screens for subagents, no racks for Claude Code's commands, no OpenCode models or errors; desks get messy by time only. |
| [Quick answer](../quick-answer/README.md) | A tab opened on an OpenCode subagent gets a line of its own beside its main agent's. |

The other mods don't use it.

## How it finds OpenCode's subagents

While an OpenCode terminal is open and the Herdr window is in front, the core asks
the local OpenCode V2 service (`opencode api`) every three seconds for running
subagent jobs, and at once when an OpenCode agent changes its state. It reads
session IDs from `hc get` terminal records. A session is fetched again only while
it runs or once as it stops; in the background the core asks nothing and catches
up within three seconds of coming back. It matches a job only when exactly one
terminal holds its root session, and hides it otherwise rather than guess.

OpenCode must be on the PATH available to Herdr or in `~/.opencode/bin/`; on
Windows the core recognizes `opencode.exe` and the `opencode.cmd` npm shim.
Terminals on other Herdr machines are asked through herdr-core while they're
connected and run an OpenCode terminal. A turn that ended is asked about once; one
you stopped isn't an error.

## For mods

Herdr lets no mod import another's files, but all mods of a window run in one
JavaScript world. The core puts an object there, `globalThis.ujellCore`, described
in [`core.js`](core.js). Look it up each time, as it may start after your mod or be
turned off:

```js
const core = () => { const c = globalThis.ujellCore; return c?.api === 1 && Date.now() - c.beat < 60000 ? c : null; };
```

It offers `opencode`, `claude`, `history` and `git`. Its readers take your mod's own
`exec`. When `opencode.at` changes there may be news: redraw then.

For mods that need less, it writes these of Herdr's shared values, each by terminal
address and only when it changes. They stay when the core is turned off, so check
that it runs before trusting one:

| Key | Value |
|---|---|
| `opencode.subagents` | `[{ id, title, agent, status, viewer }]`; `viewer` is the terminal of a tab opened on it, or null |
| `opencode.models` | `provider/model` |
| `opencode.started` | when its session started, in milliseconds |
| `opencode.tokens` | tokens its session used, rounded to thousands |
| `opencode.shells` | `true` while it runs a shell command |
| `opencode.errors` | `{ since, error }`: how its last turn ended; `error` is null or `{ kind, message, at }`, `kind` being `limit` for a used-up quota and `error` for the rest |

Conversations and prompts are never written there: they stay in memory.

## Install

What is needed:

| For | You need |
|---|---|
| The core | Herdr 0.1.21 or newer, and [a layout it is in](#setup): Herdr runs a mod only then |
| OpenCode's agents | OpenCode V2; nothing to set up |
| What Claude Code has running | [Five hooks in Claude's settings](../spaces-agents/README.md#claude-codes-subagents), on each machine Claude runs on |
| Git | `git` on the PATH of the machine the folder is on |

Only the first row is a must. From the root of the checkout, run the commands for
your OS. They stop if the mod is already installed.

**macOS / Linux**

```sh
mods="${HERDR_APP_HOME:-${XDG_CONFIG_HOME:-$HOME/.config}/herdr-app}/mods"
mkdir -p "$mods" &&
  mkdir "$mods/ujell-core" &&
  cp -R ujell-core/. "$mods/ujell-core/"
```

**Windows (PowerShell)**

```powershell
& {
    $app = if ($env:HERDR_APP_HOME) { $env:HERDR_APP_HOME }
           elseif ($env:XDG_CONFIG_HOME) { Join-Path $env:XDG_CONFIG_HOME "herdr-app" }
           else { Join-Path $HOME ".config\herdr-app" }
    $mods = Join-Path $app "mods"
    $target = Join-Path $mods "ujell-core"
    New-Item -ItemType Directory -Force -Path $mods -ErrorAction Stop | Out-Null
    New-Item -ItemType Directory -Path $target -ErrorAction Stop | Out-Null
    Copy-Item -Path ".\ujell-core\*" -Destination $target -Recurse -ErrorAction Stop
}
```

**Updating from before the core:** install it together with the new versions of the
mods above, and turn it on. The old `spaces-agents` did its work.

## Setup

[ujell's mod set](../mod-settings/README.md) puts it into the layout when you turn
on a mod that uses it, or on its own tab. By hand, add a block where it is always
shown, for example at the end of the tab bar's row. It is one pixel wide; don't hide it.

```json
{
  "id": "ujell-core",
  "type": "block",
  "content": { "mod": "ujell-core" },
  "size": { "px": 1 }
}
```

## Verify

Run `node --test` from this folder, and `herdr-app check ujell-core` from the root
of the checkout. Then look at the Spaces panel: with the core on, the shown space
has a clock for its past conversations, and OpenCode agents show their model.
