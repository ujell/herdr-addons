// node --test test/ — pure-logic tests for model.js and agent.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseJsonc,
  serializeJsonc,
  getPath,
  setPath,
  deletePath,
  renameKey,
  parseNumberText,
  parseListText,
  showValue,
  refKind,
  suggestEnvName,
  agentTemplate,
} from "../model.js";
import { splitFrontmatter, parseFrontmatter, serializeFrontmatter, serializeAgentFile, isValidAgentName, setPermissionRows, permissionRows, setFrontmatterField, frontmatterValue } from "../agent.js";

// ------------------------------------------------------------------ JSONC

test("parseJsonc: values, comments keyed by path", () => {
  const text = `// top comment
{
  // about theme
  "theme": "dark", // trailing note
  "list": [1, 2],
  "nested": { "deep": true }
}`;
  const { value, comments, dropped } = parseJsonc(text);
  assert.equal(value.theme, "dark");
  assert.deepEqual(value.list, [1, 2]);
  assert.equal(value.nested.deep, true);
  assert.equal(dropped, 0);
  assert.ok(comments.has(JSON.stringify(["theme"])), "theme has a comment");
  assert.match(comments.get(JSON.stringify(["theme"]), () => null) ?? "", /about theme/);
});

test("parseJsonc: trailing comma, block comment, unterminated errors", () => {
  const { value } = parseJsonc(`{ "a": 1, }`);
  assert.deepEqual(value, { a: 1 });
  const { value: v2 } = parseJsonc(`{ /* inline */ "a": 2 }`);
  assert.deepEqual(v2, { a: 2 });
  assert.throws(() => parseJsonc(`{ "a": `), /unexpected end of file/i);
  assert.throws(() => parseJsonc(`{ "a" 1 }`), /expected :/i);
});

test("serializeJsonc round-trips through parse", () => {
  const text = '\uFEFF// root\r\n{\r\n  "agents": [\r\n    /* spec */ "review",\r\n    // end array\r\n  ],\r\n  // end object\r\n}\r\n// end file\r\n';
  const first = parseJsonc(text);
  const out = serializeJsonc(first.value, first.comments, text);
  const second = parseJsonc(out);
  assert.deepEqual(second.value, first.value, "value survives a round trip");
  assert.deepEqual(second.comments, first.comments);
  for (const comment of ["root", "spec", "end array", "end object", "end file"]) {
    assert.ok(out.includes(`// ${comment}\r\n`));
  }
  assert.ok(out.startsWith("\uFEFF"));
});

test("serializeJsonc: empty containers stay inline", () => {
  const out = serializeJsonc({ a: {}, b: [] }, new Map());
  assert.match(out, /"a": \{\}/);
  assert.match(out, /"b": \[\]/);
});

test("serializeJsonc puts comments above their node", () => {
  const comments = new Map();
  comments.set(JSON.stringify(["a"]), "the a comment");
  comments.set(JSON.stringify(["list", 0]), "first item");
  const out = serializeJsonc({ a: 1, list: [1, 2] }, comments);
  assert.match(out, /^\s*\/\/ the a comment\n\s*"a": 1/m);
  assert.match(out, /^\s*\/\/ first item\n\s*1,/m);
});

// ------------------------------------------------------------------- paths

test("setPath/getPath/deletePath basics", () => {
  let root = { a: { b: 1 } };
  setPath(root, ["a", "b"], 2);
  assert.equal(root.a.b, 2);
  setPath(root, ["x", 0, "y"], "v");
  assert.deepEqual(root.x, [{ y: "v" }]);
  deletePath(root, ["x", 0, "y"]);
  assert.deepEqual(root.x, [{}]);
  deletePath(root, ["x"]);
  assert.equal(root.x, undefined);
  assert.equal(getPath(root, ["a", "b"]), 2);
  assert.equal(getPath(root, ["nope", "deep"]), undefined);
});

test("renameKey moves value, keeps order at end", () => {
  const o = { a: 1, b: 2, c: 3 };
  renameKey(o, "a", "z");
  assert.deepEqual(Object.keys(o), ["b", "c", "z"]);
  assert.equal(o.z, 1);
});

test("parseNumberText / parseListText / showValue", () => {
  assert.deepEqual(parseNumberText("42"), { value: 42 });
  assert.deepEqual(parseNumberText(""), { value: undefined });
  assert.ok(parseNumberText("abc").error);
  assert.deepEqual(parseListText("a, b"), { value: ["a", "b"] });
  assert.deepEqual(parseListText(""), { value: [] });
  assert.equal(showValue([1, 2]), "1, 2");
  assert.equal(showValue(null), "");
});

test("refKind / suggestEnvName", () => {
  assert.equal(refKind("{env:FOO}"), "env");
  assert.equal(refKind("{file:/x}"), "file");
  assert.equal(refKind("sk-abc"), "literal");
  assert.equal(suggestEnvName("ollama_api_v1"), "OLLAMA_API_V1_API_KEY");
});

test("agentTemplate names the agent", () => {
  assert.match(agentTemplate("tester"), /You are the tester agent/);
});

// ------------------------------------------------------------- frontmatter

const REAL = `---
description: Docs writer agent
mode: subagent
model: local_provider/example-model:7b
permissions:
  - action: edit
    resource: "*"
    effect: deny
  - action: shell
    resource: "git status*"
    effect: allow
---

# Body here
`;

