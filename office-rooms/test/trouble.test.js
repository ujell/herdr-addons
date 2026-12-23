// What agents do when their model gives an error.
import { test } from "node:test";
import { strict as assert } from "node:assert";
import { HOLD_MS, SCRATCH_MS, SHOCK_MS, SLUMP_MS, Troubles } from "../trouble.js";

const agent = (status, since, more = {}) => ({ address: "t1", app: "opencode", status, since, ...more });
const failed = (kind, since, at = 5) => ({ t1: { since, error: { kind, message: "No", at } } });
const desk = () => "desk", away = () => null, coming = () => "coming";
const START = 1000;

test("waits at the desk for how the turn ended, acts it out, then leaves under the cloud", () => {
  const t = new Troubles();
  t.look([agent("working", 1)], {}, desk, START);
  const idle = agent("idle", 2);
  assert.equal(t.look([idle], {}, desk, START), HOLD_MS);
  assert.equal(t.stays(idle, START + 100), true);
  assert.equal(t.look([idle], failed("error", 2), desk, START + 200), SHOCK_MS);
  assert.equal(t.pose(idle, START + 300), "shock");
  assert.equal(t.pose(idle, START + 200 + SHOCK_MS), "scratch");
  assert.equal(t.stays(idle, START + 200 + SHOCK_MS), true);
  assert.equal(t.stays(idle, START + 200 + SHOCK_MS + SCRATCH_MS), false);
  assert.equal(t.error(idle).message, "No");
});

test("a turn that failed on the way to the desk is acted out on arrival", () => {
  const t = new Troubles(), idle = agent("idle", 2);
  t.look([agent("working", 1)], {}, coming, START);
  t.look([idle], failed("limit", 2), coming, START + 100);
  assert.equal(t.stays(idle, START + 9000), true);
  assert.equal(t.look([idle], failed("limit", 2), desk, START + 9000), SLUMP_MS);
  assert.equal(t.pose(idle, START + 9000), "slump");
  assert.equal(t.stays(idle, START + 9000 + SLUMP_MS), false);
});

test("a turn that went well, or whose end nobody tells, lets them go", () => {
  const t = new Troubles(), idle = agent("idle", 2);
  t.look([agent("working", 1)], {}, desk, START);
  t.look([idle], { t1: { since: 2, error: null } }, desk, START);
  assert.equal(t.stays(idle, START), false);
  t.look([agent("working", 3)], {}, desk, START);
  t.look([agent("idle", 4)], {}, desk, START);
  assert.equal(t.stays(agent("idle", 4), START + HOLD_MS), false);
  // Without the spaces mod, and for other programs, nobody waits.
  for (const [a, found] of [[agent("idle", 2), undefined], [agent("idle", 2, { app: "codex" }), {}]]) {
    const u = new Troubles();
    u.look([{ ...a, status: "working" }], found, desk, START);
    u.look([a], found, desk, START);
    assert.equal(u.stays(a, START), false);
  }
});

test("an error from before the office opened, or seen from the sofa, is only a cloud", () => {
  const t = new Troubles(), idle = agent("idle", 2);
  assert.equal(t.look([idle], failed("limit", 2), away, START), null);
  assert.equal(t.stays(idle, START), false);
  assert.equal(t.error(idle).kind, "limit");
});

test("looking at a done agent doesn't act it out again; working clears it", () => {
  const t = new Troubles();
  t.look([agent("working", 1)], {}, desk, START);
  t.look([agent("done", 2)], failed("error", 2), desk, START);
  const later = START + 60000, idle = agent("idle", 3);
  t.look([idle], failed("error", 2), desk, later); // Not told about the new state yet.
  assert.equal(t.error(idle).kind, "error");
  t.look([idle], failed("error", 3), desk, later);
  assert.equal(t.stays(idle, later), false);
  t.look([agent("working", 4)], {}, desk, later);
  assert.equal(t.error(agent("idle", 5)), null);
  t.look([agent("idle", 5)], failed("error", 5, 9), desk, later);
  assert.equal(t.pose(agent("idle", 5), later), "shock");
});
