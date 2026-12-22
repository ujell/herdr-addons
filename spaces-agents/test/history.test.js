import test from "node:test";
import assert from "node:assert/strict";
import { claudeSessions, folderKey, openTerminal, readHistory, tailScript, tailSections, transcriptPath, transcriptTitle } from "../history.js";

const prompt = (sessionId, project, display, timestamp) => JSON.stringify({ sessionId, project, display, timestamp });

test("compares folders as each OS does", () => {
  assert.equal(folderKey("/home/user/App/"), "/home/user/App");
  assert.notEqual(folderKey("/home/user/App"), folderKey("/home/user/app"));
  assert.equal(folderKey("C:\\Work\\App"), folderKey("c:/work/app/"));
  assert.equal(folderKey("/"), "/");
  assert.equal(folderKey(null), "");
});

test("lists a folder's Claude conversations, newest first, named by their first real prompt", () => {
  const text = [
    'cut","project":"/work"}',
    prompt("a", "/work", "/model opus", 1),
    prompt("a", "/work", "Fix\n the build", 2),
    prompt("b", "/elsewhere", "Not here", 9),
    prompt("c", "/work", "/home/user/x.txt is broken", 5),
    prompt("a", "/work", "Thanks", 7),
    prompt("d", "/work", "exit", 8),
    prompt("../evil", "/work", "Bad id", 8),
  ].join("\n");
  assert.deepEqual(claudeSessions(text, ["/work/"]).map((s) => [s.id, s.title, s.updated]),
    [["a", "Fix the build", 7], ["c", "/home/user/x.txt is broken", 5]]);
});

test("finds a transcript and its latest title, a given one first", () => {
  assert.equal(transcriptPath({ id: "a", folder: "C:\\my_work\\app" }), ".claude/projects/C--my-work-app/a.jsonl");
  const ai = (aiTitle) => JSON.stringify({ type: "ai-title", aiTitle });
  assert.equal(transcriptTitle(`cut"}\n${ai("Old")}\n${ai("New")}\n`), "New");
  assert.equal(transcriptTitle(`${JSON.stringify({ type: "custom-title", customTitle: "Mine" })}\n${ai("New")}`), "Mine");
  assert.equal(transcriptTitle("{}"), null);
});

test("splits the ends of several files, and takes one file's as it is", () => {
  const out = tailSections("==> a <==\n1\n2\n\n==> c <==\n3\n", ["a", "b", "c"]);
  assert.deepEqual([...out.keys()], ["a", "c"]);
  assert.match(out.get("a"), /^1\n2/);
  assert.equal(tailSections("1\n", ["a"]).get("a"), "1\n");
  assert.equal(tailSections("", ["a"]).size, 0);
});

test("the Windows script quotes paths and has no double quotes", () => {
  const script = tailScript(["it's.jsonl"], 10);
  assert.ok(script.includes("'it''s.jsonl'"));
  assert.ok(!script.includes('"'));
});

// A machine with one Claude conversation kept, one whose transcript is gone, and one in OpenCode.
function fake({ tail = true, opencode = 0 } = {}) {
  const calls = [];
  const files = {
    ".claude/history.jsonl": [prompt("a", "/work", "First", 5), prompt("gone", "/work", "Deleted", 9)].join("\n"),
    ".claude/projects/-work/a.jsonl": JSON.stringify({ type: "ai-title", aiTitle: "Named" }),
  };
  const exec = async (command, args) => {
    calls.push([command, ...args]);
    if (command === "tail" || command === "powershell") {
      if (command === "tail" && !tail) throw new Error("not found");
      const paths = command === "tail" ? args.slice(2) : Object.keys(files).filter((p) => args.at(-1).includes(`'${p}'`));
      return { code: 0, stderr: "", stdout: paths.filter((p) => files[p]).map((p) => `==> ${p} <==\n${files[p]}\n`).join("\n") };
    }
    if (command !== "opencode" || opencode === null) throw new Error("not found");
    return { code: opencode, stderr: "", stdout: JSON.stringify({ data: [{ id: "ses_1", title: "Plan", time: { updated: 7 }, location: { directory: "/work" } }] }) };
  };
  return { exec, calls };
}

test("merges both programs' conversations and drops those that can't be resumed", async () => {
  const { exec } = fake();
  const { items, failed } = await readHistory(exec, ["/work", "/work/", null], { machine: null, home: "/home/user" });
  assert.deepEqual(items.map((s) => [s.app, s.id, s.title]), [["opencode", "ses_1", "Plan"], ["claude", "a", "Named"]]);
  assert.deepEqual(failed, []);
});

test("another machine without tail is asked through PowerShell", async () => {
  const { exec, calls } = fake({ tail: false });
  const { items } = await readHistory(exec, ["/work"], { machine: "box", home: "/home/user" });
  assert.ok(items.some((s) => s.id === "a"));
  assert.ok(calls.some((c) => c[0] === "powershell"));
});

test("one program failing leaves the other's; one not installed is no failure", async () => {
  const where = { machine: null, home: "/home/user" };
  const broken = await readHistory(fake({ opencode: 1 }).exec, ["/work"], where);
  assert.deepEqual([broken.items.map((s) => s.id), broken.failed], [["a"], ["OpenCode"]]);
  assert.deepEqual((await readHistory(fake({ opencode: null }).exec, ["/work"], where)).failed, []);
  assert.deepEqual((await readHistory(fake({ tail: false }).exec, ["/work"], where)).failed, ["Claude Code"]);
});

test("recognizes a conversation that's open in a terminal", () => {
  const agents = [
    { address: "t1", space: "s1", app: "claude-code", title: "* Named" },
    { address: "t2", space: "s1", app: "opencode", title: "" },
  ];
  const oc = { records: { t2: { records: { ses_1: {} } } }, sessions: [{ id: "ses_1" }] };
  const clean = (s) => s.replace(/^\* /, "");
  const at = (item, space) => openTerminal(item, space, agents, oc, clean);
  assert.equal(at({ app: "claude", id: "a", title: "Named" }, { id: "s1", machine: null }), "t1");
  assert.equal(at({ app: "claude", id: "a", title: "Named" }, { id: "s2", machine: null }), null);
  assert.equal(at({ app: "opencode", id: "ses_1", title: "" }, { id: "s1", machine: null }), "t2");
  assert.equal(at({ app: "opencode", id: "ses_1", title: "" }, { id: "s1", machine: "box" }), null);
});
