import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import {
  addMod, bindKey, blockOf, hasFilesButton, hasToken, keepsOn, keyOf, pathTo, propsOf, readDecorations, readHost, readKey, readLocation, removeMod, setProps, statusOf,
  switchOff, turnOn, withFilesButton, withToken,
} from "../model.js";
import { EXTRAS, OCCASIONS } from "../../office-rooms/calendar.js";

const layout = () => ({
  id: "root", type: "row", children: [
    { id: "sidebar", type: "column", children: [
      { id: "spaces", type: "block", content: { mod: "spaces" } },
      { id: "sidebar-footer", type: "block", content: { mod: "sheet-side", props: { part: "foot" } }, size: { px: 32 } },
    ] },
    { id: "work", type: "column", children: [
      { id: "tabs", type: "block", content: { mod: "tabs" }, size: { px: 42 }, window_drag: true },
      { id: "body", type: "row", children: [{ id: "main", type: "block", content: { tab: "active" } }] },
      { id: "status", type: "block", content: { mod: "workspace-status" }, size: { px: 28 } },
    ] },
  ],
});
const ids = (node) => node.children.map((c) => c.id);
const at = (tree, id) => pathTo(tree, (n) => n.id === id)?.at(-1);

test("adds each mod where it belongs", () => {
  const tree = layout();
  for (const mod of ["spaces-agents", "office-rooms", "gitea", "mod-updates", "remote-clients", "mod-settings"]) {
    assert.equal(addMod(tree, mod), null, mod);
  }
  assert.equal(at(tree, "spaces").content.mod, "spaces-agents");
  assert.deepEqual(ids(at(tree, "work")), ["tabs-row", "office-rooms", "body", "status-row"]);
  assert.deepEqual(ids(at(tree, "tabs-row")), ["tabs", "mod-settings", "mod-updates", "gitea-toggle"]);
  assert.deepEqual(at(tree, "tabs-row").size, { px: 42 });
  assert.equal(at(tree, "tabs").size, undefined);
  assert.equal(at(tree, "tabs").window_drag, true);
  assert.deepEqual(ids(at(tree, "status-row")), ["status", "remote-clients"]);
  assert.deepEqual(propsOf(tree, "remote-clients"), { border: true });
});

test("tab shortcuts take the tab bar's place, and other mods still go by it", () => {
  const tree = layout();
  assert.equal(addMod(tree, "tab-shortcuts"), null);
  assert.deepEqual(at(tree, "tabs"), { ...at(layout(), "tabs"), content: { mod: "tab-shortcuts" } });
  assert.equal(statusOf("tab-shortcuts", { installed: new Set(["tab-shortcuts"]), tree, token: false }).state, "ready");
  assert.equal(addMod(tree, "gitea"), null);
  assert.deepEqual(ids(at(tree, "tabs-row")), ["tabs", "gitea-toggle"]);
  removeMod(tree, "gitea");
  removeMod(tree, "tab-shortcuts");
  assert.deepEqual(tree, layout());
  assert.match(addMod({ id: "root", type: "block", content: { mod: "sheet-tabs" } }, "tab-shortcuts"), /no tab bar to replace/);
});

test("files with git take the Files panel's place, and keep its id for the tab bar's button", () => {
  const files = { id: "files", type: "block", content: { mod: "files", props: { bare: true } } };
  const panels = () => ({ id: "root", type: "stack", children: [structuredClone(files), { id: "changes", type: "block", content: { mod: "changes" } }] });
  const tree = panels();
  assert.equal(addMod(tree, "files-git"), null);
  assert.deepEqual(at(tree, "files"), { ...files, content: { mod: "files-git", props: { bare: true } } });
  setProps(tree, "files-git", { markdown: "source" });
  assert.deepEqual(propsOf(tree, "files-git"), { bare: true, markdown: "source" });
  setProps(tree, "files-git", { markdown: null });
  assert.equal(removeMod(tree, "files-git"), null);
  assert.deepEqual(tree, panels());
  assert.match(addMod(layout(), "files-git"), /no Files panel to replace/);
});

