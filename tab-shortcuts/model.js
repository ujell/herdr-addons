// Which shortcuts the bar shows. No imports from "herdr" here: test/ runs this file with node.

export const ASK_EVERY = 5 * 60 * 1000;

// What knownAgents() says, down to the installed ones. By name, not by use as Herdr lists them,
// so a shortcut stays where it is.
export const installedAgents = (known) =>
  (known ?? []).filter((a) => a.installed && a.run?.length).sort((a, b) => a.name.localeCompare(b.name));

// The shortcuts for a space: a terminal, then its machine's agents. None without a space.
export function shortcutsFor(space, agents) {
  if (!space) return [];
  const open = (argv) => ({ space: space.id, ...(argv ? { argv } : {}) });
  return [
    { id: "terminal", name: "Terminal", icon: "icons/shell.svg", tint: true, open: open() },
    ...(agents ?? []).map((a) => ({ id: `agent-${a.key}`, name: a.name, icon: a.icon, tint: Boolean(a.tint), open: open(a.run) })),
  ];
}

// Whether to ask a machine again, given when it was last asked.
export const due = (asked, now) => asked === undefined || now - asked >= ASK_EVERY;
