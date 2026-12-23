// The panel itself on real folders and real git, with stand-ins only for Herdr's modules.
import { after, before, test } from "node:test";
import { strict as assert } from "node:assert";
import { execFile, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const H = globalThis.H = { cwd: null, props: {}, opened: [] };
const element = () => new Proxy({ kids: [], calls: {} }, { get: (e, k, self) => {
  if (k === "kids" || k === "calls") return e[k];
  return (...a) => {
    if (k === "child") e.kids.push(a[0]);
    else if (k === "children") e.kids.push(...a[0]);
    else if (k === "when") { if (a[0]) a[1](self); }
    else e.calls[k] = a;
    return self;
  };
} });
const texts = (e) => (e?.kids ? e.kids.flatMap(texts) : [String(e)]);
class Editor { constructor(o) { this.o = o; } set_value(v) { this.o.value = v; } release() { this.released = true; } }
// In two parts, because `herdr-app check` leaves a type file, which node would run as a test,
// beside every script that has the name in it.
const UI = ["gp", "ui"].join("");
H[`${UI}-kit`] = { View: class {}, div: element, svg: element };
H[`${UI}-base`] = { v_flex: element, h_flex: element, Scrollbar: { vertical: element }, Editor: { new: element }, EditorState: { new: (o) => new Editor(o) },
  TextView: { markdown: (_id, text) => element().child(text) }, v_virtual_list: (_id, n, _h, _k, rows) => element().children(rows({ start: 0, end: n })) };
H.herdr = {
  spaces: () => [{ active: true, folder: H.cwd, machine: null }], panes: () => [], focused: () => null, props: () => H.props,
  theme: () => new Proxy({}, { get: (_t, k) => String(k) }), settings: () => ({ font_size: 12, font_family: "mono" }),
  window: () => ({ active: true, platform: process.platform === "win32" ? "windows" : "macos" }),
  exec: (command, args, { cwd } = {}) => new Promise((done, fail) => execFile(command, args, { cwd, maxBuffer: 1 << 24 }, (e, stdout, stderr) =>
    (e && typeof e.code !== "number" ? fail(e) : done({ code: e?.code ?? 0, stdout, stderr })))),
  readTextFile: async (path) => { try { return readFileSync(path, "utf8"); } catch (e) { if (e.code === "ENOENT") return null; throw e; } },
  watchFolder: () => Object.assign(new Promise(() => {}), { cancel() {} }),
};
registerHooks({
  resolve: (s, c, next) => (H[s] ? { url: `stub:${s}`, shortCircuit: true, format: "module" } : next(s, c)),
  load: (u, c, next) => (u.startsWith("stub:") ? { source: Object.keys(H[u.slice(5)]).map((k) => `export const ${k} = H["${u.slice(5)}"].${k};`).join(""), format: "module", shortCircuit: true } : next(u, c)),
});
const { default: Files } = await import("../main.js");

let root;
const put = (path, text) => { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), text); };
const git = (dir, ...args) => execFileSync("git", ["-c", "user.name=alice", "-c", "user.email=alice@example.com", "-c", "core.autocrlf=false", ...args], { cwd: join(root, dir), stdio: "pipe" });
const commit = (dir) => { git(dir, "add", "-A"); git(dir, "commit", "-qm", "x"); };

before(() => {
  root = mkdtempSync(join(tmpdir(), "files-git-"));
  put("work/shop/src/it's a file.js", "one\ntwo\n");
  put("work/shop/README.md", "# Shop\n");
  put("work/shop/old/gone.js", "bye\n");
  git("work/shop", "init", "-q", "-b", "main");
  commit("work/shop");
  put("work/shop/src/it's a file.js", "one\n2\nthree\n");
  put("work/shop/src/ünew.js", "new\n");
  rmSync(join(root, "work/shop/old"), { recursive: true });
  put("work/group/api/a.txt", "a\n");
  git("work/group/api", "init", "-q", "-b", "trunk");
  put("work/notes.md", "[api](group/api/a.txt)\n");
});
after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));