test("the Files button comes and goes, and other panels stay", () => {
  assert.deepEqual(withFilesButton(["changes", "search"], true), ["files", "changes", "search"]);
  assert.deepEqual(withFilesButton(["files", "changes", "search"], false), ["changes", "search"]);
  assert.deepEqual(withFilesButton(undefined, false), ["changes"]);
  assert.deepEqual([undefined, ["changes"], ["files"]].map(hasFilesButton), [true, false, true]);
});

test("quick answer goes under the terminals, and takes its open terminal with it", () => {
  const tree = layout();
  assert.equal(addMod(tree, "quick-answer"), null);
  assert.deepEqual(ids(at(tree, "work")), ["tabs", "body", "quick-answer", "status"]);
  setProps(tree, "quick-answer", { height: 480 });
  at(tree, "work").children.splice(3, 0, { id: "quick-answer-terminal", type: "block", content: { terminal: "t1" } });
  const kept = removeMod(tree, "quick-answer");
  assert.deepEqual(tree, layout());
  assert.equal(addMod(tree, "quick-answer", kept), null);
  assert.deepEqual(ids(at(tree, "work")), ["tabs", "body", "quick-answer", "status"]);
  assert.deepEqual(propsOf(tree, "quick-answer"), { height: 480 });
  assert.match(addMod({ id: "root", type: "block", content: { mod: "win98" } }, "quick-answer"), /This layout has no/);
});

test("where was I goes under the spaces, whichever panel shows them", () => {
  for (const content of [{ mod: "spaces" }, { mod: "spaces-agents" }, { mod: "sheet-side", props: { part: "spaces" } }]) {
    const tree = layout();
    at(tree, "spaces").content = content;
    const before = JSON.stringify(tree);
    assert.equal(addMod(tree, "where-was-i"), null);
    assert.deepEqual(ids(at(tree, "sidebar")), ["spaces", "where-was-i", "sidebar-footer"]);
    setProps(tree, "where-was-i", { days: 30 });
    const kept = removeMod(tree, "where-was-i");
    assert.equal(JSON.stringify(tree), before);
    addMod(tree, "where-was-i", kept);
    assert.deepEqual(propsOf(tree, "where-was-i"), { days: 30 });
  }
  assert.match(addMod({ id: "root", type: "block", content: { mod: "win98" } }, "where-was-i"), /This layout has no/);
});

