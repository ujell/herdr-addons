import { test } from "node:test";
import { strict as assert } from "node:assert";
import { ago, clean, dayOf, describeAgents, gitMarks, gitText, leftOff, openAgents, projects, remember, resumedId, spaceFor, tomorrow } from "../model.js";

const HOUR = 3600000;
const NOW = new Date(2026, 5, 10, 12).getTime();
const talk = (id, folder, updated, more = {}) => ({ app: "claude", id, folder, title: `Title ${id}`, prompt: `Prompt ${id}`, updated, ...more });
const agent = (address, folder, more = {}) => ({ address, machine: null, app: "claude", status: "idle", since: null, title: "", folder, space: "s1", spaceName: "one", resumed: null, icon: null, tint: false, ...more });
const list = (more) => projects({ conversations: [], live: [], seen: {}, spaces: [], panes: [], now: NOW, ...more });

test("a row per project with its last conversation, newest first", () => {
  const rows = list({ conversations: [talk("a", "/work/app", NOW - 3 * HOUR), talk("b", "/work/app/", NOW - HOUR), talk("c", "/work/site", NOW - 2 * HOUR), talk("old", "/work/app", NOW - 20 * 24 * HOUR)] });
  assert.deepEqual(rows.map((r) => [r.name, r.last.id, r.others.map((o) => o.id)]), [["app", "b", ["a"]], ["site", "c", []]]);
});

test("old projects go, unless a note or a running agent keeps them", () => {
  const conversations = [talk("a", "/a", NOW - 9 * 24 * HOUR), talk("b", "/b", NOW - 9 * 24 * HOUR), talk("c", "/c", NOW - 9 * 24 * HOUR)];
  const more = { conversations, notes: { "|/a": "Try the other port" }, live: [agent("t1", "/b", { title: "Title b" })] };
  assert.deepEqual(list(more).map((r) => r.last.id).sort(), ["a", "b"]);
  assert.equal(list({ conversations, days: 30 }).length, 3);
  assert.equal(list({ conversations: [talk("a", "/a", NOW - 900 * 24 * HOUR)], days: "forever" }).length, 1);
});

test("a running agent is matched by its title, then by what it was started with", () => {
  const conversations = [talk("new", "/a", 9, { title: "Same" }), talk("old", "/b", 5, { title: "Same" }), talk("x", "/a", 3)];
  const live = [agent("t1", "/b", { title: "Same" }), agent("t2", "/a", { title: "Claude Code", resumed: "x" }), agent("t3", "/a", { title: "Title x", machine: "box" })];
  const open = openAgents(conversations, live);
  assert.deepEqual([...open].map(([key, a]) => [key, a.address]), [["claude:old", "t1"], ["claude:x", "t2"]]);
});

test("how an agent left off is still known once it's gone", () => {
  const conversations = [talk("a", "/a", NOW - HOUR)];
  const live = [agent("t1", "/a", { title: "Title a", status: "working", since: NOW - HOUR / 2 })];
  const seen = remember({}, openAgents(conversations, live), live, NOW);
  assert.deepEqual(seen, { "claude:a": { status: "working", at: NOW - HOUR / 2 } });
  // After a restart no agent runs, and nothing is forgotten.
  assert.deepEqual(remember(seen, new Map(), [], NOW), seen);
  const [row] = list({ conversations, seen });
  assert.equal(row.last.agent, null);
  assert.equal(leftOff(row.last.status), "was working");
  assert.equal(row.at, NOW - HOUR / 2);
});

test("other programs and machines are listed from what was seen of them", () => {
  const live = [agent("box/t1", "/srv/api", { machine: "box", title: "Fix login", status: "blocked", since: NOW - HOUR }),
    agent("t2", "/a", { app: "codex", title: "Docs", since: NOW - 2 * HOUR })];
  const seen = remember({}, new Map(), live, NOW);
  assert.deepEqual(list({ live, seen }).map((r) => [r.name, r.machine, r.last.title, r.last.agent?.address]),
    [["api", "box", "Fix login", "box/t1"], ["a", null, "Docs", "t2"]]);
  const gone = list({ seen });
  assert.deepEqual(gone.map((r) => [r.last.id, r.last.agent, r.last.status]), [[null, null, "blocked"], [null, null, "idle"]]);
  // Unchanged agents without a time keep the one they were first seen at.
  const timeless = [agent("t3", "/b", { app: "pi" })];
  const once = remember({}, new Map(), timeless, 100);
  assert.deepEqual(remember(once, new Map(), timeless, 200), once);
});