async function open(folder) {
  H.cwd = join(root, folder);
  const tasks = [];
  const cx = { spawn: (f) => { tasks.push(f(cx)); }, timer: { every() {} }, notify() {}, open_url: (u) => H.opened.push(u) };
  const panel = new Files();
  const settle = async () => {
    // The watch's task never ends: wait for the reading instead.
    for (let n = 0; n < 1000 && (panel.context.loading || panel.pending.size || (panel.file && panel.text === undefined)); n++) await new Promise((r) => setTimeout(r, 10));
  };
  panel.init({}, cx);
  await settle();
  return { panel, cx, settle, text: () => texts(panel.render(cx)) };
}

test("a folder above the repositories shows what changed in each", async () => {
  const { panel, cx, text } = await open("work");
  assert.deepEqual(panel.repos.map((r) => [r.dir, r.branch]), [["group/api", "trunk"], ["shop", "main"]]);
  assert.deepEqual([...panel.marks].map(([p, m]) => [p, m.letter]).sort(),
    [["group/api/a.txt", "A"], ["shop/old/gone.js", "D"], ["shop/src/it's a file.js", "M"], ["shop/src/ünew.js", "A"]]);
  const mark = panel.marks.get("shop/src/it's a file.js");
  assert.deepEqual([mark.add, mark.del], [2, 1]);
  assert.ok(text().includes("Changed 4"));
  panel.changedOnly = true;
  assert.ok(["shop", "group/api", "gone.js"].every((s) => text().includes(s)));
  panel.changedOnly = false;
  panel.render(cx);
});

test("folders open, and deleted files are still there", async () => {
  const { panel, cx, settle, text } = await open("work/shop");
  assert.ok(text().includes("old"));
  for (const path of ["src", "old"]) panel.toggle(path, cx);
  await settle();
  assert.ok(["it's a file.js", "ünew.js", "gone.js"].every((s) => text().includes(s)));
  panel.refresh(cx);
  await settle();
  assert.equal(panel.error, null);
  assert.ok(text().includes("gone.js"));
});

test("inside a repository only that folder's changes count", async () => {
  const { panel } = await open("work/shop/src");
  assert.deepEqual([...panel.marks.keys()].sort(), ["it's a file.js", "ünew.js"]);
});

test("a changed file opens as source or as its changes, and follows the disk", async () => {
  const { panel, cx, settle, text } = await open("work");
  const path = "shop/src/it's a file.js";
  panel.show(path, cx);
  await settle();
  assert.equal(panel.mode, "source");
  assert.equal(panel.code.o.value, "one\n2\nthree\n");
  panel.setMode("changes", cx);
  assert.deepEqual(panel.rows.map((r) => r.kind).join(""), "@ -++");
  assert.ok(text().includes("three"));
  const was = panel.text;
  put(`work/${path}`, "one\n2\nthree\nfour\n");
  panel.refresh(cx);
  await settle();
  assert.equal(panel.rows.at(-1).text, "four");
  assert.equal(panel.code.o.value, "one\n2\nthree\nfour\n");
  put(`work/${path}`, was);
});

test("deleted and new files show their changes", async () => {
  const { panel, cx, settle } = await open("work");
  panel.show("shop/old/gone.js", cx);
  await settle();
  assert.equal(panel.mode, "changes");
  assert.equal(panel.rows.at(-1).kind, "-");
  panel.show("group/api/a.txt", cx, "changes");
  await settle();
  assert.deepEqual(panel.rows, [{ kind: "+", number: 1, text: "a" }]);
});

test("Markdown opens formatted, or as source when set so, and its links open files", async () => {
  const { panel, cx, settle, text } = await open("work");
  panel.show("notes.md", cx);
  await settle();
  assert.equal(panel.mode, "formatted");
  assert.ok(text().includes("Formatted"));
  panel.follow("https://example.com/", cx);
  assert.deepEqual(H.opened, ["https://example.com/"]);
  panel.follow("group/api/a.txt", cx);
  await settle();
  assert.equal(panel.file, "group/api/a.txt");
  H.props = { markdown: "source" };
  panel.show("notes.md", cx);
  await settle();
  assert.equal(panel.mode, "source");
  H.props = {};
});

test("reading leaves the repository alone", async () => {
  const index = () => readFileSync(join(root, "work/shop/.git/index")).toString("base64");
  const old = index();
  const { panel, cx, settle } = await open("work");
  panel.show("shop/README.md", cx);
  await settle();
  assert.equal(index(), old);
});
