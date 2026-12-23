# Spaces with their agents

Who is working, who is done, and who needs you: a copy of Herdr's Spaces panel that
lists each space's agents beneath it, so spaces and agents read as one list instead of
two panels.

<img src="../docs/spaces-agents.png" width="372" alt="Projects with their agents, sub-agents and state; two agents need you, and one space shows its past conversations">

Everything the Spaces panel does stays: colored avatars, worktrees under their
checkout, a header per machine, branch and ahead/behind, the right-click menu,
drag to reorder, and the narrow rail.

Under each space, the panel adds:

- **its agents**, with their program icon, the tab's name (or the agent's own
  title when the tab has no name), how long they've been in their state, and
  their status: a spinner while working, **Needs you** when blocked, a dot when
  done, a ring when idle. They're sorted by state: needs you, done, working,
  then idle at the bottom; agents in the same state keep their tab order. A
  working sub-agent or subagent counts its parent as working. Click one to
  focus it.
- **sub-agent terminals**, in a tree under the agent that started them. Click
  one to focus or peek at it.
- **OpenCode subagents**, under the OpenCode session that started them, with
  their model and status. Click one to open its session in a new OpenCode tab;
  further clicks focus that tab. The tab is interactive, so avoid sending
  prompts or interrupting the subagent unless you intend to. While it's open,
  the tab shows as the subagent, not as an agent of its own. OpenCode agents
  get a badge with their model too.