test("put away until something happens there, or until tomorrow", () => {
  const at = NOW - HOUR, conversations = [talk("a", "/a", at)];
  const away = (hidden, more = {}) => list({ conversations, hidden: { "|/a": hidden }, ...more })[0].away;
  assert.equal(away({ at }), true);
  assert.equal(away({ at: at - 1 }), false);
  assert.equal(away({ at, until: NOW + 1 }), true);
  assert.equal(away({ at, until: NOW }), false);
});

test("a project is named after the space it is open in, the shown one first", () => {
  const spaces = [{ id: "s1", name: "one", folder: "/a", machine: null, tabs: [{ id: "x" }] }, { id: "s2", name: "two", folder: "", machine: null, active: true, tabs: [{ id: "y" }] },
    { id: "box/s3", name: "three", folder: "/a", machine: "box", tabs: [] }];
  const panes = [{ tab: "y", cwd: "/a/" }];
  assert.equal(spaceFor("/a", null, spaces, panes).id, "s2");
  assert.equal(spaceFor("/a", null, spaces, []).id, "s1");
  assert.equal(spaceFor("/a", "box", spaces, []).id, "box/s3");
  assert.equal(spaceFor("/b", null, spaces, panes), null);
  assert.equal(list({ conversations: [talk("a", "/a", NOW)], spaces, panes })[0].name, "two");
  assert.equal(list({ conversations: [talk("a", "/home/user", NOW)], home: "/home/user" })[0].name, "~");
});

test("the folders open in one space are one project", () => {
  const spaces = [{ id: "s1", name: "one", folder: "/a", machine: null, tabs: [{ id: "x" }] }], panes = [{ tab: "x", cwd: "/a/sub" }];
  const conversations = [talk("a", "/a", NOW - 2 * HOUR), talk("b", "/a/sub", NOW - HOUR), talk("c", "/a", NOW - 3 * HOUR)];
  const at = NOW - HOUR, more = { spaces, panes, notes: { "|/a": "Later" }, hidden: { "|/a": { at }, "|/a/sub": { at } } };
  const [row, ...rest] = list({ conversations, ...more });
  assert.equal(rest.length, 0);
  assert.deepEqual([row.last.id, row.others.map((o) => o.id), row.keys, row.note, row.away], ["b", ["a", "c"], ["|/a/sub", "|/a"], "Later", true]);
  // Something new in either folder brings it back.
  assert.equal(list({ conversations: [...conversations, talk("d", "/a", NOW)], ...more })[0].away, false);
  assert.equal(list({ conversations }).length, 2);
});

test("reads agents, their titles and what they were started with", () => {
  const [a] = describeAgents([{ address: "t1", pane: "p1", app: "opencode", status: "idle", since: 5, title: "OC | Tidy up", space: "s1", space_name: "one", program: { key: "opencode", name: "OpenCode" } }],
    [{ pane: "p1", cwd: "/a" }], [{ address: "t1", argv: ["opencode", "--session", "s9"] }]);
  assert.deepEqual([a.app, a.title, a.folder, a.resumed, a.machine], ["opencode", "Tidy up", "/a", "s9", null]);
  assert.equal(clean("✳ Fix the build"), "Fix the build");
  assert.equal(clean("⠋ Fix the build"), "Fix the build");
  assert.equal(resumedId(["claude", "--resume=abc"]), "abc");
  assert.equal(resumedId(["claude"]), null);
  assert.equal(resumedId(undefined), null);
});

test("says when, and what git holds", () => {
  assert.equal(dayOf(new Date(2026, 5, 10, 0, 5).getTime(), NOW), "Today");
  assert.equal(dayOf(new Date(2026, 5, 9, 23, 50).getTime(), NOW), "Yesterday");
  assert.equal(dayOf(new Date(2026, 5, 8, 23).getTime(), NOW), "Earlier");
  assert.equal(tomorrow(NOW), new Date(2026, 5, 11, 4).getTime());
  assert.equal(tomorrow(new Date(2026, 5, 11, 1).getTime()), new Date(2026, 5, 11, 4).getTime());
  assert.deepEqual([0, 5 * 60000, 3 * HOUR, 50 * HOUR].map((d) => ago(NOW - d, NOW)), ["now", "5m", "3h", "2d"]);
  assert.equal(gitText({ branch: "main", changed: 1 }), "main · 1 uncommitted file");
  assert.equal(gitText({ branch: "main", changed: 0, ahead: 1, behind: 2 }), "main · nothing uncommitted · 1 to push · 2 to pull");
  assert.equal(gitText(null), "");
  assert.equal(gitMarks({ changed: 3, ahead: 1, behind: 0 }), "±3 ↑1");
  assert.equal(gitMarks(null), "");
  assert.equal(leftOff("idle"), null);
});
