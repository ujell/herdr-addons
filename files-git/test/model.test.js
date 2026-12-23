import { test } from "node:test";
import { strict as assert } from "node:assert";
import { addCounts, diffRows, forReading, linkTarget, modesOf, newRows, parseStatus, summarize, withDeleted } from "../model.js";

const HASH = "0".repeat(40);
const one = (xy, path) => `1 ${xy} N... 100644 100644 100644 ${HASH} ${HASH} ${path}`;
const status = (...lines) => [`# branch.oid ${HASH}`, "# branch.head main", ...lines, ""].join("\0");

test("reads git's status, with names as they are", () => {
  const repo = parseStatus(status("# branch.upstream origin/main", "# branch.ab +2 -1", one(".M", "a b.txt"), one("A.", "new.js"), one(".D", "gone.js"),
    `u UU N... 100644 100644 100644 100644 ${HASH} ${HASH} ${HASH} both sides.md`, "? ü/fresh file"));
  assert.deepEqual([repo.branch, repo.ahead, repo.behind, repo.initial], ["main", 2, 1, false]);
  assert.deepEqual(repo.files.map((f) => [f.path, f.letter, f.fresh]),
    [["a b.txt", "M", false], ["new.js", "A", false], ["gone.js", "D", false], ["both sides.md", "U", false], ["ü/fresh file", "A", true]]);
});

test("paths are from the folder shown, also inside a repository and for one below it", () => {
  assert.deepEqual(parseStatus(status(one(".M", "app/src/a.js"), "? other/b"), "", "app/").files.map((f) => f.path), ["src/a.js"]);
  assert.deepEqual(parseStatus(status(one(".M", "src/a.js")), "shop").files.map((f) => [f.path, f.local]), [["shop/src/a.js", "src/a.js"]]);
});

test("a repository git doesn't track is one of its own, not a new file", () => {
  const repo = parseStatus(status("? tools/helper/", "? a"), "shop");
  assert.deepEqual(repo.nested, ["shop/tools/helper"]);
  assert.deepEqual(repo.files.map((f) => f.path), ["shop/a"]);
});

test("a repository without a commit", () => {
  const repo = parseStatus("# branch.oid (initial)\0# branch.head main\0? a\0");
  assert.equal(repo.initial, true);
  assert.equal(repo.files.length, 1);
});

test("counts lines, also from inside a repository, and leaves binaries at none", () => {
  const repo = parseStatus(status(one(".M", "app/a.js"), one(".M", "app/x.png")), "", "app/");
  addCounts(repo, "3\t1\tapp/a.js\0-\t-\tapp/x.png\0");
  assert.deepEqual(repo.files.map((f) => [f.add, f.del]), [[3, 1], [0, 0]]);
});

test("a folder counts what is in it, and is new only when all of that is", () => {
  const { marks, folders } = summarize([parseStatus(status("? new/a", "? new/deep/b", "? old/c", one(".D", "old/d")))]);
  assert.equal(marks.get("old/d").letter, "D");
  assert.deepEqual(folders.get("new"), { count: 2, letter: "A" });
  assert.deepEqual(folders.get("new/deep"), { count: 1, letter: "A" });
  assert.deepEqual(folders.get("old"), { count: 2, letter: "M" });
});

test("deleted files stay in the tree, with their folder", () => {
  const { marks } = summarize([parseStatus(status(one(".D", "b.js"), one(".D", "lib/x/y.js"), one(".D", "src/z.js")))]);
  const top = withDeleted([{ name: "src", dir: true }, { name: "c.js", dir: false }], "", marks);
  assert.deepEqual(top.map((e) => [e.name, e.dir, Boolean(e.gone)]), [["lib", true, true], ["src", true, false], ["b.js", false, true], ["c.js", false, false]]);
  assert.deepEqual(withDeleted([], "lib/x", marks), [{ name: "y.js", dir: false, gone: true }]);
  assert.deepEqual(withDeleted([], "li", marks), []);
});

test("which ways a file can be looked at", () => {
  const mark = { letter: "M" };
  assert.deepEqual(modesOf({ path: "a.md", mark, text: "x" }), ["formatted", "source", "changes"]);
  assert.deepEqual(modesOf({ path: "a.md", mark: null, text: "x" }, true), ["source", "formatted"]);
  assert.deepEqual(modesOf({ path: "a.js", mark: null, text: "x" }), ["source"]);
  assert.deepEqual(modesOf({ path: "a.md", mark: { letter: "D" }, text: null }), ["changes"]);
});

test("settings at the top of a Markdown file are shown as code", () => {
  assert.equal(forReading("---\ntitle: Hi\n---\n# Hello"), "```yaml\ntitle: Hi\n```\n\n# Hello");
  for (const text of ["# Hello\n---\na: b\n---\n", "---\nJust a line\n---\n", "plain"]) assert.equal(forReading(text), text);
});

test("where links go", () => {
  assert.deepEqual(linkTarget("docs/a.md", "../src/my%20file.js#L3"), { path: "src/my file.js" });
  assert.deepEqual(linkTarget("docs/a.md", "b.md"), { path: "docs/b.md" });
  assert.deepEqual(linkTarget("docs/a.md", "/b.md"), { path: "b.md" });
  assert.deepEqual(linkTarget("a.md", "https://example.com/x"), { url: "https://example.com/x" });
  for (const link of ["#part", "../out.md", "file:///etc/hosts", "javascript:x", "//example.com/x"]) assert.equal(linkTarget("a.md", link), null, link);
});

test("numbers the lines of a diff", () => {
  const rows = diffRows("diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -4,2 +4,3 @@ f()\n one\n-two\n+\ttwo\r\n+three\n\\ No newline at end of file\n");
  assert.deepEqual(rows.map((r) => [r.kind, r.number, r.text]), [["@", undefined, "@@ -4,2 +4,3 @@ f()"], [" ", 4, "one"], ["-", 5, "two"], ["+", 5, "    two"], ["+", 6, "three"],
    ["", undefined, "\\ No newline at end of file"]]);
  assert.equal(diffRows("Binary files a/x and b/x differ\n")[0].text, "Binary file changed");
  assert.equal(diffRows("")[0].text, "No text changes");
});

test("a new file is all additions, up to a limit", () => {
  assert.deepEqual(newRows("a\n\nb\n").map((r) => [r.number, r.text]), [[1, "a"], [2, " "], [3, "b"]]);
  assert.equal(newRows("x\n".repeat(2000)).length, 1501);
  assert.equal(newRows("").length, 1);
});
