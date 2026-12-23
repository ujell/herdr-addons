# Files with git

See at a glance what your agents did to the folder, and read their Markdown as it is
meant to be read. This is Herdr's Files panel with git in it.

![Three views of the panel: a folder with two repositories and their changed files, a Markdown file shown formatted, and a file's changes with added and removed lines](../docs/files-git.png)

**In the tree**

- New files are green with an **A**, changed ones yellow with an **M**, deleted
  ones red with a **D**, and conflicts red with a **U**. Deleted files stay in the
  list until the deletion is committed.
- A folder has the number of changed files in it, so you can find them without
  opening everything.
- A repository has its branch, with **↑2** for two commits to push and **↓1** for one
  to pull, as of the last fetch.
- **Changed** at the top lists only the changed files, with their added and removed
  lines. Click one to see its changes.

**Several repositories in one folder** work too. Start an agent in the folder above
your projects, and each repository in it shows its own changes and branch.

**In a file**, switch between:

- **Formatted:** Markdown with headings, lists, tables and links. A link to a file in
  the folder opens it here, a web address opens in your browser.
- **Source:** the text, highlighted.
- **Changes:** what differs from the last commit.

An open file follows the disk: when an agent writes to it, you see the new text.

The panel only reads. To commit, use Herdr's Changes panel.

## Limits

- Repositories are looked for one and two folders down, and in every folder you
  open; at most 30. In your home folder, and above it, only in the folders you
  open. Repositories inside another one are found at any depth, unless they are
  ignored there.
- A folder lists 500 entries, all open ones together 5,000. A file can be 1 MB; its
  first 400,000 characters and the first 1,500 lines of its changes are shown.
- "Changed" means since the last commit; staged and unstaged aren't told apart. A
  renamed file is a deleted and a new one.
- For repositories on another machine, changes show up within about ten seconds;
  on this computer usually within one or two.

It started as a copy of Herdr's `files` mod: later changes to that one don't reach
this one by themselves. It uses that mod's icons.

## Install

Use Herdr 0.1.21 or newer, and git 2.11 or newer. From the root of the checkout, run
the commands for your OS. They stop if the mod is already installed.

**macOS / Linux**

```sh
mods="${HERDR_APP_HOME:-${XDG_CONFIG_HOME:-$HOME/.config}/herdr-app}/mods"
mkdir -p "$mods" &&
  mkdir "$mods/files-git" &&
  cp -R files-git/. "$mods/files-git/"
```

**Windows (PowerShell)**

```powershell
& {
    $app = if ($env:HERDR_APP_HOME) { $env:HERDR_APP_HOME }
           elseif ($env:XDG_CONFIG_HOME) { Join-Path $env:XDG_CONFIG_HOME "herdr-app" }
           else { Join-Path $HOME ".config\herdr-app" }
    $mods = Join-Path $app "mods"
    $target = Join-Path $mods "files-git"
    New-Item -ItemType Directory -Force -Path $mods -ErrorAction Stop | Out-Null
    New-Item -ItemType Directory -Path $target -ErrorAction Stop | Out-Null
    Copy-Item -Path ".\files-git\*" -Destination $target -Recurse -ErrorAction Stop
}
```

## Setup

Turn it on in [ujell's mod set](../mod-settings/README.md): it takes the place of the
Files panel and turns on the **Files** button in the tab bar.

By hand, in a custom layout: find the block with `"mod": "files"` and change it to
`"files-git"`. Keep the block's `id`, which the tab bar's button looks for.

```json
{
  "id": "files",
  "type": "block",
  "content": { "mod": "files-git", "props": { "markdown": "source" } }
}
```

`"markdown": "source"` opens Markdown files as source first; without it they open
formatted. If there is no **Files** button in the tab bar, turn Files on under
**Choose your panels** in Herdr's Welcome (from the command palette).

## Verify

Run `node --test` from this folder, and `herdr-app check files-git` from the root of
the checkout. Then open the panel in a repository and change a file: it turns yellow,
and **Changes** shows what you did.
