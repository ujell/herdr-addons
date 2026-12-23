import { test } from "node:test";
import { strict as assert } from "node:assert";
import { childViewers, matchJobs, modelLabel, readJobs, runningShell, terminalModel, turnError } from "../opencode.js";

const root = { id: "root", location: { directory: "/project" } };
const child = { id: "child", parentID: "root", location: root.location };
const job = { id: "job", kind: "subagent", status: "running", sessionID: "child", childSessionID: "grandchild", description: "Investigate", agent: "explore" };
const agents = [{ address: "t1", app: "opencode" }];
const records = { t1: { records: { root: {} } } };

test("matches running nested jobs to the unique root and terminal", () => {
  const result = matchJobs([job], [root, child], records, agents);
  assert.equal(result.get("t1")[0].title, "Investigate");
});

test("does not guess when no terminal or multiple terminals report the session", () => {
  assert.equal(matchJobs([job], [root, child], {}, agents).size, 0);
  assert.equal(matchJobs([job], [root, child], { ...records, t2: { records: { root: {} } } }, [...agents, { address: "t2", app: "opencode" }]).size, 0);
});

test("reuses a child viewer without confusing it for the parent", () => {
  const viewer = { records: { root: {} }, foreground: { argv: ["opencode", "--session", "grandchild"] } };
  const result = matchJobs([job], [root, child], { ...records, t2: viewer }, [...agents, { address: "t2", app: "opencode" }]);
  assert.equal(result.get("t1")[0].viewer, "t2");
  assert.deepEqual([...childViewers(result)], ["t2"]);
});

test("a finished subagent's tab stays with its parent once both are idle and without records", () => {
  const started = (id) => ({ records: null, foreground: { argv: ["opencode", "--session", id] } });
  const two = [...agents, { address: "t2", app: "opencode" }];
  const idle = { t1: started("root"), t2: started("child") };
  const [only, ...rest] = matchJobs([], [root, child], idle, two, {}).get("t1");
  assert.deepEqual([only.viewer, only.status, rest.length], ["t2", "idle", 0]);
  // A parent that wasn't started on its session is known by its title.
  const titled = { ...idle, t1: { records: null, title: "OC | Main work", cwd: "/project" } };
  assert.equal(matchJobs([], [{ ...root, title: "Main work" }, child], titled, two, {}).get("t1")[0].viewer, "t2");
  // One that has moved on to another session isn't the parent any more.
  const moved = { ...idle, t1: { ...started("root"), records: { other: {} } } };
  assert.equal(matchJobs([], [root, child], moved, two, {}).size, 0);
});

test("ignores completed jobs and remote terminals", () => {
  assert.equal(matchJobs([{ ...job, status: "completed" }], [root, child], records, agents).size, 0);
  assert.equal(matchJobs([job], [root, child], records, [{ address: "host/t1", app: "opencode" }]).size, 0);
});

test("keeps a cancelled child under its parent while its viewer is open", () => {
  const stopped = { id: "grandchild", parentID: "child", title: "Build", outcome: "interrupted" };
  const viewer = { records: { root: {} }, foreground: { argv: ["opencode", "--session", "grandchild"] } };
  const result = matchJobs([], [root, child, stopped], { ...records, t2: viewer },
    [...agents, { address: "t2", app: "opencode" }], {});
  assert.equal(result.get("t1")[0].outcome, "interrupted");
  assert.equal(result.get("t1")[0].status, "idle");
  assert.deepEqual([...childViewers(result)], ["t2"]);
});

test("still shows a viewed child as working if OpenCode reports it active", () => {
  const viewed = { id: "grandchild", parentID: "child" };
  const viewer = { records: { root: {} }, foreground: { argv: ["opencode", "--session", "grandchild"] } };
  const result = matchJobs([], [root, child, viewed], { ...records, t2: viewer },
    [...agents, { address: "t2", app: "opencode" }], { grandchild: { type: "running" } });
  assert.equal(result.get("t1")[0].status, "working");
});