- **what Claude Code has running besides its own turn**, under its agent, once
  you [add the hook](#claude-codes-subagents): subagents and workflows with a
  spinner, which count their agent as working, and background commands with a
  small "shell" instead, as one may be a server left running. After five, the
  rest are a number. Click one to focus its agent; they run inside Claude, so
  they have no tab of their own.

## How it finds OpenCode's subagents

While an OpenCode terminal is open and the Herdr
window is in front, the mod asks the local OpenCode V2 service (`opencode api`)
every three seconds for running subagent jobs, and reads session IDs from
`hc get` terminal records. A session is fetched again only while it runs or
once as it stops; in the background the mod asks nothing and catches up within
three seconds of coming back. It matches a job only when exactly one terminal
holds its root session, and hides it otherwise rather than guess. OpenCode must
be on the PATH available to Herdr or in `~/.opencode/bin/`; on Windows the mod
recognizes `opencode.exe` and the `opencode.cmd` npm shim. Terminals on other
Herdr machines are asked through herdr-core while they're connected and run an
OpenCode terminal. If an OpenCode can't be reached while it runs terminals, the panel
header says so. The matched subagents are shared with other mods under the
`opencode.subagents` key (parent terminal address → its subagents' id, title,
agent, status and the terminal of a tab opened on it), written only when they change, so the
[Office rooms](../office-rooms/README.md) mod can put them on their agent's
desk. Each OpenCode terminal's model is shared the same way under
`opencode.models` (terminal address → `provider/model`), so the office can
dress its agent for the model, when its session started under `opencode.started`
(terminal address → milliseconds) and how many tokens it used under
`opencode.tokens` (rounded to thousands), so the office can clutter busy
sessions' desks. OpenCode terminals running a shell command right now are
shared under `opencode.shells` (terminal address → `true`), so the office can
show them waiting on it rather than thinking. That asks OpenCode for a running
session's three newest messages on each look.

How each OpenCode terminal's last turn ended is shared under `opencode.errors`
(terminal address → `{ since, error }`; `error` is null, or its kind, `limit` for
a used-up quota and `error` for the rest, one line of what the provider says, and
when), so the office can show that the model didn't answer. OpenCode is asked once
after each turn, on this machine and on others. A turn you stopped isn't an error.

## Past conversations

After a restart of the computer, Herdr brings its tabs back as plain shells. The
clock on a space's row lists the Claude Code and OpenCode conversations held in
that space's folders, newest first; click one to continue it in a new tab. One
that's already open says so, and a click shows its tab. The clock is on the
shown space and on spaces without agents.

The list is read from the programs themselves each time it's opened, on the
space's own machine, and the mod stores none of it: OpenCode is asked
(`opencode api session.list`), and for Claude Code the mod reads the end of
`.claude/history.jsonl` in the home folder and of the listed conversations'
transcripts, for their titles. It shows up to 30 from Claude Code, and up to 30
per folder from OpenCode. Limits:

- Only conversations started in exactly one of the space's folders are listed (the
  space's own, and where its terminals are now), not those from folders inside them.
- Claude Code deletes old transcripts; those conversations can't be continued and
  aren't listed. A `CLAUDE_CONFIG_DIR` other than `~/.claude` isn't read.
- An open Claude Code conversation is recognized by its terminal's title, so one
  whose title differs may be offered again.

## Folding

A chevron after a space's name folds its agents away. Folded, it shows how many
there are, in the color of the most urgent one. Folds are remembered. In the
narrow rail, spaces show only their overall status, as before.

## Install

What is needed:

| For | You need |
|---|---|
| The panel | Herdr 0.1.21 or newer, and [a layout that shows it](#setup) |
| OpenCode's subagents | OpenCode V2; nothing to set up |
| Claude Code's subagents and background commands | **[Five hooks in Claude's settings](#claude-codes-subagents)**, on each machine Claude runs on, with `node` and `hc` on its PATH. Copying the mod isn't enough: without the hooks these rows never appear, and nothing says so. |

Only the first row is a must. Without OpenCode, Claude Code or the hooks, the
panel works as usual and leaves out the rows it has nothing for.

From the root of the checkout, run the commands for your OS. They stop if the mod is already installed.

**macOS / Linux**

```sh
mods="${HERDR_APP_HOME:-${XDG_CONFIG_HOME:-$HOME/.config}/herdr-app}/mods"
mkdir -p "$mods" &&
  mkdir "$mods/spaces-agents" &&
  cp -R spaces-agents/. "$mods/spaces-agents/"
```

**Windows (PowerShell)**

```powershell
& {
    $app = if ($env:HERDR_APP_HOME) { $env:HERDR_APP_HOME }
           elseif ($env:XDG_CONFIG_HOME) { Join-Path $env:XDG_CONFIG_HOME "herdr-app" }
           else { Join-Path $HOME ".config\herdr-app" }
    $mods = Join-Path $app "mods"
    $target = Join-Path $mods "spaces-agents"
    New-Item -ItemType Directory -Force -Path $mods -ErrorAction Stop | Out-Null
    New-Item -ItemType Directory -Path $target -ErrorAction Stop | Out-Null
    Copy-Item -Path ".\spaces-agents\*" -Destination $target -Recurse -ErrorAction Stop
}
```

## Setup

Point the Spaces block of a custom layout at this mod
(`"content": { "mod": "spaces-agents" }`) and remove the Agents block: this
panel shows what it showed, OpenCode subagents included. The shipped `spaces` mod is restored by Herdr on startup;
use a custom layout to keep the change.

### Claude Code's subagents

Claude Code can't be asked what it has running, but it can tell. For that, add
these hooks to `.claude/settings.json` in your home folder, next to any hooks
already there, with the full path of the installed mod in place of
`/home/user/.config/herdr-app/mods/spaces-agents` (on Windows, write it with
forward slashes). They need `node` and Herdr's `hc` on the PATH Claude runs with.
Restart Claude sessions that were already open. All five are needed: the first
and last clear leftovers, the others list and remove the tasks.

```json
{
  "hooks": {
    "SessionStart": [{ "hooks": [{ "type": "command", "command": "node", "args": ["/home/user/.config/herdr-app/mods/spaces-agents/claude-hook.mjs"], "timeout": 10 }] }],
    "SubagentStart": [{ "hooks": [{ "type": "command", "command": "node", "args": ["/home/user/.config/herdr-app/mods/spaces-agents/claude-hook.mjs"], "timeout": 10 }] }],
    "SubagentStop": [{ "hooks": [{ "type": "command", "command": "node", "args": ["/home/user/.config/herdr-app/mods/spaces-agents/claude-hook.mjs"], "timeout": 10 }] }],
    "Stop": [{ "hooks": [{ "type": "command", "command": "node", "args": ["/home/user/.config/herdr-app/mods/spaces-agents/claude-hook.mjs"], "timeout": 10 }] }],
    "SessionEnd": [{ "hooks": [{ "type": "command", "command": "node", "args": ["/home/user/.config/herdr-app/mods/spaces-agents/claude-hook.mjs"], "timeout": 10 }] }]
  }
}
```

The hook labels Claude's own terminal with each task's kind and short
description (`claude.task.…`, visible in `hc get`), never a command or a prompt,
and removes the label when the task is over. Outside Herdr, or when it can't
reach `hc`, it does nothing and Claude carries on. For an agent on another
machine, put the mod's `claude-hook.mjs` and the hooks there. If you remove the
mod, remove the hooks too: Claude would report a hook error each time it can't
find the file (or `node`), though it keeps working. Limits:

- While Claude is in its turn, a new subagent shows its type ("Explore"); its
  description and any background commands follow when the turn ends.
- A task that ends without Claude saying so stays listed until one of its
  subagents stops or Claude's next turn ends. A row that got lost comes back then
  too.

The settings panel doesn't set this up: it would have to edit Claude's settings.

## Verify

For Claude's subagents, ask Claude in a space to "start a subagent in the
background that sleeps for 30 seconds": it appears under the agent, and goes
when it's done.

Run `node --test` from this folder, and `herdr-app check spaces-agents` from the
root of the checkout for initial rendering. To see the agents, open the layout with an agent running in a space:
it appears under that space, and its status changes as it works. For past
conversations, end that agent, click the clock on the space's row, and click the
conversation: it continues in a new tab.
