# Herdr mods

- Develop every new mod for **macOS, Windows, and Linux** from the start. Keep
  existing mods compatible with all three when making changes.
- Prefer cross-platform Herdr APIs. When a mod needs filesystem paths, shell
  commands, or external executables, account for each platform's path syntax,
  configuration locations, command availability, and quoting. A check on one
  OS does not verify the others: report which platforms were actually tested.
- Keep each mod in its own directory with a `README.md` covering installation,
  setup, and verification. Keep the root `README.md` to a short overview and
  links to the individual mods. Follow any `AGENTS.md` in the mod's directory.
- Run `herdr-app check` for each changed mod and run its tests if present.
  Do not overwrite an existing installation without checking with the user.
