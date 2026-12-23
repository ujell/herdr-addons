// A Claude Code hook: labels the Herdr terminal Claude runs in with what it has
// running besides its own turn, so the panel can list it (claude.js reads it).
// One label per task, so subagents starting together don't overwrite each other:
//   claude.task.<session>.<task id> = {"kind":"subagent","title":"Find the tests"}
// Claude runs this with the event as JSON on stdin; see the README for the setup.

import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

const PREFIX = "claude.task.";
const TITLE = 80; // characters of a title kept in a label
const safe = (id) => String(id ?? "").replace(/[^A-Za-z0-9_-]/g, "");

// The changes ("key=value", "key=" removes) an event makes to a terminal's labels.
export function changes(event, labels) {
  const own = `${PREFIX}${safe(event.session_id).slice(0, 8)}.`;
  const key = (id) => own + safe(id);
  const set = (id, kind, title) => {
    const text = [...String(title || kind).replace(/\s+/g, " ").trim()].slice(0, TITLE).join("");
    return [key(id), JSON.stringify({ kind, title: text })];
  };
  const all = Object.keys(labels).filter((k) => k.startsWith(PREFIX));
  const mine = all.filter((k) => k.startsWith(own));
  let next = [];
  let gone = [];
  switch (event.hook_event_name) {
    // Its type, until the turn's end tells its description.
    case "SubagentStart": next = [set(event.agent_id, "subagent", event.agent_type)]; break;
    case "SubagentStop": gone = [key(event.agent_id)]; break;
    // The whole truth: everything still running after the turn.
    case "Stop":
      next = (event.background_tasks ?? []).filter((b) => b.status === "running")
        .map((b) => set(b.id, String(b.type || "task"), b.description || b.name || b.agent_type));
      gone = mine;
      break;
    // A session that crashed here left its labels behind.
    case "SessionStart": gone = all; break;
    case "SessionEnd": gone = mine; break;
  }
  const wanted = new Map(next);
  return [
    ...gone.filter((k) => k in labels && !wanted.has(k)).map((k) => `${k}=`),
    ...next.filter(([k, v]) => labels[k] !== v).map(([k, v]) => `${k}=${v}`),
  ];
}

function main() {
  const terminal = process.env.HC_TERMINAL_ID;
  if (!terminal) return; // Claude outside Herdr
  const hc = (...args) => execFileSync("hc", args, { encoding: "utf8", timeout: 4000, windowsHide: true, stdio: ["ignore", "pipe", "ignore"] });
  const event = JSON.parse(readFileSync(0, "utf8"));
  const labels = JSON.parse(hc("get", terminal, "--json")).labels ?? {};
  const todo = changes(event, labels);
  if (todo.length) hc("label", terminal, ...todo);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // The panel's news is never worth an error in Claude.
  try { main(); } catch { /* No Herdr to tell. */ }
}
