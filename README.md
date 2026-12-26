# Herdr mods for working with coding agents

Mods for running Claude Code, OpenCode and other agents in Herdr: see who is doing what,
answer whoever needs you, and look at what they changed. And they get a pixel-art office.

| Mod | What it does |
|---|---|
| [ujell's mod set](mod-settings/README.md) | A welcome page and one settings panel for all the mods below. |
| [Spaces with their agents](spaces-agents/README.md) | The Spaces panel with each space’s agents, sub-agents and OpenCode and Claude Code subagents listed beneath it. |
| [Where was I?](where-was-i/README.md) | Under the spaces, the last agent of every project, also after a restart: continue it, leave a note, or put it away. |
| [Quick answer](quick-answer/README.md) | A line at the bottom for each agent that needs you, from every space; click it to answer in its terminal without leaving yours. |
| [Tab shortcuts](tab-shortcuts/README.md) | The tab bar with shortcuts after the last tab, for a terminal and each installed agent. |
| [Files with git](files-git/README.md) | The Files panel with what is new, changed or deleted in every repository of the folder, each file’s changes, and formatted Markdown. |
| [Gitea issues](gitea/README.md) | Tab-bar button and read-only dialog for the open issues of the current space’s Gitea repository. |
| [Office rooms](office-rooms/README.md) | Pixel-art strip with a room per space and a desk per agent; idle agents walk to a waiting room, and clothes show the model. |
| [Remote clients](remote-clients/README.md) | Shows on a computer when Herdr on another one is connected to it over SSH, and from where. |
| [Mod updates](mod-updates/README.md) | Says when the installed mods are older than the ones on the git server; checks on start and hourly. |
| [OpenCode Config](opencode-config/README.md) | For OpenCode users: a dialog for editing its providers, models, permissions, and agents in JSON or JSONC. |
| [ujell core](ujell-core/README.md) | What several of these mods share. **Where was I?** needs it; Spaces with their agents, Office rooms and Quick answer do more with it. |

Each mod’s README covers installation, setup, and verification. To get them all, see
[Install everything](#install-everything).

## Your agents have an office

![A pixel-art office: two rooms with agents at their desks, two more chatting on a sofa, and a garden with blossoming trees](docs/office-rooms.png)

Every space is a room, every agent has a desk. Whoever needs you waves, whoever is
done cheers, and whoever has nothing to do walks over to the sofa. Out of quota, an
OpenCode agent's head goes down on the desk. Clothes show the
model, desks get messier as a session goes on, and the lamp beside each desk shows
the state of its git repository.

It gets dark when it gets dark where you are, rains when it rains, and dresses up for
28 festive days.

![The same office on a dark Halloween night, with pumpkins, bats and cobwebs](docs/office-halloween.png)
![The same office at Christmas, with a tree, string lights and a snowman in the snow](docs/office-christmas.png)

[More about Office rooms](office-rooms/README.md)

## See who is doing what

<img src="docs/spaces-agents.png" width="372" alt="A sidebar with projects and, under each, its agents with their state; two of them say Needs you">

Spaces and agents in one list. Each agent shows how long it has been at it and whether
it **needs you**, with its helpers beneath it. The clock on a space brings back its past
conversations: click one to go on where it stopped.

[More about Spaces with their agents](spaces-agents/README.md)

## Pick up where you left off

<img src="docs/where-was-i.png" width="372" alt="A list of projects by day, each with its git branch, its last conversation and how it left off">

Shut the computer down, come back tomorrow, and still know what was going on: the last
agent of every project, what you asked it, and what isn't committed yet. Leave yourself
a note, put a project away until tomorrow, or click it to continue.

[More about Where was I?](where-was-i/README.md)

## Answer without losing your place

![Two lines with waiting agents; one is open, with its terminal and a permission question beneath it](docs/quick-answer.png)

An agent in another project has a question? It shows up as one line at the bottom.
Click it, answer in its own terminal, and you're back where you were. While nobody
needs you, there is nothing to see.

[More about Quick answer](quick-answer/README.md)

## Start an agent with one click

![A tab bar with two open tabs, followed by faded shortcuts for Terminal, Claude Code, Codex and OpenCode](docs/tab-shortcuts.png)

A terminal and every agent you have installed, right after your last tab.

[More about Tab shortcuts](tab-shortcuts/README.md)

## See what changed, right in your files

![A file tree with two repositories and their changed files, a Markdown file shown formatted, and a file with its added and removed lines](docs/files-git.png)

New files are green, changed ones yellow, deleted ones red, also when the folder holds
several repositories. Click a file to see what changed in it, or to read its Markdown
nicely formatted.

[More about Files with git](files-git/README.md)

## Set it all up in one place

![The welcome page of the settings panel: cheering characters above a card for each mod with its state](docs/mod-settings.png)

One panel turns the mods on and off, holds their settings and shortcuts, and says what
is still missing.

[More about ujell's mod set](mod-settings/README.md)

## Read the issues next to the code

![A list of open Gitea issues with labels, and one issue opened with its comments](docs/gitea.png)

The open issues of the repository you're in, one click from the tab bar. **Copy to chat**
hands one to your agent.

[More about Gitea issues](gitea/README.md)

## Edit OpenCode's settings in a dialog

![A dialog with OpenCode's providers on the left and one provider's settings and models on the right](docs/opencode-config.png)

Providers, models, permissions and agents, without hunting for the right file or key.

[More about OpenCode Config](opencode-config/README.md)

## Know what changed, and who is there

<img src="docs/mod-updates.png" width="600" alt="A small text saying 2 mod updates, and its tooltip naming them">
<br>
<img src="docs/remote-clients.png" width="480" alt="A small text saying 1 connected, and its tooltip naming the computer">

Two small texts that show up only when there is something to say: your mods are older
than the server's, or another computer's Herdr is connected to this one.

More about [Mod updates](mod-updates/README.md) and [Remote clients](remote-clients/README.md)

## Let one mod do the looking

![The same sidebar without and with ujell core; with it, an OpenCode subagent, model names and past conversations are listed too](docs/ujell-core.png)

Several of these mods want to know the same things: what OpenCode is doing, what you
talked about, what git says. ujell core finds out once, for all of them. **Where was I?**
can't do without it; the others work without it and show more with it.

[More about ujell core](ujell-core/README.md)

## Install everything

You need Herdr 0.1.21 or newer. A coding agent can do this for you: point it at this section.

**1. Copy the mods.** Run this from the root of the checkout. It installs every mod that
isn't there yet and leaves the others alone.

macOS / Linux:

```sh
mods="${HERDR_APP_HOME:-${XDG_CONFIG_HOME:-$HOME/.config}/herdr-app}/mods"
mkdir -p "$mods"
for file in */mod.json; do
  mod=$(dirname "$file")
  if [ -e "$mods/$mod" ]; then echo "already installed: $mod"
  else cp -R "$mod" "$mods/$mod" && echo "installed: $mod"; fi
done
```

Windows (PowerShell):

```powershell
$app = if ($env:HERDR_APP_HOME) { $env:HERDR_APP_HOME }
       elseif ($env:XDG_CONFIG_HOME) { Join-Path $env:XDG_CONFIG_HOME "herdr-app" }
       else { Join-Path $HOME ".config\herdr-app" }
$mods = Join-Path $app "mods"
New-Item -ItemType Directory -Force -Path $mods | Out-Null
Get-ChildItem -Directory | Where-Object { Test-Path (Join-Path $_.FullName "mod.json") } | ForEach-Object {
    $target = Join-Path $mods $_.Name
    if (Test-Path $target) { "already installed: $($_.Name)" }
    else { Copy-Item $_.FullName $target -Recurse; "installed: $($_.Name)" }
}
```

**2. Turn them on.** Open **ujell's mod set** from Herdr's command palette, or with
`herdr-app do mod.open --name mod-settings`. Pick a mod and switch it on; the panel finds
its place in the layout, and turns on ujell core with the mods that use it. To edit the
layout file by hand instead, each mod's README has its block under Setup.

**3. See what is left.** These need something from you:

| For | You need |
|---|---|
| Claude Code's subagents and background commands | [Five hooks in Claude's settings](spaces-agents/README.md#claude-codes-subagents) |
| Gitea issues | [Your Gitea host and a token](gitea/README.md) |
| Mod updates | [The folder of your checkout](mod-updates/README.md) |

**To update,** pull the repository and copy the folders over the installed ones, all of
them together: mods and ujell core are made to fit each other. Your settings are in the
layout, not in these folders; changes you made to a mod's code would be lost.

macOS / Linux, with `mods` as above:

```sh
for file in */mod.json; do
  mod=$(dirname "$file")
  if [ -d "$mods/$mod" ]; then cp -R "$mod/." "$mods/$mod/" && echo "updated: $mod"; fi
done
```

Windows (PowerShell), with `$mods` as above:

```powershell
Get-ChildItem -Directory | Where-Object { Test-Path (Join-Path $_.FullName "mod.json") } | ForEach-Object {
    $target = Join-Path $mods $_.Name
    if (Test-Path $target) { Copy-Item (Join-Path $_.FullName "*") $target -Recurse -Force; "updated: $($_.Name)" }
}
```

If you update from a version without ujell core, do step 1 as well, and turn the core on
in the panel: **Where was I?** stays empty without it.

---

The pictures are drawn by the mods' own code with made-up projects and people.