test("loads sessions and follows parent links", async () => {
  const grandchild = { id: "grandchild", parentID: "child", model: { id: "deepseek-v4.1-flash-free" } };
  const data = {
    "/api/experimental/job": { data: [job] },
    "/api/session/root": { data: root },
    "/api/session/child": { data: child },
    "/api/session/grandchild": { data: grandchild },
  };
  const result = await readJobs(async (cmd, args) => ({ code: 0, stdout: JSON.stringify(cmd === "hc" ? { records: { root: {} } } : data[args[2]]) }), ["t1"]);
  assert.deepEqual(new Set(result.sessions.map(s => s.id)), new Set(["root", "child", "grandchild"]));
  assert.deepEqual(result.records, records);
  assert.equal(matchJobs([job], result.sessions, result.records, agents).get("t1")[0].model.id, "deepseek-v4.1-flash-free");
});

test("asks again only for sessions that are new, running, or just stopped", async () => {
  const grandchild = { id: "grandchild", parentID: "child" };
  let active = { grandchild: { type: "running" } };
  const asked = [];
  const data = { "/api/experimental/job": { data: [job] }, "/api/session/root": { data: root },
    "/api/session/child": { data: child }, "/api/session/grandchild": { data: grandchild } };
  const read = (cache) => readJobs(async (cmd, args) => {
    if (cmd === "hc") return { code: 0, stdout: JSON.stringify({ records: { root: {} } }) };
    if (args[2] === "/api/session/active") return { code: 0, stdout: JSON.stringify({ data: active }) };
    if (args[2].startsWith("/api/session/")) asked.push(args[2].slice(13));
    return { code: 0, stdout: JSON.stringify(data[args[2]]) };
  }, ["t1"], "", { cache });
  const cache = new Map();
  await read(cache);
  assert.deepEqual(asked.sort(), ["child", "grandchild", "root"]);
  // Still running: only it is asked again.
  asked.length = 0;
  const again = await read(cache);
  assert.deepEqual(asked, ["grandchild"]);
  assert.deepEqual(new Set(again.sessions.map(s => s.id)), new Set(["root", "child", "grandchild"]));
  // Just stopped: asked once more for its outcome, then not again.
  active = {};
  asked.length = 0;
  await read(cache);
  assert.deepEqual(asked, ["grandchild"]);
  asked.length = 0;
  await read(cache);
  assert.deepEqual(asked, []);
  // Without OpenCode's activity, every session is asked for.
  active = null;
  asked.length = 0;
  await read(cache);
  assert.deepEqual(asked.sort(), ["child", "grandchild", "root"]);
});

test("model labels keep family, version and useful tier", () => {
  assert.equal(modelLabel({ id: "gpt-6.3-astra" }), "GPT 6.3 Astra");
  assert.equal(modelLabel({ id: "gpt-6.1-terra" }), "GPT 6.1 Terra");
  assert.equal(modelLabel({ id: "deepseek-ai/DeepSeek-V4.1-Flash" }), "DeepSeek 4.1 Flash");
  assert.equal(modelLabel({ id: "deepseek-v4-flash" }), "DeepSeek 4 Flash");
  assert.equal(modelLabel({ id: "qwen3.6:35b" }), "Qwen 3.6");
  assert.equal(modelLabel({ id: "unknown-model" }), "unknown-model");
  assert.equal(modelLabel(null), null);
});

test("terminal model uses the selected or unambiguous reported session", () => {
  const session = { id: "root", model: { id: "gpt-6.1-terra" } };
  assert.equal(terminalModel("t1", records, [session]).id, "gpt-6.1-terra");
  assert.equal(terminalModel("t1", { t1: { records: { root: {}, other: {} } } }, [session]), null);
});

test("falls back to the standard user installation when PATH misses OpenCode", async () => {
  const calls = [];
  const result = await readJobs(async (cmd) => {
    calls.push(cmd);
    if (cmd === "opencode") throw new Error("not found");
    return { code: 0, stdout: JSON.stringify({ data: [] }) };
  }, [], "/home/user");
  assert.deepEqual(calls, ["opencode", "/home/user/.opencode/bin/opencode", "/home/user/.opencode/bin/opencode"]);
  assert.equal(result.binary, "/home/user/.opencode/bin/opencode");
  assert.equal(result.jobs.length, 0);
});

