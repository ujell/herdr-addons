// What a Claude Code agent has running besides its own turn: subagents, background commands and the
// like. The hook of the spaces-agents mod (claude-hook.mjs) puts them on its terminal as labels.
// No imports from "herdr" here: test/ runs this file with node.

const PREFIX = "claude.task.";
// Work that ends by itself, which its agent waits for. A background command may be a server left
// running for hours, so it's listed without keeping its agent busy.
const WORK = new Set(["subagent", "workflow", "teammate", "cloud session"]);

const isClaude = (a) => a.app === "claude-code" || a.program?.key === "claude";

// A terminal's labels -> [{ id, kind, title, work, status }], work first.
export function claudeTasks(labels) {
  const tasks = [];
  for (const [key, value] of Object.entries(labels ?? {})) {
    if (!key.startsWith(PREFIX)) continue;
    let task;
    try { task = JSON.parse(value); } catch { continue; }
    if (typeof task?.kind !== "string" || typeof task.title !== "string") continue;
    const work = WORK.has(task.kind);
    tasks.push({ id: key.slice(PREFIX.length), kind: task.kind, title: task.title, work, status: work ? "working" : "idle" });
  }
  return tasks.sort((a, b) => Number(b.work) - Number(a.work) || a.id.localeCompare(b.id));
}

// terminals() -> terminal address -> its tasks, where it has some. Labels on a terminal where
// Claude no longer runs are left over, and not counted.
export function tasksByTerminal(terminals, agents) {
  const claude = new Set(agents.filter(isClaude).map((a) => a.address));
  return new Map(terminals.filter((t) => claude.has(t.address)).map((t) => [t.address, claudeTasks(t.labels)])
    .filter(([, tasks]) => tasks.length));
}
