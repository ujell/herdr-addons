// How a Claude Code agent shows what it has running besides its own turn. `tasks` come from the
// ujell-core mod (its claude.js), which reads them from the labels on Claude's terminal.

// An agent with its tasks: "subagents" (a screen each on its desk) and "commands" (a
// server rack each in its room). One whose turn ended while work of its own goes on is
// still at its desk, waiting on it.
export function withTasks(a, tasks) {
  if (!tasks?.length || (a.app !== "claude-code" && a.program?.key !== "claude")) return a;
  const subagents = tasks.filter((t) => t.work), commands = tasks.filter((t) => !t.work);
  return subagents.length && (a.status === "done" || a.status === "idle")
    ? { ...a, subagents, commands, status: "working", waiting: true, task: subagents[0].title } : { ...a, subagents, commands };
}