test("finds the Windows executable when PATH has no OpenCode", async () => {
  const home = "C:\\Users\\Dev User";
  const binary = `${home}\\.opencode\\bin\\opencode.exe`;
  const calls = [];
  const result = await readJobs(async (cmd) => {
    calls.push(cmd);
    if (cmd !== binary) throw new Error("not found");
    return { code: 0, stdout: '{"data":[]}' };
  }, [], home);
  assert.deepEqual(calls, ["opencode.exe", "opencode.cmd", binary, binary]);
  assert.equal(result.binary, binary);
});

test("matches a remote machine's jobs only to that machine's terminals", () => {
  const remote = [{ address: "vps/t1", app: "opencode" }, { address: "t1", app: "opencode" }];
  const remoteRecords = { "vps/t1": { records: { root: {} } }, t1: { records: { root: {} } } };
  const result = matchJobs([job], [root, child], remoteRecords, remote, null, "vps");
  assert.deepEqual([...result.keys()], ["vps/t1"]);
});

test("reads a remote machine's terminals and finds OpenCode in its home", async () => {
  const calls = [];
  const result = await readJobs(async (cmd, args) => {
    calls.push(cmd === "hc" ? `hc ${args[1]}` : cmd);
    if (cmd === "hc") return { code: 0, stdout: JSON.stringify({ records: { root: {} } }) };
    if (cmd === "opencode") throw new Error("not found");
    const data = { "/api/experimental/job": { data: [job] }, "/api/session/root": { data: root },
      "/api/session/child": { data: child }, "/api/session/grandchild": { data: { id: "grandchild", parentID: "child" } } };
    return { code: 0, stdout: JSON.stringify(data[args[2]] ?? { data: {} }) };
  }, ["vps/t1", "t1"], "/Users/local", { machine: "vps" });
  assert.equal(result.binary, ".opencode/bin/opencode");
  assert.ok(calls.includes("hc vps/t1"));
  assert.ok(!calls.includes("hc t1"));
  assert.equal(matchJobs(result.jobs, result.sessions, result.records,
    [{ address: "vps/t1", app: "opencode" }], result.active, "vps").get("vps/t1")[0].title, "Investigate");
});

test("tries the command that worked before first", async () => {
  const calls = [];
  await readJobs(async (cmd) => { calls.push(cmd); return { code: 0, stdout: '{"data":[]}' }; },
    [], "", { machine: "vps", binary: ".opencode/bin/opencode" });
  assert.equal(calls[0], ".opencode/bin/opencode");
});

test("without session records, finds a terminal's model by OpenCode's title and folder", () => {
  const sessions = [
    { id: "a", title: "Fix the build", location: { directory: "/other" }, model: { providerID: "p", id: "m-other" }, time: { updated: 9 } },
    { id: "b", title: "Fix the build", location: { directory: "/project" }, model: { providerID: "p", id: "m-here" }, time: { updated: 5 } },
    { id: "c", parentID: "b", title: "Fix the build", location: { directory: "/project" }, model: { providerID: "p", id: "m-child" } },
  ];
  const recs = { t1: { title: "OC | Fix the build", foreground: { cwd: "/project" } } };
  assert.equal(terminalModel("t1", recs, sessions).id, "m-here");
  // A title OpenCode didn't set, or one no session has, matches nothing.
  assert.equal(terminalModel("t1", { t1: { title: "Fix the build" } }, sessions), null);
  assert.equal(terminalModel("t1", { t1: { title: "OC | Something else" } }, sessions), null);
});

test("asks for the session list only when a terminal has no session records", async () => {
  const paths = [];
  const exec = async (cmd, args) => {
    if (cmd === "hc") return { code: 0, stdout: JSON.stringify({ title: "OC | Fix", foreground: { cwd: "/p" } }) };
    paths.push(args[2]);
    if (args[2] === "/api/session") return { code: 0, stdout: JSON.stringify({ data: [{ id: "s", title: "Fix", location: { directory: "/p" }, model: { id: "m" } }] }) };
    return { code: 0, stdout: '{"data":[]}' };
  };
  const data = await readJobs(exec, ["t1"], "/home/user");
  assert.ok(paths.includes("/api/session"));
  assert.equal(terminalModel("t1", data.records, data.sessions)?.id, "m");
});

