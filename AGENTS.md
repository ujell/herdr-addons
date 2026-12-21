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
