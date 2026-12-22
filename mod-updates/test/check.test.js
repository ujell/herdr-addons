import { after, test } from "node:test";
import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { announce, batches, check } from "../check.js";

const folders = [];
after(() => folders.forEach((f) => rmSync(f, { recursive: true, force: true })));

const IDENTITY = ["-c", "user.name=Alice", "-c", "user.email=alice@example.com", "-c", "commit.gpgsign=false"];

async function git(args, cwd) {
  const r = spawnSync("git", args, { cwd, encoding: "utf8" });
  if (r.status !== 0) throw new Error(r.stderr || String(r.error));
  return r.stdout;
}

// A server, someone else's checkout to push from, this computer's checkout and its mods folder,
// holding a copy of mod "a" but not of "b".
async function setup({ crlf = false } = {}) {
  const top = mkdtempSync(join(tmpdir(), "mod-updates-"));
  folders.push(top);
  const at = (name) => join(top, name);
  await git(["init", "--quiet", "--bare", "--initial-branch=main", at("server")], top);
  await git(["clone", "--quiet", "-c", "core.autocrlf=false", at("server"), at("other")], top);
  const push = async (files, subject) => {
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(join(at("other"), name, ".."), { recursive: true });
      writeFileSync(join(at("other"), name), text);
    }
    await git(["add", "-A"], at("other"));
    await git([...IDENTITY, "commit", "--quiet", "-m", subject], at("other"));
    await git(["push", "--quiet", "origin", "HEAD:main"], at("other"));
  };
  await push({ "a/mod.json": "{}\n", "a/main.js": "one\ntwo\n", "a/README.md": "a\n", "b/mod.json": "{}\n", "b/main.js": "b\n", "README.md": "top\n" }, "First");
  await git(["clone", "--quiet", "-c", `core.autocrlf=${crlf}`, at("server"), at("repo")], top);
  mkdirSync(at("mods"));
  const install = () => cpSync(join(at("repo"), "a"), join(at("mods"), "a"), { recursive: true });
  install();
  return { at, push, install, look: () => check(git, at("repo"), at("mods")), pull: () => git(["pull", "--quiet", "--ff-only"], at("repo")) };
}

test("says nothing when all is up to date, and ignores mods that aren't installed", async () => {
  const s = await setup();
  const found = await s.look();
  assert.deepEqual(found, { mods: [], behind: 0, subjects: [], ref: "origin/main", offline: null });
  assert.equal(announce(found), null);
});

test("an update shows until the installed copy is replaced, not just until the pull", async () => {
  const s = await setup();
  await s.push({ "a/main.js": "one\nthree\n" }, "Better a");
  let found = await s.look();
  assert.deepEqual([found.mods, found.behind, found.subjects], [["a"], 1, ["Better a"]]);
  assert.equal(announce(found).text, "1 mod update");
  await s.pull();
  found = await s.look();
  assert.deepEqual([found.mods, found.behind], [["a"], 0]);
  s.install();
  assert.equal(announce(await s.look()), null);
});

test("a file the update adds counts", async () => {
  const s = await setup();
  await s.push({ "a/extra.js": "x\n" }, "Extra");
  assert.deepEqual((await s.look()).mods, ["a"]);
  await s.pull();
  s.install();
  assert.deepEqual((await s.look()).mods, []);
});

test("a current copy is no mod update when only the checkout is behind", async () => {
  const s = await setup();
  await s.push({ "a/main.js": "one\nthree\n", "a/extra.js": "x\n" }, "Better a");
  cpSync(join(s.at("other"), "a"), join(s.at("mods"), "a"), { recursive: true });
  const found = await s.look();
  assert.deepEqual([found.mods, found.behind], [[], 1]);
});

test("Windows line endings are no difference",async () => {
  const s = await setup({ crlf: true });
  assert.ok(readFileSync(join(s.at("mods"), "a", "main.js"), "utf8").includes("\r\n"));
  assert.deepEqual((await s.look()).mods, []);
  await s.push({ "a/main.js": "one\nthree\n" }, "Better a");
  assert.deepEqual((await s.look()).mods, ["a"]);
});

test("the person's own changes are no update, installed only or committed", async () => {
  const s = await setup();
  writeFileSync(join(s.at("mods"), "a", "main.js"), "mine\n");
  assert.deepEqual((await s.look()).mods, []);
  writeFileSync(join(s.at("repo"), "a", "main.js"), "mine\n");
  writeFileSync(join(s.at("repo"), "a", "new.js"), "mine too\n");
  await git(["add", "-A"], s.at("repo"));
  await git([...IDENTITY, "commit", "--quiet", "-m", "Mine"], s.at("repo"));
  s.install();
  assert.equal(announce(await s.look()), null);
});

test("documents and tests are no mod update, but the commit still shows", async () => {
  const s = await setup();
  await s.push({ "a/README.md": "changed\n", "a/test/a.test.js": "t\n" }, "Docs");
  const found = await s.look();
  assert.deepEqual(found.mods, []);
  assert.equal(announce(found).text, "1 new commit");
});

test("without the server, it compares with the last fetch and says so", async () => {
  const s = await setup();
  await s.push({ "a/main.js": "one\nthree\n" }, "Better a");
  await s.look();
  rmSync(s.at("server"), { recursive: true });
  const found = await s.look();
  assert.ok(found.offline);
  assert.deepEqual(found.mods, ["a"]);
});

test("leaves the checkout alone", async () => {
  const s = await setup();
  await s.push({ "a/main.js": "one\nthree\n" }, "Better a");
  const index = readFileSync(join(s.at("repo"), ".git", "index"));
  const head = await git(["rev-parse", "HEAD"], s.at("repo"));
  await s.look();
  assert.deepEqual(readFileSync(join(s.at("repo"), ".git", "index")), index);
  assert.equal(await git(["rev-parse", "HEAD"], s.at("repo")), head);
  assert.equal(await git(["status", "--porcelain"], s.at("repo")), "");
});

test("splits long lists of files", () => {
  assert.deepEqual(batches([], 10), []);
  assert.deepEqual(batches(["aa", "bb", "cc"], 10), [["aa", "bb"], ["cc"]]);
  assert.deepEqual(batches(["longer than that", "b"], 10), [["longer than that"], ["b"]]);
});

test("a folder that is no checkout is an error",async () => {
  const s = await setup();
  await assert.rejects(check(git, s.at("mods"), s.at("mods")));
});
