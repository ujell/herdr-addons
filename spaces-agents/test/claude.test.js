import { test } from "node:test";
import { strict as assert } from "node:assert";
import { claudeTasks } from "../claude.js";
import { changes } from "../claude-hook.mjs";

const session_id = "11112222-3333-4444-5555-666677778888";
const key = (id) => `claude.task.11112222.${id}`;
const label = (kind, title) => JSON.stringify({ kind, title });
const event = (hook_event_name, more = {}) => ({ session_id, hook_event_name, ...more });

test("a subagent is labelled as it starts and unlabelled as it stops", () => {
  assert.deepEqual(changes(event("SubagentStart", { agent_id: "a1", agent_type: "Explore" }), {}), [`${key("a1")}=${label("subagent", "Explore")}`]);
  // Claude still lists the stopping subagent among the running ones.
  const background_tasks = [{ id: "a1", type: "subagent", status: "running", description: "Find it" }];
  assert.deepEqual(changes(event("SubagentStop", { agent_id: "a1", background_tasks }), { [key("a1")]: label("subagent", "Explore") }), [`${key("a1")}=`]);
  assert.deepEqual(changes(event("SubagentStop", { agent_id: "a1" }), {}), []);
});

test("the end of a turn leaves exactly what still runs, with its description", () => {
  const labels = { where: "x", [key("a1")]: label("subagent", "Explore"), [key("a2")]: label("subagent", "Explore"), [key("b1")]: label("shell", "Dev server") };
  const background_tasks = [
    { id: "a1", type: "subagent", status: "running", description: "Find\n the = tests", agent_type: "Explore" },
    { id: "b1", type: "shell", status: "running", description: "Dev server", command: "secret" },
    { id: "b2", type: "shell", status: "completed", description: "Build" },
  ];
  assert.deepEqual(changes(event("Stop", { background_tasks }), labels), [`${key("a2")}=`, `${key("a1")}=${label("subagent", "Find the = tests")}`]);
  assert.deepEqual(changes(event("Stop", { background_tasks: [] }), { [key("a1")]: "{}" }), [`${key("a1")}=`]);
  // Claude couldn't tell what runs.
  assert.deepEqual(changes(event("Stop"), { [key("a1")]: "{}" }), []);
});

test("a subagent that stops brings back the lost labels of the others", () => {
  const background_tasks = [
    { id: "a1", type: "subagent", status: "running", description: "Find it" },
    { id: "a2", type: "subagent", status: "pending", description: "Fix it" },
  ];
  assert.deepEqual(changes(event("SubagentStop", { agent_id: "a1", background_tasks }), {}), [`${key("a2")}=${label("subagent", "Fix it")}`]);
});

test("a compaction keeps the labels: the subagents still run", () => {
  assert.deepEqual(changes(event("SessionStart", { source: "compact" }), { [key("a1")]: "{}" }), []);
});

test("a new session clears leftovers; an ending one only its own", () => {
  const labels = { where: "x", [key("a1")]: "{}", "claude.task.99999999.z": "{}" };
  assert.deepEqual(changes(event("SessionStart"), labels), [`${key("a1")}=`, "claude.task.99999999.z="]);
  assert.deepEqual(changes(event("SessionEnd"), labels), [`${key("a1")}=`]);
});

test("titles are cut without splitting a character", () => {
  const [change] = changes(event("SubagentStart", { agent_id: "a", agent_type: "🙂".repeat(200) }), {});
  assert.equal(JSON.parse(change.slice(change.indexOf("=") + 1)).title, "🙂".repeat(80));
});

test("lists a Claude terminal's tasks, subagents first; a command doesn't count as working", () => {
  const labels = { where: "x", [key("a9")]: label("shell", "Dev server"), [key("b1")]: label("subagent", "Find it"), [key("c")]: "broken", [key("d")]: "null" };
  const terminals = [{ address: "host/t1", labels }, { address: "t2", labels }, { address: "t3" }];
  const agents = [{ address: "host/t1", app: "claude-code" }, { address: "t2", app: "opencode" }, { address: "t3", program: { key: "claude" } }];
  const result = claudeTasks(terminals, agents);
  assert.deepEqual([...result.keys()], ["host/t1"]);
  assert.deepEqual(result.get("host/t1").map((j) => [j.title, j.status]), [["Find it", "working"], ["Dev server", "idle"]]);
});
