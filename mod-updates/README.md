# Mod updates

<img src="../docs/mod-updates.png" width="600" alt="2 mod updates, and its tooltip naming the mods and the commit to pull">

A short text in the window, such as **2 mod updates**, when the mods installed
in Herdr are older than the ones on the git server. It only tells you: you
update when you want to.

It looks when Herdr starts and then every hour. Hover the text to see which mods
are older and the commits to pull. Click it to check again, for example after
updating. There is nothing to see while all is up to date.

| Text | Meaning |
|---|---|
| **2 mod updates** | Two installed mods are older than the server's. It stays until the copies in Herdr's `mods` folder are replaced, even if you already pulled. |
| **3 new commits** | There are commits to pull, but no installed mod changes: documentation, tests, or a mod you don't have. |
| **Mod check failed** | The checkout can't be read; hover for the reason. |

Without a connection it says nothing new and tries again after five minutes.

## How it works

The mod runs `git fetch` in your checkout of this repository, then compares the
files in Herdr's `mods` folder with the branch your checkout follows (its
upstream, usually `origin/main`). The fetch updates the checkout's record of the
server's branches; your files, your branch and the installed mods are never
changed.

A file that differs counts as old only if the server's history once had it.
Otherwise it's your own change, and no update is announced for it. Differences
in `*.md`, `*.d.ts`, `jsconfig.json`, `test/` and `tools/` are ignored, and so
are Windows line endings.

## Install

Use Herdr 0.1.21 or newer, with `git` on the PATH and a checkout of this
repository that can fetch without asking for a password. From the root of the
checkout, run the commands for your OS. They stop if the mod is already
installed.

**macOS / Linux**

```sh
mods="${HERDR_APP_HOME:-${XDG_CONFIG_HOME:-$HOME/.config}/herdr-app}/mods"
mkdir -p "$mods" &&
  mkdir "$mods/mod-updates" &&
  cp -R mod-updates/. "$mods/mod-updates/"
```

**Windows (PowerShell)**

```powershell
& {
    $app = if ($env:HERDR_APP_HOME) { $env:HERDR_APP_HOME }
           elseif ($env:XDG_CONFIG_HOME) { Join-Path $env:XDG_CONFIG_HOME "herdr-app" }
           else { Join-Path $HOME ".config\herdr-app" }
    $mods = Join-Path $app "mods"
    $target = Join-Path $mods "mod-updates"
    New-Item -ItemType Directory -Force -Path $mods -ErrorAction Stop | Out-Null
    New-Item -ItemType Directory -Path $target -ErrorAction Stop | Out-Null
    Copy-Item -Path ".\mod-updates\*" -Destination $target -Recurse -ErrorAction Stop
}
```

## Setup

Add a block to a custom layout, for example in the row of the tab bar, after the
tabs. Keep the id `mod-updates`: the mod widens the block by it when there is
something to say, and shrinks it back to a pixel. Don't set `"hidden": true`:
Herdr doesn't start a mod whose block is hidden.

```json
{
  "id": "mod-updates",
  "type": "block",
  "content": { "mod": "mod-updates", "props": { "repo": "~/code/herdr-addons" } },
  "size": { "px": 1 }
}
```

`repo` is the folder of your checkout. `~` is your home folder, on Windows too.

## Verify

Run `node --test` from this folder (it needs `git`), and
`herdr-app check mod-updates` from the root of the checkout. To see the text, set
`repo` to a folder that isn't a checkout: it says **Mod check failed**.
