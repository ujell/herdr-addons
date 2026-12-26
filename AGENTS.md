# Herdr mods

- Develop every new mod for **macOS, Windows, and Linux** from the start. Keep
  existing mods compatible with all three when making changes.
- Prefer cross-platform Herdr APIs. When a mod needs filesystem paths, shell
  commands, or external executables, account for each platform's path syntax,
  configuration locations, command availability, and quoting. A check on one
  OS does not verify the others: report which platforms were actually tested.
- Keep each mod in its own directory with a `README.md` covering installation,
  setup, and verification. Follow any `AGENTS.md` in the mod's directory.
- Herdr lets no mod import another mod's files. What several mods need goes into
  [`ujell-core`](ujell-core/README.md), which offers it as `globalThis.ujellCore`.
  A mod that is nothing without the core says so in its panel and README, and is in
  `NEEDS_CORE` in `mod-settings/model.js`; any other keeps working without it, and is
  in `USES_CORE`. Test both ways: `herdr-app check` runs a mod without the core.
- When a feature needs something beyond copying the mod (a hook or setting in
  another program, a command on the PATH, a minimum version), say so in a "What
  is needed" table at the top of the README's Install section: what for, what to
  do, on which machines, and what is missing without it. When installing a mod
  for a user, go through that table and tell them what is still to do. Example:
  `spaces-agents` shows Claude Code's subagents only with its five hooks in
  `~/.claude/settings.json` (see its README). Change another program's settings
  only with the user's agreement, and keep what is already there.
- Keep the READMEs current with every change a user can see:
  - The root `README.md` has a table row for every mod, then a feature section:
    a headline that says what you get out of it, a picture, two or three plain
    sentences, and a link. Details belong in the mod's own README.
  - A mod's README opens with one catchy sentence and a picture, then what it
    does. Claim only what the mod does.
  - The pictures in `docs/` are drawn by `node docs/tools/pictures.mjs [scene…]`,
    which runs the mods' own code with made-up projects. Redraw a mod's pictures
    when its looks change, add a scene for a new mod, and look at the result.
    Never use a capture of a real window: it shows private projects and hosts.
    Give each picture a text description.
- Include every new mod in the settings panel, [`mod-settings`](mod-settings/README.md):
  its entry on the welcome page (`MODS`), where its block goes in a layout
  (`BLOCKS` and `addMod`), what it still needs from the user (`statusOf`), a tab
  for its settings, and its shortcuts. Do the same when an existing mod gains,
  renames, or loses a setting. Update the panel's tests and README with it. If a
  setting doesn't belong in the panel, say so in the mod's README.
- This repository is public. Keep anything private out of code, comments,
  docs, tests, and commit messages: hostnames, IP addresses, organization,
  team, or repo names from the maintainer's work, usernames, personal paths,
  and tokens. Use placeholders such as `gitea.example.com`, `team/project`,
  `alice`, and `/home/user`. Before committing, search the changed files for
  such details.
- Make site-specific values (hosts, servers, paths) settings the user provides,
  not defaults in the code. Send a credential only to hosts the user named,
  never to one taken from repo contents such as a git remote. Read only the
  files a mod needs, and don't log or store secrets or private content.
- Run `herdr-app check` for each changed mod and run its tests if present.
  Do not overwrite an existing installation without checking with the user.
