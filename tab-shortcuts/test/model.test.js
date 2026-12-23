import { test } from "node:test";
import { strict as assert } from "node:assert";
import { ASK_EVERY, due, installedAgents, shortcutsFor } from "../model.js";

const agent = (key, name, installed = true) => ({ key, name, installed, icon: `icons/${key}.svg`, tint: key === "opencode", run: [key] });

test("only installed agents, by name", () => {
  const known = [agent("opencode", "OpenCode"), agent("other", "Another", false), agent("claude", "Claude Code")];
  assert.deepEqual(installedAgents(known).map((a) => a.key), ["claude", "opencode"]);
  assert.deepEqual(known.map((a) => a.key), ["opencode", "other", "claude"], "leaves Herdr's list alone");
  assert.deepEqual(installedAgents([{ ...agent("x", "X"), run: [] }]), []);
  assert.deepEqual(installedAgents(undefined), []);
});

test("a terminal first, then the agents, all in the space", () => {
  const list = shortcutsFor({ id: "s1" }, [agent("claude", "Claude Code"), agent("opencode", "OpenCode")]);
  assert.deepEqual(list.map((s) => s.name), ["Terminal", "Claude Code", "OpenCode"]);
  assert.deepEqual(list.map((s) => s.open), [{ space: "s1" }, { space: "s1", argv: ["claude"] }, { space: "s1", argv: ["opencode"] }]);
  assert.deepEqual(list.map((s) => s.tint), [true, false, true]);
});

test("a terminal while the agents aren't known, nothing without a space", () => {
  assert.deepEqual(shortcutsFor({ id: "s1" }, undefined).map((s) => s.name), ["Terminal"]);
  assert.deepEqual(shortcutsFor(undefined, [agent("claude", "Claude Code")]), []);
});

test("asks a machine at once, then every five minutes", () => {
  assert.equal(due(undefined, 0), true);
  assert.equal(due(1000, 1000 + ASK_EVERY - 1), false);
  assert.equal(due(1000, 1000 + ASK_EVERY), true);
});