test("a mod that needs ujell core brings it along, and holds on to it", () => {
  const tree = layout(), both = new Set(["where-was-i", "ujell-core"]);
  const status = (installed) => statusOf("where-was-i", { installed, tree, token: false });
  assert.match(turnOn(tree, "where-was-i", new Set(["where-was-i"])), /install that first/);
  assert.deepEqual(tree, layout());
  assert.equal(turnOn(tree, "where-was-i", both), null);
  assert.deepEqual(ids(at(tree, "tabs-row")), ["tabs", "ujell-core"]);
  assert.equal(status(both).state, "ready");
  assert.match(keepsOn(tree, "ujell-core"), /Where was I\? can't work without it/);
  assert.equal(keepsOn(tree, "where-was-i"), null);
  // Taken out by hand.
  removeMod(tree, "ujell-core");
  assert.deepEqual(status(both), { state: "setup", text: "Needs ujell core" });
  removeMod(tree, "where-was-i");
  assert.equal(keepsOn(tree, "ujell-core"), null);
  assert.deepEqual(tree, layout());
});

test("a mod that only gains from ujell core works without it", () => {
  for (const mod of ["spaces-agents", "quick-answer", "office-rooms"]) {
    const alone = layout(), installed = new Set([mod]);
    assert.equal(turnOn(alone, mod, installed), null);
    assert.equal(blockOf(alone, "ujell-core"), null);
    assert.deepEqual(statusOf(mod, { installed, tree: alone, token: false }), { state: "ready", text: "Ready; ujell core adds more" });
    const tree = layout();
    installed.add("ujell-core");
    assert.equal(turnOn(tree, mod, installed), null);
    assert.ok(blockOf(tree, "ujell-core"));
    assert.equal(statusOf(mod, { installed, tree, token: false }).text, "Ready");
    assert.equal(keepsOn(tree, "ujell-core"), null);
  }
});

test("ujell core goes anywhere when there is no tab bar", () => {
  const tree = { id: "root", type: "column", children: [{ id: "main", type: "block", content: { tab: "active" } }] };
  assert.equal(addMod(tree, "ujell-core"), null);
  assert.deepEqual(ids(tree), ["main", "ujell-core"]);
});

test("adding twice changes nothing", () => {
  const tree = layout();
  addMod(tree, "gitea");
  const once = JSON.stringify(tree);
  addMod(tree, "gitea");
  assert.equal(JSON.stringify(tree), once);
});

test("taking every mod out again leaves the layout as it was", () => {
  const tree = layout(), mods = ["spaces-agents", "office-rooms", "gitea", "mod-updates", "remote-clients"];
  mods.forEach((m) => addMod(tree, m));
  mods.forEach((m) => removeMod(tree, m));
  assert.deepEqual(tree, layout());
});

test("a mod comes back with its settings", () => {
  const tree = layout();
  addMod(tree, "gitea");
  setProps(tree, "gitea", { hosts: ["gitea.example.com"] });
  const kept = removeMod(tree, "gitea");
  assert.equal(blockOf(tree, "gitea"), null);
  addMod(tree, "gitea", kept);
  assert.deepEqual(propsOf(tree, "gitea"), { role: "toggle", hosts: ["gitea.example.com"] });
});

test("a mod comes back to its old place", () => {
  const tree = layout(), mods = ["spaces-agents", "office-rooms", "gitea", "mod-updates", "remote-clients", "mod-settings"];
  mods.forEach((m) => addMod(tree, m));
  const before = JSON.stringify(tree);
  for (const mod of mods) {
    addMod(tree, mod, removeMod(tree, mod));
    assert.equal(JSON.stringify(tree), before, mod);
  }
  // Its old neighbor is gone: it goes where a new one would.
  const was = removeMod(tree, "gitea");
  removeMod(tree, "mod-updates");
  assert.equal(addMod(tree, "gitea", was), null);
  assert.deepEqual(ids(at(tree, "tabs-row")), ["tabs", "gitea-toggle", "mod-settings"]);
});

test("without a status bar,remote clients goes above the sidebar's footer", () => {
  const tree = layout();
  tree.children[1].children.pop();
  assert.equal(addMod(tree, "remote-clients"), null);
  assert.deepEqual(ids(at(tree, "sidebar")), ["spaces", "remote-clients", "sidebar-footer"]);
});

test("says what a layout lacks, and leaves it alone", () => {
  const tree = { id: "root", type: "block", content: { mod: "win98" } };
  for (const mod of ["spaces-agents", "office-rooms", "gitea", "remote-clients"]) assert.match(addMod(tree, mod), /This layout has no/);
  assert.deepEqual(tree, { id: "root", type: "block", content: { mod: "win98" } });
});

test("empty props go, unknown ones stay", () => {
  const tree = layout();
  addMod(tree, "office-rooms");
  setProps(tree, "office-rooms", { location: { lat: 1, lon: 2 }, demo: { only: true }, sky: "day" });
  setProps(tree, "office-rooms", { location: undefined, sky: null });
  assert.deepEqual(propsOf(tree, "office-rooms"), { demo: { only: true } });
  setProps(tree, "office-rooms", { demo: {} });
  assert.deepEqual(blockOf(tree, "office-rooms").content, { mod: "office-rooms" });
  setProps(tree, "office-rooms", { border: false });
  assert.deepEqual(propsOf(tree, "office-rooms"), { border: false });
  assert.match(setProps(tree, "gitea", { hosts: ["a"] }), /Turn the mod on/);
});

test("reads hosts, pasted addresses included", () => {
  assert.equal(readHost(" https://Gitea.example.com/team/project "), "gitea.example.com");
  assert.equal(readHost("ssh://git@gitea.example.com:2222/a/b.git"), "gitea.example.com:2222");
  assert.equal(readHost("gitea.example.com:8443"), "gitea.example.com:8443");
  for (const bad of ["", "not a host", "-x", "https://"]) assert.equal(readHost(bad), null, bad);
});

test("reads locations", () => {
  assert.deepEqual(readLocation("48,1", " 11.6 "), { location: { lat: 48.1, lon: 11.6 } });
  assert.deepEqual(readLocation("", ""), { location: undefined });
  assert.ok(readLocation("48", "").error);
  assert.ok(readLocation("91", "0").error);
  assert.ok(readLocation("0", "abc").error);
});

test("sets only the token's line", () => {
  assert.equal(withToken(null, "abc"), "export GITEA_TOKEN=abc\n");
  assert.equal(withToken("export OTHER=1", "abc"), "export OTHER=1\nexport GITEA_TOKEN=abc\n");
  assert.equal(withToken("A=1\nGITEA_TOKEN='old'\nB=2\n", "new"), "A=1\nexport GITEA_TOKEN=new\nB=2\n");
  assert.equal(withToken("A=1\r\nGITEA_TOKEN=old\r\nB=2\r\n", "new"), "A=1\r\nexport GITEA_TOKEN=new\r\nB=2\r\n");
  for (const bad of ["", "a b", "a\nEVIL=1", "$(x)", "a'b"]) assert.equal(withToken("", bad), null, bad);
  assert.equal(hasToken("export GITEA_TOKEN=abc\n"), true);
  assert.equal(hasToken("export GITEA_TOKEN=\nA=1\n"), false);
  assert.equal(hasToken("GITEA_TOKEN=\"\"\n"), false);
  assert.equal(hasToken(null), false);
});

test("finds the festive days in the office's calendar", () => {
  const text = readFileSync(new URL("../../office-rooms/calendar.js", import.meta.url), "utf8");
  assert.deepEqual(readDecorations(text), { days: OCCASIONS, extras: EXTRAS });
  for (const old of [null, "", "export const OCCASIONS = [[broken];", "export const OCCASIONS = [1, [\"a\"]];"]) {
    assert.deepEqual(readDecorations(old), { days: [], extras: [] }, String(old));
  }
});

test("switches decorations off and on", () => {
  assert.deepEqual(switchOff(undefined, ["easter"], false), ["easter"]);
  assert.deepEqual(switchOff(["easter", "friday"], ["easter"], true), ["friday"]);
  assert.deepEqual(switchOff(["easter", "friday"], ["easter", "pride"], false), ["friday", "easter", "pride"]);
  assert.deepEqual(switchOff("nonsense", ["easter"], true), []);
});

test("reads keys the way keys.json writes them", () => {
  assert.equal(readKey("Shift+Ctrl+I"), "ctrl-shift-i");
  assert.equal(readKey("cmd alt o"), "alt-cmd-o");
  assert.equal(readKey("super-,"), "cmd-,");
  assert.equal(readKey("ctrl--"), "ctrl--");
  assert.equal(readKey("f5"), "f5");
  for (const bad of ["", "i", "shift-i", "ctrl", "foo-i", "ctrl-shift"]) assert.equal(readKey(bad), null, bad);
});

test("binds, moves and unbinds a key", () => {
  const keys = { global: { "cmd-t": "tab.new" } };
  assert.equal(bindKey(keys, "global", "mod.open:x", "cmd-alt-o"), null);
  assert.equal(keyOf(keys, "global", "mod.open:x"), "alt-cmd-o");
  assert.equal(bindKey(keys, "global", "mod.open:x", "f9"), null);
  assert.deepEqual(keys, { global: { "cmd-t": "tab.new", f9: "mod.open:x" } });
  assert.match(bindKey(keys, "layout:mine", "layout.toggle:office-rooms", "cmd-t"), /already runs tab.new/);
  assert.equal(bindKey(keys, "layout:mine", "layout.toggle:office-rooms", "ctrl-shift-i"), null);
  assert.equal(bindKey(keys, "layout:mine", "layout.toggle:office-rooms", ""), null);
  assert.deepEqual(keys, { global: { "cmd-t": "tab.new", f9: "mod.open:x" } });
});

test("tells what each mod needs", () => {
  const tree = layout(), installed = new Set(["gitea", "mod-updates", "opencode-config"]);
  const state = (mod, token = false) => statusOf(mod, { installed, tree, token }).state;
  assert.equal(state("office-rooms"), "missing");
  assert.equal(state("gitea"), "off");
  assert.equal(state("opencode-config"), "ready");
  addMod(tree, "gitea");
  assert.equal(state("gitea", true), "setup");
  setProps(tree, "gitea", { hosts: ["gitea.example.com"] });
  assert.equal(state("gitea"), "setup");
  assert.equal(state("gitea", true), "ready");
});
