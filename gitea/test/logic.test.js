// node --test — pure-logic tests for model.js. Run from the mod root.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseRemoteUrl, parseRemoteOutput, pickGiteaRemote, parseToken,
  normalizeIssue, normalizeComment, ago, hexColor, inkFor, issueToChatText,
} from "../model.js";

test("parseRemoteUrl: scp-style SSH", () => {
  assert.deepEqual(parseRemoteUrl("git@gitea.example.com:team/project.git"),
    { host: "gitea.example.com", owner: "team", repo: "project" });
  assert.deepEqual(parseRemoteUrl("gitea.example.com:Group/App.git"),
    { host: "gitea.example.com", owner: "Group", repo: "App" });
});

test("parseRemoteUrl: https with and without .git", () => {
  assert.deepEqual(parseRemoteUrl("https://gitea.example.com/team/project.git"),
    { host: "gitea.example.com", owner: "team", repo: "project" });
  assert.deepEqual(parseRemoteUrl("https://gitea.example.com/team/project"),
    { host: "gitea.example.com", owner: "team", repo: "project" });
  assert.deepEqual(parseRemoteUrl("https://gitea.example:8443/o/r.git"),
    { host: "gitea.example:8443", owner: "o", repo: "r" });
});

test("parseRemoteUrl: ssh:// with optional port", () => {
  assert.deepEqual(parseRemoteUrl("ssh://git@gitea.example.com:22/team/project.git"),
    { host: "gitea.example.com", owner: "team", repo: "project" });
  assert.deepEqual(parseRemoteUrl("ssh://git@gitea.example.com/team/project"),
    { host: "gitea.example.com", owner: "team", repo: "project" });
});

test("parseRemoteUrl: not a repo URL", () => {
  assert.equal(parseRemoteUrl(""), null);
  assert.equal(parseRemoteUrl(null), null);
  assert.equal(parseRemoteUrl("https://gitea.example.com/only"), null);
  assert.equal(parseRemoteUrl("/home/user/repo"), null);
});

test("parseRemoteOutput: dedupes fetch and push lines", () => {
  const text = [
    "origin\tgit@gitea.example.com:team/project.git (fetch)",
    "origin\tgit@gitea.example.com:team/project.git (push)",
    "upstream\thttps://gitlab.example.org/group/x.git (fetch)",
  ].join("\n");
  const out = parseRemoteOutput(text);
  assert.equal(out.length, 2);
  assert.equal(out[0].host, "gitea.example.com");
  assert.equal(out[0].owner, "team");
  assert.equal(out[0].repo, "project");
  assert.equal(out[1].name, "upstream");
  assert.equal(out[1].host, "gitlab.example.org");
});

test("pickGiteaRemote: origin wins, else first Gitea one, else null", () => {
  const remotes = [
    { name: "origin", host: "gitlab.example.org" },
    { name: "fork", host: "gitea.example.com" },
    { name: "mirror", host: "gitea.example.com" },
  ];
  const isGitea = (h) => h === "gitea.example.com";
  assert.equal(pickGiteaRemote(remotes, isGitea).name, "fork");
  const withOrigin = [{ name: "origin", host: "gitea.example.com" }, ...remotes];
  assert.equal(pickGiteaRemote(withOrigin, isGitea).name, "origin");
  assert.equal(pickGiteaRemote(remotes, () => false), null);
  assert.equal(pickGiteaRemote([], isGitea), null);
});

test("parseToken: export form, quotes, missing", () => {
  assert.equal(parseToken("export GITEA_TOKEN=gitea_abc123\nexport OTHER=x\n"), "gitea_abc123");
  assert.equal(parseToken('GITEA_TOKEN="quoted value"\n'), "quoted value");
  assert.equal(parseToken("export GITEA_TOKEN='single'\n"), "single");
  assert.equal(parseToken("export GITEA_TOKEN=\n"), null);
  assert.equal(parseToken("export OTHER=x\n"), null);
  assert.equal(parseToken(null), null);
});

test("normalizeIssue and normalizeComment", () => {
  const i = normalizeIssue({
    index: 12, title: "Bug", state: "open", body: "hello",
    user: { login: "alice" }, labels: [{ name: "bug", color: "bd2c00" }],
    created_at: "2026-12-01T10:00:00Z", updated_at: "2026-12-02T10:00:00Z",
  });
  assert.equal(i.index, 12);
  assert.equal(i.author, "alice");
  assert.deepEqual(i.labels, [{ name: "bug", color: "bd2c00" }]);
  assert.equal(i.updated, "2026-12-02T10:00:00Z");
  assert.equal(normalizeIssue(null), null);
  assert.equal(normalizeIssue({ number: 28, title: "t", state: "open", user: { login: "u" } }).index, 28);
  assert.deepEqual(normalizeComment({ user: { login: "a" }, content: "old field" }),
    { author: "a", body: "old field", created: null });
  assert.deepEqual(normalizeComment({ user: { login: "b" }, body: "new field", created_at: "x" }),
    { author: "b", body: "new field", created: "x" });
});

test("ago", () => {
  const now = Date.parse("2026-12-18T12:00:00Z");
  assert.equal(ago("2026-12-18T11:59:30Z", now), "now");
  assert.equal(ago("2026-12-18T11:55:00Z", now), "5m");
  assert.equal(ago("2026-12-18T09:00:00Z", now), "3h");
  assert.equal(ago("2026-12-16T12:00:00Z", now), "2d");
  assert.equal(ago("2026-08-18T12:00:00Z", now), "4mo");
  assert.equal(ago("2025-12-18T12:00:00Z", now), "1y");
  assert.equal(ago(null, now), "");
  assert.equal(ago("not a date", now), "");
});

test("hexColor and inkFor", () => {
  assert.equal(hexColor("bd2c00"), "#bd2c00");
  assert.equal(hexColor("#bd2c00"), "#bd2c00");
  assert.equal(hexColor("fff"), "#ffffff");
  assert.equal(hexColor("nope"), null);
  assert.equal(hexColor(""), null);
  assert.equal(inkFor("#ffffff"), "#1b1b1b");
  assert.equal(inkFor("#000000"), "#ffffff");
  assert.equal(inkFor(null), null);
});

test("issueToChatText", () => {
  const now = Date.parse("2026-12-18T12:00:00Z");
  const txt = issueToChatText("team/project", { index: 28, title: "Bug", state: "open", author: "alice", body: "boom", labels: [{ name: "bug" }], updated: "2026-12-18T11:00:00Z" }, [{ author: "a", body: "hi", created: "2026-12-18T11:59:00Z" }], now);
  assert.ok(txt.includes("### team/project #28 Bug"));
  assert.ok(txt.includes("open · by @alice · updated 1h · labels: bug"));
  assert.ok(txt.includes("boom"));
  assert.ok(txt.includes("**Comments (1)**"));
  assert.ok(txt.includes("@a (1m):")); assert.ok(txt.includes("\nhi\n"));
  assert.equal(issueToChatText("o/r", null), "");
});
