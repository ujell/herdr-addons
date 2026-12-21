import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isWindowsPath, joinPath, parseJsonc, serializeJsonc } from "../model.js";

const source = readFileSync(new URL("../main.js", import.meta.url), "utf8")
  .replace(/^import .*;\n/gm, "")
  .replace("export default class OpenCodeConfig extends View", "class OpenCodeConfig extends View");

function configView(configDir, files) {
  const ViewClass = new Function(
    "View", "readTextFile", "writeTextFile", "home", "isWindowsPath", "joinPath", "parseJsonc", "serializeJsonc",
    `${source}\nreturn OpenCodeConfig;`,
  )(
    class {},
    async (path) => files.get(path) ?? null,
    async (path, text, expected) => {
      assert.equal(files.get(path) ?? null, expected);
      files.set(path, text);
    },
    () => "/test-home", isWindowsPath, joinPath, parseJsonc, serializeJsonc,
  );
  return Object.assign(Object.create(ViewClass.prototype), {
    configDir, notes: {}, syncInputs() {}, async keepBackup() {},
  });
}

const context = { notify() {} };

test("saves JSONC in place on Windows and leaves its JSON sibling alone", async () => {
  const dir = "C:\\Dev Settings\\opencode";
  const json = joinPath(dir, "opencode.json");
  const jsonc = joinPath(dir, "opencode.jsonc");
  const plain = '{"agents":{"base":{"mode":"subagent"}}}';
  const files = new Map([
    [json, plain],
    [jsonc, '{\r\n  // keep this comment\r\n  "agents":{"coder":{"mode":"subagent"}},\r\n  "update":"disable",\r\n}\r\n'],
  ]);
  const view = configView(dir, files);
  await view.loadCfg();
  assert.equal(view.cfg.path, jsonc);
  assert.equal(view.cfg.both, true);
  view.cfg.value.agents.coder.mode = "primary";
  await view.saveCfg(context);
  assert.equal(files.get(json), plain);
  assert.match(files.get(jsonc), /\/\/ keep this comment\r\n/);
  assert.deepEqual(parseJsonc(files.get(jsonc)).value, {
    agents: { coder: { mode: "primary" } }, update: "disable",
  });

  view.configPreference = json;
  await view.loadCfg();
  view.cfg.value.agents.base.mode = "primary";
  await view.saveCfg(context);
  assert.equal(JSON.parse(files.get(json)).agents.base.mode, "primary");
});

test("does not save a draft into the other format when the target changes", async () => {
  const files = new Map();
  const view = configView("/config/opencode", files);
  await view.loadCfg();
  view.cfg.value.agents = { reviewer: { mode: "subagent" } };
  await view.saveCfg(context);
  const json = "/config/opencode/opencode.json";
  const jsonc = "/config/opencode/opencode.jsonc";
  const initial = files.get(json);
  assert.equal(JSON.parse(initial).agents.reviewer.mode, "subagent");
  view.cfg.value.agents.reviewer.mode = "primary";
  files.set(jsonc, "{ /* created outside the editor */ }");
  await view.saveCfg(context);
  assert.equal(files.get(json), initial);
  assert.equal(files.get(jsonc), "{ /* created outside the editor */ }");
  assert.equal(view.cfgDirty(), true);
  assert.match(view.notes["cfg-save"], /Reload/);
});
