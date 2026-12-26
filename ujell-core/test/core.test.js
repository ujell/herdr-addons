// What the other mods get.
import { test } from "node:test";
import { strict as assert } from "node:assert";
import { API, createCore, published } from "../core.js";

const session = { id: "root", model: { providerID: "openai", id: "gpt-6.1-sol" }, location: { directory: "/work" },
  time: { created: 5 }, tokens: { input: 1200, output: 300, cache: { read: 4100 } } };
const look = { jobs: [{ id: "j", kind: "subagent", status: "running", sessionID: "root", childSessionID: "kid", description: "Look around", agent: "explore" }],
  records: { t1: { records: { root: {} } }, "box/t1": { foreground: { argv: ["/opt/opencode"] } } },
  sessions: [session, { id: "kid", parentID: "root" }], active: { root: {} }, shells: { t1: true }, errors: { t1: { since: 1, error: null } } };
const agents = [{ address: "t1", app: "opencode" }, { address: "t2", app: "claude-code" }];

test("before the first look there is nothing, and nothing breaks", () => {
  const core = createCore();
  assert.equal(core.api, API);
  assert.equal(core.opencode.session("t1"), null);
  assert.equal(core.opencode.model("box/t1"), null);
  assert.equal(core.opencode.jobs(agents).size, 0);
  assert.equal(core.opencode.command(null), "opencode");
  for (const value of Object.values(published(core, agents))) assert.deepEqual(value, {});
});

test("tells each terminal's session, model and subagents", () => {
  const { opencode } = createCore();
  opencode.looks = new Map([[null, look]]);
  assert.equal(opencode.session("t1").id, "root");
  assert.equal(opencode.modelLabel(opencode.model("t1")), "GPT 6.1 Sol");
  assert.deepEqual(opencode.jobs(agents).get("t1").map((j) => [j.title, j.status]), [["Look around", "working"]]);
  assert.equal(opencode.session("box/t1"), null); // another machine's, not looked at
});

test("starts OpenCode with the command that works on each machine", () => {
  const { opencode } = createCore();
  opencode.binaries.set(null, "/home/user/.opencode/bin/opencode");
  opencode.looks = new Map([["box", look]]);
  assert.equal(opencode.command(null), "/home/user/.opencode/bin/opencode");
  assert.equal(opencode.commandOf("t1"), "/home/user/.opencode/bin/opencode");
  assert.equal(opencode.commandOf("box/t1"), "/opt/opencode");
  assert.equal(opencode.commandOf("box/t9"), "opencode");
  assert.equal(opencode.command("box"), "opencode");
});

test("shares by terminal what the office and quick answer read", () => {
  const core = createCore();
  core.opencode.looks = new Map([[null, look]]);
  assert.deepEqual(published(core, agents), {
    "opencode.subagents": { t1: [{ id: "j", title: "Look around", agent: "explore", status: "working", viewer: null }] },
    "opencode.models": { t1: "openai/gpt-6.1-sol" },
    "opencode.started": { t1: 5 },
    "opencode.tokens": { t1: 6000 },
    "opencode.shells": { t1: true },
    "opencode.errors": { t1: { since: 1, error: null } },
  });
});