test("splitFrontmatter splits, body keeps one blank line", () => {
  const r = splitFrontmatter(REAL);
  assert.ok(r.ok);
  assert.match(r.front, /description/);
  assert.equal(r.body, "# Body here\n");
});

test("splitFrontmatter errors are plain-language", () => {
  assert.match(splitFrontmatter("no frontmatter").error, /does not start/i);
  assert.match(splitFrontmatter("---\na: 1\n").error, /[Uu]nterminated/);
});

test("parseFrontmatter reads the real agent files", () => {
  const r = parseFrontmatter(splitFrontmatter(REAL).front);
  assert.ok(r.ok, r.error);
  const keys = r.entries.map((e) => e.key);
  assert.deepEqual(keys, ["description", "mode", "model", "permissions"]);
  assert.equal(r.value.description, "Docs writer agent");
  assert.equal(r.value.mode, "subagent");
  assert.equal(r.value.model, "local_provider/example-model:7b");
  assert.deepEqual(r.value.permissions, [
    { action: ["edit"], resource: ["*"], effect: ["deny"] },
    { action: ["shell"], resource: ["git status*"], effect: ["allow"] },
  ]);
});

test("frontmatter round-trips semantically", () => {
  const src = splitFrontmatter(REAL).front;
  const a = parseFrontmatter(src);
  const out = serializeFrontmatter(a.entries);
  const b = parseFrontmatter(out);
  assert.ok(b.ok, b.error);
  assert.deepEqual(b.value, a.value);
});

test("frontmatter handles inline lists, quoting, booleans, numbers", () => {
  const src = `mode: subagent
tools:
  - write
  - "edit"
count: 5
flag: true
empty:
`;
  const r = parseFrontmatter(src);
  assert.ok(r.ok, r.error);
  assert.deepEqual(r.value.tools, ["write", "edit"]);
  assert.equal(r.value.count, 5);
  assert.equal(r.value.flag, true);
  assert.equal(r.value.empty, null);
  const back = parseFrontmatter(serializeFrontmatter(r.entries));
  assert.deepEqual(back.value, r.value);
});

test("serializeAgentFile produces a loadable file shape", () => {
  const r = parseFrontmatter(splitFrontmatter(REAL).front);
  const file = serializeAgentFile(r.entries, "# New body\n");
  const again = splitFrontmatter(file);
  assert.ok(again.ok);
  assert.equal(again.body, "# New body\n");
  assert.deepEqual(parseFrontmatter(again.front).value, r.value);
});

test("permission rows round-trip through the entry structure", () => {
  const src = splitFrontmatter(REAL).front;
  const parsed = parseFrontmatter(src);
  let rows = permissionRows(parsed.entries);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].action, "edit");
  assert.equal(rows[0].resource, "*");
  assert.equal(rows[0].effect, "deny");
  // Edit a row, add one, remove one, write back, re-read.
  rows[0].effect = "ask";
  rows.push({ action: "shell", resource: "git *", effect: "allow" });
  rows.splice(1, 1);
  setPermissionRows(parsed.entries, rows);
  const out = serializeFrontmatter(parsed.entries);
  const again = parseFrontmatter(out);
  assert.ok(again.ok, again.error);
  const back = permissionRows(again.entries);
  assert.equal(back.length, 2);
  assert.deepEqual(
    back.map((r) => [r.action, r.resource, r.effect]),
    [["edit", "*", "ask"], ["shell", "git *", "allow"]],
  );
});

test("setFrontmatterField sets, replaces and removes", () => {
  const parsed = parseFrontmatter(splitFrontmatter(REAL).front);
  setFrontmatterField(parsed.entries, "mode", "primary");
  assert.equal(parseFrontmatter(serializeFrontmatter(parsed.entries)).value.mode, "primary");
  setFrontmatterField(parsed.entries, "mode", "");
  assert.equal(parseFrontmatter(serializeFrontmatter(parsed.entries)).value.mode, undefined);
  setFrontmatterField(parsed.entries, "brand-new", "value");
  assert.equal(parseFrontmatter(serializeFrontmatter(parsed.entries)).value["brand-new"], "value");
});

test("frontmatterValue reads the whole frontmatter", () => {
  const parsed = parseFrontmatter(splitFrontmatter(REAL).front);
  const v = frontmatterValue(parsed.entries);
  assert.equal(v.description, "Docs writer agent");
  assert.deepEqual(v.permissions[0], { action: ["edit"], resource: ["*"], effect: ["deny"] });
});

test("isValidAgentName", () => {
  assert.ok(isValidAgentName("my-agent2"));
  assert.ok(!isValidAgentName("My Agent"));
  assert.ok(!isValidAgentName("-lead"));
  assert.ok(!isValidAgentName(""));
});

test("Windows agent files with a BOM and CRLF parse and round-trip", () => {
  const text = "\uFEFF---\r\ndescription: Code review\r\nmode: subagent\r\n---\r\n\r\nReview the changes.\r\n";
  const split = splitFrontmatter(text);
  assert.ok(split.ok, split.error);
  const a = parseFrontmatter(split.front);
  assert.ok(a.ok, a.error);
  const b = parseFrontmatter(serializeFrontmatter(a.entries));
  assert.ok(b.ok, b.error);
  assert.deepEqual(b.value, a.value);
});
