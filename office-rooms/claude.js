// What a Claude Code agent has running besides its own turn: subagents, background
// commands and the like. The hook of the spaces-agents mod (claude-hook.mjs) labels
// Claude's terminal with each; its panel reads the same labels.

const PREFIX = "claude.task.";
// Work that ends by itself, which its agent waits for. A background command may be
// a server left running for hours: shown, but its agent is free to go.
const WORK = new Set(["subagent", "workflow", "teammate", "cloud session"]);

// A terminal's labels -> [{ id, kind, title, work }], work first.
export function claudeTasks(labels) {
  const tasks = [];
  for (const [key, value] of Object.entries(labels ?? {})) {
    if (!key.startsWith(PREFIX)) continue;
    let task;
    try { task = JSON.parse(value); } catch { continue; }
    if (typeof task?.kind !== "string" || typeof task.title !== "string") continue;
    tasks.push({ id: key.slice(PREFIX.length), kind: task.kind, title: task.title, work: WORK.has(task.kind) });
  }
  return tasks.sort((a, b) => Number(b.work) - Number(a.work) || a.id.localeCompare(b.id));
}

// An agent with its tasks: "subagents" (a screen each on its desk) and "commands" (a
// server rack each in its room). One whose turn ended while work of its own goes on is
// still at its desk, waiting on it.
export function withTasks(a, labels) {
  if (a.app !== "claude-code" && a.program?.key !== "claude") return a;
  const tasks = claudeTasks(labels);
  if (!tasks.length) return a;
  const subagents = tasks.filter((t) => t.work), commands = tasks.filter((t) => !t.work);
  return subagents.length && (a.status === "done" || a.status === "idle")
    ? { ...a, subagents, commands, status: "working", waiting: true, task: subagents[0].title } : { ...a, subagents, commands };
}
