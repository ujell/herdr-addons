// What Claude Code has running, from its terminal's labels.
import { test } from "node:test";
import { strict as assert } from "node:assert";
import { claudeTasks, tasksByTerminal } from "../claude.js";

const label = (kind, title) => JSON.stringify({ kind, title });
const labels = { where: "x", "claude.task.s.a": label("shell", "Dev server"), "claude.task.s.b": label("subagent", "Find it"),
  "claude.task.s.c": "broken", "claude.task.s.d": "null" };

test("lists subagents before commands, and skips what it can't read", () => {
  assert.deepEqual(claudeTasks(labels).map((t) => [t.id, t.title, t.kind]), [["s.b", "Find it", "subagent"], ["s.a", "Dev server", "shell"]]);
  assert.deepEqual(claudeTasks(undefined), []);
});

test("a command doesn't count as working", () => {
  assert.deepEqual(claudeTasks(labels).map((t) => [t.work, t.status]), [[true, "working"], [false, "idle"]]);
});

test("only terminals where Claude runs have tasks", () => {
  const terminals = [{ address: "host/t1", labels }, { address: "t2", labels }, { address: "t3" }];
  const agents = [{ address: "host/t1", app: "claude-code" }, { address: "t2", app: "opencode" }, { address: "t3", program: { key: "claude" } }];
  const found = tasksByTerminal(terminals, agents);
  assert.deepEqual([...found.keys()], ["host/t1"]);
  assert.equal(found.get("host/t1").length, 2);
});
