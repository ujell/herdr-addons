// Each mod installs on its own, so this mod carries its own copy of the OpenCode
// helpers. agents-opencode's tests cover them; this keeps the copy the same.
import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";

test("opencode.js matches agents-opencode's", () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
  assert.equal(read("../opencode.js"), read("../../agents-opencode/opencode.js"),
    "copy agents-opencode/opencode.js over spaces-agents/opencode.js");
});
