import { test } from "node:test";
import { strict as assert } from "node:assert";
import { BLOCK, HEIGHT, TERMINAL, ago, describe, find, listHeight, nextOf, onScreen, openIn, readHeight, waiting, wants, withTerminal } from "../model.js";

const agent = (address, status, since = 0, more = {}) => ({ address, status, since, pane: `p-${address}`, space_name: "project", title: address, ...more });
const layout = () => ({
  id: "root", type: "column", children: [
    { id: "main", type: "block", content: { tab: "active" } },
    { id: BLOCK, type: "block", content: { mod: "quick-answer" }, size: { px: 1 } },
    { id: "status", type: "block", content: { mod: "workspace-status" } },
  ],
});
const ids = (tree) => tree.children.map((c) => c.id);

test("lists blocked agents, the longest waiting first", () => {
  const all = [agent("t1", "blocked", 300), agent("t2", "working", 1), agent("t3", "blocked", 100), agent("t4", "done", 1), agent("t5", "blocked", null)];
  assert.deepEqual(waiting(all, [], new Set()).map((a) => a.address), ["t3", "t1", "t5"]);
});

test("leaves out agents already on screen", () => {
  const spaces = [
    { active: true, tabs: [{ id: "a", active: true }, { id: "b", active: false }] },
    { active: false, tabs: [{ id: "c", active: true }] },
  ];
  const panes = [{ tab: "a", terminal: "t1" }, { tab: "a", terminal: "t2" }, { tab: "a", terminal: null }, { tab: "b", terminal: "t3" }, { tab: "c", terminal: "t4" }];
  assert.deepEqual([...onScreen(spaces, panes)], ["t1", "t2"]);
  panes[1].zoomed = true;
  assert.deepEqual([...onScreen(spaces, panes)], ["t2"]);
  assert.deepEqual(waiting([agent("t1", "blocked"), agent("t2", "blocked")], [], new Set(["t2"])).map((a) => a.address), ["t1"]);
});

test("a tab opened on a subagent is listed only when its main agent isn't waiting", () => {
  const subagents = { t1: [{ id: "s", viewer: "t2" }, { id: "r", viewer: null }] };
  const list = (status, seen = []) => waiting([agent("t1", status, 5), agent("t2", "blocked", 1)], [], new Set(seen), subagents).map((a) => a.address);
  assert.deepEqual(list("blocked"), ["t1"]);
  assert.deepEqual(list("working"), ["t2"]);
  assert.deepEqual(list("blocked", ["t1"]), []); // The question is on screen already.
});

test("a sub-agent without a pane counts to its ancestor's space", () => {
  const terminals = [
    { address: "t9", parent: "t8", status: "blocked", state: "live", report: { kind: "question", msg: "Which one?" }, status_ms: 5 },
    { address: "t8", parent: "t1", status: "working", state: "live" },
    { address: "t7", parent: "t7", status: "blocked", state: "exited" },
  ];
  const [only, ...rest] = waiting([agent("t1", "working")], terminals, new Set());
  assert.equal(rest.length, 0);
  assert.deepEqual([only.address, only.space, only.pane, only.kind, only.message, only.since], ["t9", "project", null, "question", "Which one?", 5]);
});

test("a parent loop ends, and an unknown address is nothing", () => {
  const terminals = [{ address: "a", parent: "b" }, { address: "b", parent: "a" }];
  assert.equal(describe("a", [], terminals).space, "");
  assert.equal(describe("zz", [], terminals), null);
});

test("names an agent by its program when it set no title", () => {
  assert.equal(describe("t1", [agent("t1", "blocked", 0, { program: { name: "Claude Code" } })], []).name, "Claude Code");
  assert.equal(describe("t1", [agent("t1", "blocked", 0, { title: "Fix login" })], []).name, "Fix login");
  assert.equal(describe("t1", [agent("t1", "blocked")], []).name, "t1");
});

test("goes round the waiting agents", () => {
  const list = [{ address: "t1" }, { address: "t2" }];
  assert.equal(nextOf(list, null), "t1");
  assert.equal(nextOf(list, "t1"), "t2");
  assert.equal(nextOf(list, "t2"), "t1");
  assert.equal(nextOf(list, "gone"), "t1");
  assert.equal(nextOf([{ address: "t1" }], "t1"), null);
  assert.equal(nextOf([], null), null);
});

test("opens, changes and closes the terminal, leaving the layout as it was", () => {
  const tree = layout();
  const one = withTerminal(tree, "t1", 240);
  assert.deepEqual(tree, layout());
  assert.deepEqual(ids(one), ["main", BLOCK, TERMINAL, "status"]);
  assert.equal(openIn(one), "t1");
  assert.equal(find(one, TERMINAL).size.px, 240);
  const two = withTerminal(one, "t2");
  assert.deepEqual(ids(two), ["main", BLOCK, TERMINAL, "status"]);
  assert.equal(openIn(two), "t2");
  assert.deepEqual(withTerminal(two, null), layout());
});

test("changes nothing when there is nothing to change", () => {
  assert.equal(withTerminal(layout(), null), null);
  assert.equal(withTerminal(withTerminal(layout(), "t1"), "t1"), null);
  assert.equal(withTerminal({ id: "root", type: "column", children: [] }, "t1"), null);
});

test("a terminal block left without its lines can still be taken out", () => {
  const tree = withTerminal(layout(), "t1");
  tree.children = tree.children.filter((c) => c.id !== BLOCK);
  assert.deepEqual(ids(withTerminal(tree, null)), ["main", "status"]);
});

test("heights, times and words", () => {
  assert.equal(listHeight(0), 1);
  assert.equal(listHeight(2), 61);
  assert.equal(listHeight(50), listHeight(5));
  for (const bad of [undefined, null, "", "tall", NaN]) assert.equal(readHeight(bad), HEIGHT);
  assert.equal(readHeight(5), 120);
  assert.equal(readHeight(440), 440);
  assert.equal(ago(null, 0), "now");
  assert.equal(ago(0, 59000), "now");
  assert.equal(ago(0, 5 * 60000), "5 min");
  assert.equal(ago(0, 125 * 60000), "2 h");
  assert.equal(wants("permission"), "wants permission");
  assert.equal(wants(null), "needs you");
});
