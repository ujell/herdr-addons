# Quick answer

Answer agents that wait for you without leaving the space you're in.

![Two lines with waiting agents; one is open, with its terminal and a permission question beneath it](../docs/quick-answer.png)

While nobody needs you, there is nothing to see. When an agent asks for
something, a line appears under your terminals with its space, what it wants
(permission, an answer, a login) and how long it has waited. Agents from every
space and machine are listed, the longest waiting first; one you can already see
in the main area isn't.

Click a line and the agent's own terminal opens beneath it, over the full width,
with the keyboard in it. Answer as you always do. When the agent works again,
the terminal closes and the keyboard goes back to where it was.

- It never goes from one agent to the next by itself, so an answer can't reach a
  request you haven't seen. Click the next line, or use the key below.
- An agent that stops without working on, for example after a no, stays open so
  you can tell it what to do instead.
- **Go to** shows the agent in its own space. **Close**, or a second click on the
  line, closes the terminal; the agent keeps waiting.

An agent is listed when its program reports that it is blocked, as for **Needs
you** in the sidebar. A tab opened on an OpenCode subagent asks the same as its
main agent, so only the main agent gets a line. That needs
[ujell core](../ujell-core/README.md) in the layout; without it, both are listed,
and everything else works the same.

## Install

Use Herdr 0.1.21 or newer. From the root of the checkout, run the commands for
your OS. They stop if the mod is already installed.

**macOS / Linux**

```sh
mods="${HERDR_APP_HOME:-${XDG_CONFIG_HOME:-$HOME/.config}/herdr-app}/mods"
mkdir -p "$mods" &&
  mkdir "$mods/quick-answer" &&
  cp -R quick-answer/. "$mods/quick-answer/"
```

**Windows (PowerShell)**

```powershell
& {
    $app = if ($env:HERDR_APP_HOME) { $env:HERDR_APP_HOME }
           elseif ($env:XDG_CONFIG_HOME) { Join-Path $env:XDG_CONFIG_HOME "herdr-app" }
           else { Join-Path $HOME ".config\herdr-app" }
    $mods = Join-Path $app "mods"
    $target = Join-Path $mods "quick-answer"
    New-Item -ItemType Directory -Force -Path $mods -ErrorAction Stop | Out-Null
    New-Item -ItemType Directory -Path $target -ErrorAction Stop | Out-Null
    Copy-Item -Path ".\quick-answer\*" -Destination $target -Recurse -ErrorAction Stop
}
```

## Setup

Turn it on in [ujell's mod set](../mod-settings/README.md), or add a block to a
column of a custom layout, under the terminals. Keep the id `quick-answer`: the
mod finds its block by it, to make it as high as its lines. Don't set
`"hidden": true`: Herdr doesn't start a mod whose block is hidden.

```json
{
  "id": "quick-answer",
  "type": "block",
  "content": { "mod": "quick-answer", "props": { "height": 320 } },
  "size": { "px": 1 }
}
```

`height` is the height of the terminal in pixels, from 120 to 900; without it, 320.

For keys, add these to `global` in `keys.json`, or set them in the panel. On
Linux and Windows, choose keys with `ctrl` or `alt`.

```json
"cmd-j": "quick-answer.next",
"cmd-shift-j": "quick-answer.close"
```

`quick-answer.next` opens the agent waiting longest, then goes round the others.

While an agent is open, the layout file has an extra block,
`quick-answer-terminal`. The mod takes it out again, also after a restart.

## Verify

Run `node --test` from this folder, and `herdr-app check quick-answer` from the
root of the checkout. To see a line without an agent, open a tab in another space
on macOS or Linux, run this in it, and go back to your space:

```sh
printf '\033]7501;state=blocked:app=demo:kind=permission\033\\'; read answer; printf '\033]7501;state=working:app=demo\033\\'; sleep 5
```
