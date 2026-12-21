# Office: remote wall that shows active agents first

An override for an installed **office** mod (the pixel-art office strip). The
office mod itself is not in this repository; this folder holds a patch that
changes two of its files:

- `decor.js`: the remote video wall sorts agents on other machines by what
  needs you: blocked first, then done, working, and idle last. It draws only as
  many rows as fit the strip, and its header says how many it leaves out
  (`REMOTE · +4 more · host`).
- `main.js`: when the room is too narrow for every wall special, the leftover
  ones (often the remote wall) take a spot on the side wall, not disappear.

## Install

Needs `git` (used only to apply the patch; the office folder need not be a
repo). Run from the root of this checkout. `--check` first: if the patch does
not fit your copy of the office mod, nothing is changed.

**macOS / Linux**

```sh
office="${HERDR_APP_HOME:-${XDG_CONFIG_HOME:-$HOME/.config}/herdr-app}/mods/office"
patch="$PWD/office-remote-wall/office-remote-wall.patch"
git -C "$office" apply --check "$patch" &&
  git -C "$office" apply "$patch"
```

**Windows (PowerShell)**

```powershell
& {
    $app = if ($env:HERDR_APP_HOME) { $env:HERDR_APP_HOME }
           elseif ($env:XDG_CONFIG_HOME) { Join-Path $env:XDG_CONFIG_HOME "herdr-app" }
           else { Join-Path $HOME ".config\herdr-app" }
    $office = Join-Path $app "mods\office"
    $patch = Join-Path (Get-Location) "office-remote-wall\office-remote-wall.patch"
    git -C $office apply --check $patch
    if ($LASTEXITCODE -eq 0) { git -C $office apply $patch }
}
```

Herdr reloads the mod as soon as the files change.

To undo, run the same commands with `apply -R` in place of `apply`.

## Verify

```sh
herdr-app check "${HERDR_APP_HOME:-${XDG_CONFIG_HOME:-$HOME/.config}/herdr-app}/mods/office"
```

Then look at the office strip while agents on another machine are working: they
take the first tiles. Tested on macOS with one Linux remote machine.
