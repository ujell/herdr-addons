// What Claude Code has running, from its terminal's labels.
import { test } from "node:test";
import { strict as assert } from "node:assert";
import { claudeTasks, withTasks } from "../claude.js";

const label = (kind, title) => JSON.stringify({ kind, title });
const shell = { "claude.task.s.a": label("shell", "Dev server") };
const both = { where: "x", ...shell, "claude.task.s.b": label("subagent", "Find it"), "claude.task.s.c": "broken", "claude.task.s.d": "null" };
const claude = { address: "host/t1", app: "claude-code", status: "idle" };

test("lists subagents before commands, and skips what it can't read", () => {
  assert.deepEqual(claudeTasks(both).map((t) => [t.title, t.kind]), [["Find it", "subagent"], ["Dev server", "shell"]]);
  assert.deepEqual(claudeTasks(undefined), []);
});

test("an agent whose turn ended waits at its desk for a subagent, not for a server", () => {
  const waits = withTasks(claude, both);
  assert.deepEqual([waits.status, waits.waiting, waits.task, waits.subagents.length], ["working", true, "Find it", 1]);
  const free = withTasks(claude, shell);
  assert.deepEqual([free.status, free.waiting, free.subagents.length], ["idle", undefined, 0]);
});

test("subagents and commands are kept apart: screens and racks", () => {
  const a = withTasks({ ...claude, status: "working" }, both);
  assert.deepEqual([a.subagents.map((t) => t.title), a.commands.map((t) => t.title)], [["Find it"], ["Dev server"]]);
});

test("an agent that needs you or is in its turn keeps its state", () => {
  for (const status of ["blocked", "working"]) {
    const a = withTasks({ ...claude, status }, both);
    assert.deepEqual([a.status, a.waiting], [status, undefined]);
  }
});

test("labels left by a Claude that is gone don't count for another program", () => {
  const other = { address: "t2", app: "opencode", status: "idle" };
  assert.equal(withTasks(other, both), other);
  assert.equal(withTasks(claude, {}), claude);
});
