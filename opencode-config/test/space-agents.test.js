import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseJsonc, serializeJsonc, spaceAncestors, isWindowsPath, joinPath, updateAgentMarkdown } from "../model.js";
import { splitFrontmatter, parseFrontmatter } from "../agent.js";

test("space ancestors are ordered and reject unsupported paths", () => {
  assert.deepEqual(spaceAncestors("/home/user/work/../project/"), ["/", "/home", "/home/user", "/home/user/project"]);
  assert.deepEqual(spaceAncestors("C:/src/../My Project/sub"), ["C:\\", "C:\\My Project", "C:\\My Project\\sub"]);
  assert.deepEqual(spaceAncestors("\\\\server\\share\\src\\..\\project"), ["\\\\server\\share\\", "\\\\server\\share\\project"]);
  assert.deepEqual(spaceAncestors("C:project"), []);
  assert.deepEqual(spaceAncestors("relative"), []);
});

test("editing a markdown agent preserves unrelated frontmatter and line endings", () => {
  const raw = "---\r\ndescription: Old\r\n# keep\r\ncustom:\r\n  nested: true\r\n---\r\n\r\nOld body";
  const text = updateAgentMarkdown(raw, { description: "New", model: "test/model" }, "New body");
  assert.equal(text, "---\r\ndescription: \"New\"\r\n# keep\r\ncustom:\r\n  nested: true\r\nmodel: \"test/model\"\r\n---\r\n\r\nNew body");
  assert.throws(() => updateAgentMarkdown("---\ndescription: |\n  words\n---\n\nBody", { description: "new" }), /not a simple scalar/);
});

test("space discovery loads project config and agent files from that machine", async () => {
  const source = readFileSync(new URL("../main.js", import.meta.url), "utf8")
    .replace(/^import .*;\n/gm, "")
    .replace("export default class OpenCodeConfig extends View", "class OpenCodeConfig extends View");
  const files = {
    "C:\\project\\opencode.jsonc": '{"agents":{"review":{"description":"Review work",}},}',
    "C:\\project\\.opencode\\agents\\coder.md": "---\r\ndescription: Code\r\n---\r\n\r\nDo the work.",
  };
  const calls = [];
  const read = async (path, opts) => { calls.push(opts.on); return files[path] ?? null; };
  const listMarkdown = async (folders, opts, recursive) => {
    calls.push(opts.on);
    assert.ok(recursive);
    assert.ok(folders.includes("C:\\project\\.opencode\\agents"));
    return ["C:\\project\\.opencode\\agents\\coder.md"];
  };
  const ViewClass = new Function(
    "View", "spaces", "panes", "focused", "readTextFile", "listMarkdown", "spaceAncestors", "isWindowsPath", "joinPath", "parseJsonc", "splitFrontmatter", "parseFrontmatter",
    `${source}\nreturn OpenCodeConfig;`,
  )(
    class {}, () => [{ id: "s", active: true, name: "Work", machine: "remote", tabs: [{ id: "t", active: true }] }],
    () => [{ tab: "t", cwd: "C:\\project", focused: true }], () => null, read, listMarkdown,
    spaceAncestors, isWindowsPath, joinPath, parseJsonc, splitFrontmatter, parseFrontmatter,
  );
  const v = Object.create(ViewClass.prototype);
  Object.assign(v, { spaceAgentLoading: false, spaceAgentContext: null, spaceAgents: [], spaceAgentSel: null, notes: {} });
  assert.equal(await v.loadSpaceAgents(), true);
  assert.deepEqual(v.spaceAgents.map((a) => a.name), ["review", "coder"]);
  assert.equal(v.spaceAgents[1].body, "Do the work.");
  assert.ok(calls.every((on) => on === "remote"));
  assert.equal(await v.loadSpaceAgents(), false);
});

test("space save updates only the selected definition and refuses stale files", async () => {
  const source = readFileSync(new URL("../main.js", import.meta.url), "utf8")
    .replace(/^import .*;\n/gm, "")
    .replace("export default class OpenCodeConfig extends View", "class OpenCodeConfig extends View");
  let disk = '{"agents":{"coder":{"model":"old","extra":true},"reviewer":{"model":"keep"}},"other":{"keep":true}}';
  let writes = 0;
  const ViewClass = new Function("View", "readTextFile", "writeTextFile", "parseJsonc", "serializeJsonc", "updateAgentMarkdown",
    `${source}\nreturn OpenCodeConfig;`)(
    class {}, async () => disk, async (_path, text, expected) => {
      assert.equal(disk, expected);
      disk = text;
      writes++;
    }, parseJsonc, serializeJsonc, updateAgentMarkdown,
  );
  const v = Object.create(ViewClass.prototype);
  const context = { id: "s", cwd: "/project", machine: null };
  Object.assign(v, {
    spaceAgentContext: context, activeSpaceContext: () => context, notes: {},
    syncInputs() {}, async loadSpaceAgents() {}, async keepBackup() {},
    spaceDraft: {
      id: "one", path: "/project/opencode.json", name: "coder", source: "agents", raw: disk,
      value: { model: "new", extra: true }, originalValue: '{"model":"old","extra":true}',
      body: "", originalBody: "", systemKey: "system", context: JSON.stringify(context),
    },
  });
  await v.saveSpaceEdit({ notify() {} });
  assert.equal(writes, 1);
  const result = JSON.parse(disk);
  assert.equal(result.agents.coder.model, "new");
  assert.equal(result.agents.coder.extra, true);
  assert.equal(result.agents.reviewer.model, "keep");
  assert.equal(result.other.keep, true);
  v.spaceDraft = { path: "/project/opencode.json", name: "coder", source: "agents", raw: '{"agents":{"coder":{}}}', value: {}, originalValue: "{}", body: "", systemKey: "system", context: JSON.stringify(context) };
  await v.saveSpaceEdit({ notify() {} });
  assert.equal(writes, 1);
  assert.ok(v.spaceDraft);
  assert.match(v.notes["space-edit"], /changed on disk/);
});
