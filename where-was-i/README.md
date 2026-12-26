# Where was I?

The last agent of every project, in the sidebar under your spaces. It is there
while you work, and still there after you shut the computer down.

<img src="../docs/where-was-i.png" width="372" alt="Projects under Today and Yesterday, each with its git branch, last conversation, how it left off, and a note on one of them">

Projects are listed newest first, under **Today**, **Yesterday** and **Earlier**.
A space is one project, with all the folders open in it; a folder without a space
is one of its own. Each shows:

- its space's name and color, or its folder's name when no space is open there;
- its git branch, with **±3** for three uncommitted files, **↑1** for a commit to
  push and **↓2** for two to pull, as of the last fetch;
- how its agent is doing, or how it left off: **was working**, **needed you**
  or **finished** without you having looked;
- the conversation's title, and for Claude Code two lines of the last thing you
  asked; point at the project for more.

Click a project to go to its agent. If that is gone, a Claude Code or OpenCode
conversation continues in a new tab, in a new space if the project has none.
**2 earlier** opens the project's earlier conversations.

The buttons on each project:

- **Pencil:** a note for later. A project with a note stays listed however old
  it is. Empty the note to remove it.
- **Clock:** puts the project away until tomorrow (four in the morning).
- **Check:** done; puts it away.

A project you put away comes back early when something happens in it. The line at
the end of the list shows what is put away, to bring it back by hand.

Click the heading to fold the panel; drag its top edge to change its height.

## Where it comes from

Everything is read from this computer and stays on it. No AI model is used. The
[ujell core](../ujell-core/README.md) mod does the reading:

- **Claude Code:** the end of `.claude/history.jsonl` in the home folder, and of
  the newest conversations' transcripts for their titles.
- **OpenCode:** `opencode api session.list`, when Herdr starts, when an agent
  changes, and every five minutes while an OpenCode terminal is open.
- **Git:** `git status` in the first twelve projects.

The mod itself saves, in Herdr's `shared.json`, how each agent left off, your
notes, and what you put away. For agents it can't read the history of (below),
that includes their title and folder.

Limits:

- Of each program, the newest 40 conversations are listed, and beyond them each
  folder's last one, out of OpenCode's newest 200 and the last 1 MB of Claude
  Code's prompt history (6 MB when going back forever). At most 100 projects are
  shown.
- Other programs, and agents on other machines, are listed only if they ran while
  this mod did. Once ended they can't be continued; a click shows their space or
  opens their folder.
- Claude Code deletes old transcripts. Those conversations stay listed with what
  you asked, but can't be continued; a click shows their space or opens their
  folder. To keep transcripts longer, raise `cleanupPeriodDays` in Claude Code's
  `settings.json`.
- A `CLAUDE_CONFIG_DIR` other than `~/.claude` isn't read.
- A running Claude Code or OpenCode agent is recognized by its terminal's title,
  or by the conversation it was started with. Until it has a title, a new one may
  show as not running.

## Install

What is needed:

| For | You need |
|---|---|
| The panel | Herdr 0.1.21 or newer, and [a layout that shows it](#setup) |
| The list | **[ujell core](../ujell-core/README.md#install), installed and in the same layout.** Without it the panel only says that it needs it |
| Branches and uncommitted files | `git` on the PATH |

The first two rows are a must. From the root of the checkout, run the commands for
your OS. They stop if the mod is already installed.

**macOS / Linux**

```sh
mods="${HERDR_APP_HOME:-${XDG_CONFIG_HOME:-$HOME/.config}/herdr-app}/mods"
mkdir -p "$mods" &&
  mkdir "$mods/where-was-i" &&
  cp -R where-was-i/. "$mods/where-was-i/"
```

**Windows (PowerShell)**

```powershell
& {
    $app = if ($env:HERDR_APP_HOME) { $env:HERDR_APP_HOME }
           elseif ($env:XDG_CONFIG_HOME) { Join-Path $env:XDG_CONFIG_HOME "herdr-app" }
           else { Join-Path $HOME ".config\herdr-app" }
    $mods = Join-Path $app "mods"
    $target = Join-Path $mods "where-was-i"
    New-Item -ItemType Directory -Force -Path $mods -ErrorAction Stop | Out-Null
    New-Item -ItemType Directory -Path $target -ErrorAction Stop | Out-Null
    Copy-Item -Path ".\where-was-i\*" -Destination $target -Recurse -ErrorAction Stop
}
```

## Setup

Turn it on in [ujell's mod set](../mod-settings/README.md), or add a block to a
custom layout, after the Spaces block in its column:

```json
{
  "id": "where-was-i",
  "type": "block",
  "content": { "mod": "where-was-i", "props": { "days": 7 } },
  "size": { "px": 360 },
  "min": 31
}
```

`days` is how far back it goes, a number or `"forever"`; without it, 7.

## Verify

Run `node --test` from this folder, and `herdr-app check where-was-i` from the
root of the checkout. Then start an agent, give it a task, and close its tab: its
project stays in the list, and a click continues the conversation.
