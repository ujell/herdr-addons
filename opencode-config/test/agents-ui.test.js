import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isValidAgentName } from "../agent.js";

// Exercise the view's state transitions without requiring the Herdr runtime.
const source = readFileSync(new URL("../main.js", import.meta.url), "utf8")
  .replace(/^import .*;\n/gm, "")
  .replace("export default class OpenCodeConfig extends View", "class OpenCodeConfig extends View");
const ViewClass = new Function("View", "isValidAgentName", `${source}\nreturn OpenCodeConfig;`)(class {}, isValidAgentName);

function view(agents = {}) {
  const instance = Object.create(ViewClass.prototype);
  instance.cfg = { value: { agents }, error: null };
  instance.inlineAgentSel = null;
  instance.notes = {};
  instance.syncInputs = () => {};
  return instance;
}

const cx = { notify() {} };

test("inline agent edits preserve unrelated fields", () => {
  const v = view({ coder: { model: "old/model", system: "old", extra: { enabled: true } } });
  v.applyEdit(["inline-agent", "coder", "model"], "new/model", cx);
  v.applyEdit(["inline-agent", "coder", "system"], "New instructions\nSecond line", cx);
  assert.deepEqual(v.cfg.value.agents.coder, {
    model: "new/model", system: "New instructions\nSecond line", extra: { enabled: true },
  });
  v.applyEdit(["inline-agent", "coder", "model"], "", cx);
  assert.equal("model" in v.cfg.value.agents.coder, false);
});

test("inline permission changes retain rule order and extra fields", () => {
  const v = view({ coder: { permissions: [{ action: "edit", resource: "*", effect: "deny", extra: 1 }] } });
  v.editInlinePermission("coder", "add", 0, cx);
  v.applyEdit(["inline-perm", "coder", "1", "action"], "shell", cx);
  v.editInlinePermission("coder", "up", 1, cx);
  assert.equal(v.cfg.value.agents.coder.permissions[0].action, "shell");
  assert.equal(v.cfg.value.agents.coder.permissions[1].extra, 1);
  v.editInlinePermission("coder", "remove", 0, cx);
  assert.equal(v.cfg.value.agents.coder.permissions.length, 1);
});

test("adding agents rejects duplicates and malformed existing sections", () => {
  const v = view({ coder: { description: "keep" } });
  v.newInlineAgent = { value: () => "coder", set_value() {} };
  v.addInlineAgent(cx);
  assert.equal(v.cfg.value.agents.coder.description, "keep");
  assert.match(v.notes["inline-agents"], /already exists/);
  v.cfg.value.agents = "invalid";
  v.newInlineAgent.value = () => "reviewer";
  v.addInlineAgent(cx);
  assert.equal(v.cfg.value.agents, "invalid");
});
