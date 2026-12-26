import { test } from "node:test";
import { strict as assert } from "node:assert";
import {
  claudeConversations, folderKey, newest, openTerminal, readClaude, readHistory, readOpencode, tailScript, tailSections, transcriptPath, transcriptTitle,
} from "../history.js";

const prompt = (sessionId, project, display, timestamp) => JSON.stringify({ sessionId, project, display, timestamp });
const titled = (aiTitle) => JSON.stringify({ type: "ai-title", aiTitle });

test("compares folders as each OS does", () => {
  assert.equal(folderKey("/home/user/App/"), "/home/user/App");
  assert.notEqual(folderKey("/home/user/App"), folderKey("/home/user/app"));
  assert.equal(folderKey("C:\\Work\\App"), folderKey("c:/work/app/"));
  assert.equal(folderKey("/"), "/");
  assert.equal(folderKey(null), "");
});

// ---- Reading files ----------------------------------------------------------------------------

test("finds a transcript and its latest title, a given one first", () => {
  assert.equal(transcriptPath({ id: "a", folder: "C:\\my_work\\app" }), ".claude/projects/C--my-work-app/a.jsonl");
  assert.equal(transcriptTitle(`cut"}\n${titled("Old")}\n${titled("New")}\n`), "New");
  assert.equal(transcriptTitle(`${JSON.stringify({ type: "custom-title", customTitle: "Mine" })}\n${titled("New")}`), "Mine");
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

// ---- Every folder's ---------------------------------------------------------------------------

// A `tail` over files in memory, as macOS and Linux have it.
function fakeTail(files) {
  const calls = [];
  const exec = async (command, args) => {
    calls.push([command, ...args]);
    assert.equal(command, "tail");
    const paths = args.slice(2), found = paths.filter((p) => p in files);
    const stdout = paths.length === 1 ? files[paths[0]] ?? "" : found.map((p) => `==> ${p} <==\n${files[p]}\n`).join("\n");
    return { code: found.length === paths.length ? 0 : 1, stdout, stderr: "" };
  };
  return { exec, calls };
}

test("lists conversations by their first and last real message, of every folder or of some", () => {
  const text = [
    'cut","project":"/work"}',
    prompt("a", "/work", "/model opus", 1),
    prompt("a", "/work", "Fix\n the build", 2),
    prompt("b", "/elsewhere", "Another", 9),
    prompt("c", "/work", "/home/user/x.txt is broken", 5),
    prompt("a", "/work", "Now commit it", 7),
    prompt("a", "/work", "/clear", 8),
    prompt("d", "/work", "exit", 8),
    prompt("../evil", "/work", "Bad id", 8),
  ].join("\n");
  const a = ["a", "/work", "Fix the build", "Now commit it", 7];
  const c = ["c", "/work", "/home/user/x.txt is broken", "/home/user/x.txt is broken", 5];
  const list = (folders) => claudeConversations(text, folders).map((x) => [x.id, x.folder, x.title, x.prompt, x.updated]);
  assert.deepEqual(list(), [["b", "/elsewhere", "Another", "Another", 9], a, c]);
  assert.deepEqual(list(["/work/"]), [a, c]);
});

test("beyond the newest, each folder keeps its last conversation", () => {
  const list = ["/a", "/a", "/b", "/a", "/b/", "/c"].map((folder, id) => ({ id, folder }));
  assert.deepEqual(newest(list, 2).map((c) => c.id), [0, 1, 2, 5]);
});

test("going back forever reads the long history once, then adds what's new", async () => {
  const files = { ".claude/history.jsonl": [prompt("old", "/old", "Long ago", 1), prompt("a", "/work", "First", 2)].join("\n") };
  const { exec, calls } = fakeTail(files), memory = {}, look = () => readClaude(exec, "/home/user", memory, { now: 1e9, deep: true });
  assert.deepEqual((await look()).map((c) => c.id), ["a", "old"]);
  // The short look no longer reaches the old ones, nor how "a" began.
  files[".claude/history.jsonl"] = prompt("a", "/work", "Second", 3);
  assert.deepEqual((await look()).map((c) => [c.id, c.title, c.prompt]), [["a", "First", "Second"], ["old", "Long ago", "Long ago"]]);
  const sizes = calls.filter((c) => c[3] === ".claude/history.jsonl").map((c) => Number(c[2]));
  assert.deepEqual(sizes, [6 * 1024 * 1024, 1024 * 1024]);
});

test("names conversations by their transcripts, and says which are gone", async () => {
  const files = {
    ".claude/history.jsonl": [prompt("a", "/work", "First", 5), prompt("gone", "/work", "Deleted", 9)].join("\n"),
    ".claude/projects/-work/a.jsonl": titled("Named"),
  };
  const { exec, calls } = fakeTail(files), memory = {}, later = { now: 60 * 60000 };
  assert.deepEqual((await readClaude(exec, "/home/user", memory, later)).map((c) => [c.id, c.title, c.gone]),
    [["gone", "Deleted", true], ["a", "Named", false]]);
  assert.equal(calls.length, 2);
  // Nothing changed: only the prompt history is read again.
  assert.equal((await readClaude(exec, "/home/user", memory, later)).length, 2);
  assert.equal(calls.length, 3);
  // A new message: its transcript too.
  files[".claude/history.jsonl"] += `\n${prompt("a", "/work", "More", 10)}`;
  files[".claude/projects/-work/a.jsonl"] = titled("Renamed");
  assert.equal((await readClaude(exec, "/home/user", memory, later))[0].title, "Renamed");
  assert.deepEqual(calls.at(-1).slice(3), [".claude/projects/-work/a.jsonl"]);
});

test("without Claude Code there is nothing to list", async () => {
  assert.deepEqual(await readClaude(fakeTail({}).exec, "/home/user", {}), []);
});

test("reads through PowerShell on Windows", async () => {
  const seen = [];
  const exec = async (command, args) => { seen.push([command, args.at(-1)]); return { code: 0, stdout: "", stderr: "" }; };
  await readClaude(exec, "C:\\Users\\alice", {});
  assert.equal(seen[0][0], "powershell");
  assert.ok(seen[0][1].includes("'.claude/history.jsonl'"));
});

test("asks OpenCode where it is found, and says when it fails", async () => {
  const data = [{ id: "s1", location: { directory: "/work" }, title: "Tidy up", time: { updated: 4 } }, { id: "s2", title: "No folder" }];
  const at = (where, code = 0) => async (command) => {
    if (command !== where) throw new Error("not found");
    return { code, stdout: JSON.stringify({ data }), stderr: "" };
  };
  const { items, command } = await readOpencode(at("/home/user/.opencode/bin/opencode"), "/home/user");
  assert.equal(command, "/home/user/.opencode/bin/opencode");
  assert.deepEqual(items.map((c) => [c.id, c.folder, c.title, c.updated]), [["s1", "/work", "Tidy up", 4]]);
  assert.equal((await readOpencode(at("opencode.cmd"), "C:\\Users\\alice")).command, "opencode.cmd");
  assert.deepEqual(await readOpencode(at("nowhere"), "/home/user"), { items: [], command: null });
  await assert.rejects(readOpencode(at("opencode", 1), "/home/user"));
});

// ---- Some folders', on any machine --------------------------------------------------------------

// A machine with one Claude conversation kept, one whose transcript is gone, and one in OpenCode.
function fake({ tail = true, opencode = 0 } = {}) {
  const calls = [];
  const files = {
    ".claude/history.jsonl": [prompt("a", "/work", "First", 5), prompt("gone", "/work", "Deleted", 9)].join("\n"),
    ".claude/projects/-work/a.jsonl": titled("Named"),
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
  const { exec, calls } = fake();
  const { items, failed } = await readHistory(exec, ["/work", "/work/", null], { machine: null, home: "/home/user" });
  assert.deepEqual(items.map((s) => [s.app, s.id, s.title]), [["opencode", "ses_1", "Plan"], ["claude", "a", "Named"]]);
  assert.deepEqual(failed, []);
  // OpenCode is asked once per folder, for that folder only.
  assert.deepEqual(calls.filter((c) => c[0] === "opencode").map((c) => c[4]), ["directory=/work/"]);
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