test("a running shell in the newest assistant message counts, others don't", () => {
  const tool = (name, status) => ({ type: "tool", name, state: { status } });
  const said = (...content) => ({ type: "assistant", content });
  assert.equal(runningShell([said(tool("shell", "running")), { type: "user" }]), true);
  assert.equal(runningShell([said(tool("shell", "completed"))]), false);
  assert.equal(runningShell([said(tool("read", "running"))]), false);
  // Only the newest assistant message: an older running part is stale.
  assert.equal(runningShell([said({ type: "text" }), said(tool("shell", "running"))]), false);
  assert.equal(runningShell(null), false);
});

test("tells a used-up quota from other errors, and only of the latest turn", () => {
  const failed = (error) => [{ type: "idle", time: { created: 7 }, error }, { type: "assistant", error }];
  assert.deepEqual(turnError(failed({ type: "provider.chatgpt-limit", message: "ChatGPT usage limit reached.\nMore", status: 200 })),
    { kind: "limit", message: "ChatGPT usage limit reached.", at: 7 });
  const kind = (error) => turnError(failed(error)).kind;
  assert.equal(kind({ type: "x", message: "You exceeded your current quota" }), "limit");
  assert.equal(kind({ type: "x", message: "slow down", status: 429 }), "limit");
  assert.equal(kind({ type: "x", message: "The context is over the model's limit" }), "error");
  assert.equal(kind({ type: "provider.auth", message: "Invalid API key", status: 401 }), "error");
  assert.equal(turnError([{ type: "assistant" }, ...failed({ message: "old" })]), null);
  assert.equal(turnError(null), null);
});

test("finds the error of a turn that failed between two looks, and asks once a turn", async () => {
  const paths = [], cache = new Map(), looks = new Map();
  let outcome = "succeeded", active = {};
  const exec = async (cmd, args) => {
    if (cmd === "hc") return { code: 0, stdout: JSON.stringify({ records: null, foreground: { argv: ["opencode", "-s", "root"] } }) };
    paths.push(args[2]);
    const out = args[2] === "/api/experimental/job" ? { data: [] } : args[2] === "/api/session/active" ? { data: active }
      : args[2].includes("/message") ? { data: [{ type: "idle", time: { created: 5 }, error: { type: "x", message: "Server down" } }] }
      : { data: { ...root, outcome } };
    return { code: 0, stdout: JSON.stringify(out) };
  };
  const look = async (since) => { paths.length = 0; return (await readJobs(exec, ["t1"], "/home/user", { cache, looks, since: { t1: since } })).errors; };
  assert.deepEqual(await look(1), { t1: { since: 1, error: null } });
  outcome = "failed"; // Idle at both looks: only the state's time tells there was a turn.
  const found = { t1: { since: 2, error: { kind: "error", message: "Server down", at: 5 } } };
  assert.deepEqual(await look(2), found);
  assert.deepEqual(await look(2), found);
  assert.ok(!paths.some((p) => p.startsWith("/api/session/root")));
  active = { root: { type: "running" } };
  assert.deepEqual(await look(3), {});
});

test("asks for the newest messages only of running sessions", async () => {
  const paths = [];
  const exec = async (cmd, args) => {
    if (cmd === "hc") return { code: 0, stdout: JSON.stringify({ records: { root: {} } }) };
    paths.push(args[2]);
    const out = args[2] === "/api/experimental/job" ? { data: [] }
      : args[2] === "/api/session/active" ? { data: { root: { type: "running" } } }
      : args[2].startsWith("/api/session/root/message") ? { data: [{ type: "assistant", content: [{ type: "tool", name: "shell", state: { status: "running" } }] }] }
      : { data: root };
    return { code: 0, stdout: JSON.stringify(out) };
  };
  const data = await readJobs(exec, ["t1"], "/home/user");
  assert.deepEqual(data.shells, { t1: true });
  assert.ok(paths.includes("/api/session/root/message?limit=3"));
});
