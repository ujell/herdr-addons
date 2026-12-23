import { test } from "node:test";
import { strict as assert } from "node:assert";
import { claudeConversations, folderKey, newest, readClaude, readGit, readOpencode, readStatus, tailScript, transcriptPath } from "../history.js";

const prompt = (sessionId, project, display, timestamp) => JSON.stringify({ sessionId, project, display, timestamp });
const titled = (aiTitle) => JSON.stringify({ type: "ai-title", aiTitle });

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

test("compares folders as each OS does", () => {
  assert.equal(folderKey("/home/user/App/"), "/home/user/App");
  assert.equal(folderKey("C:\\Work\\App"), folderKey("c:/work/app/"));
});

test("lists every folder's conversations with their last real message", () => {
  const text = [
    'cut","project":"/work"}',
    prompt("a", "/work", "/model opus", 1),
    prompt("a", "/work", "Fix\n the build", 2),
    prompt("b", "/elsewhere", "Another", 9),
    prompt("a", "/work", "Now commit it", 7),
    prompt("a", "/work", "/clear", 8),
    prompt("../evil", "/work", "Bad id", 8),
  ].join("\n");
  assert.deepEqual(claudeConversations(text).map((c) => [c.id, c.folder, c.title, c.prompt, c.updated]),
    [["b", "/elsewhere", "Another", "Another", 9], ["a", "/work", "Fix the build", "Now commit it", 7]]);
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
  const { exec, calls } = fakeTail(files), titles = {}, later = { now: 60 * 60000 };
  assert.deepEqual((await readClaude(exec, "/home/user", titles, later)).map((c) => [c.id, c.title, c.gone]),
    [["gone", "Deleted", true], ["a", "Named", false]]);
  assert.equal(calls.length, 2);
  // Nothing changed: only the prompt history is read again.
  assert.equal((await readClaude(exec, "/home/user", titles, later)).length, 2);
  assert.equal(calls.length, 3);
  // A new message: its transcript too.
  files[".claude/history.jsonl"] += `\n${prompt("a", "/work", "More", 10)}`;
  files[".claude/projects/-work/a.jsonl"] = titled("Renamed");
  assert.equal((await readClaude(exec, "/home/user", titles, later))[0].title, "Renamed");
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
  assert.ok(tailScript(["it's.jsonl"], 10).includes("'it''s.jsonl'"));
  assert.equal(transcriptPath({ id: "a", folder: "C:\\my_work\\app" }), ".claude/projects/C--my-work-app/a.jsonl");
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

test("reads a folder's branch and uncommitted files", async () => {
  const even = { ahead: 0, behind: 0 };
  assert.deepEqual(readStatus("## main...origin/main [ahead 1]\n M a.js\n?? b.js\n"), { branch: "main", changed: 2, ahead: 1, behind: 0 });
  assert.deepEqual(readStatus("## main...origin/main [ahead 1, behind 12]\n"), { branch: "main", changed: 0, ahead: 1, behind: 12 });
  assert.deepEqual(readStatus("## main...origin/main [behind 2]\n"), { branch: "main", changed: 0, ahead: 0, behind: 2 });
  assert.deepEqual(readStatus("## fix/it\r\n"), { branch: "fix/it", changed: 0, ...even });
  assert.deepEqual(readStatus("## No commits yet on main\n?? a\n"), { branch: "main", changed: 1, ...even });
  assert.deepEqual(readStatus("## HEAD (no branch)\n"), { branch: "(detached)", changed: 0, ...even });
  assert.equal(await readGit(async () => ({ code: 128, stdout: "", stderr: "" }), "/work"), null);
  assert.equal(await readGit(async () => { throw new Error("no such folder"); }, "/gone"), null);
});
