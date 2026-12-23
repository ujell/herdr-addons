// What a Claude Code agent has running besides its own turn: subagents, background
// commands and the like. claude-hook.mjs puts them on its terminal as labels.

const PREFIX = "claude.task.";
// Work that ends by itself counts as working. A background command may be a server
// left running for hours, so it's listed without keeping its agent busy.
const WORK = new Set(["subagent", "workflow", "teammate", "cloud session"]);

export const isClaude = (a) => a.app === "claude-code" || a.program?.key === "claude";

// terminals() -> terminal address -> [{ id, kind, title, status }], subagents first.
// Labels on a terminal where Claude no longer runs are left over, and not shown.
export function claudeTasks(terminals, agents) {
  const claude = new Set(agents.filter(isClaude).map((a) => a.address));
  const out = new Map();
  for (const t of terminals) {
    if (!claude.has(t.address)) continue;
    const tasks = [];
    for (const [key, value] of Object.entries(t.labels ?? {})) {
      if (!key.startsWith(PREFIX)) continue;
      let task;
      try { task = JSON.parse(value); } catch { continue; }
      if (typeof task?.kind !== "string" || typeof task.title !== "string") continue;
      tasks.push({ id: key.slice(PREFIX.length), kind: task.kind, title: task.title, status: WORK.has(task.kind) ? "working" : "idle" });
    }
    const last = (j) => (j.status === "working" ? 0 : 1);
    if (tasks.length) out.set(t.address, tasks.sort((a, b) => last(a) - last(b) || a.id.localeCompare(b.id)));
  }
  return out;
}
