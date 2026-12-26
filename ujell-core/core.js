// What the other mods get from globalThis.ujellCore: Herdr lets no mod import another's files, but
// all mods run in one JavaScript world. main.js puts it there and keeps it up to date.
// No imports from "herdr" here: test/ and the pictures run this file with node.
//
// A mod looks it up each time it needs it, as the core may start after it, or be turned off:
//   const core = () => { const c = globalThis.ujellCore; return c?.api === 1 && Date.now() - c.beat < 60000 ? c : null; };
import { claudeTasks, tasksByTerminal } from "./claude.js";
import { readGit } from "./git.js";
import { openTerminal, readClaude, readHistory, readOpencode } from "./history.js";
import { childViewers, machineOf, matchJobs, modelLabel, terminalModel, terminalSession } from "./opencode.js";

// Goes up when a mod written for the old one would break.
export const API = 1;
export const STALE_MS = 60000; // a core whose `beat` is older has been turned off

const NOTHING = { jobs: [], records: {}, sessions: [], active: null };
export const isOpencode = (a) => a.app === "opencode" || a.program?.key === "opencode";

export function createCore() {
  const opencode = {
    at: 0, // when OpenCode was last looked at; changes when there may be news
    looks: new Map(), // machine (null: this one) -> what readJobs found there
    binaries: new Map(), // machine -> the command that reached its OpenCode
    failed: [], // the machines whose OpenCode couldn't be asked
    on: (machine) => opencode.looks.get(machine ?? null) ?? NOTHING,
    of: (address) => opencode.on(machineOf(address)),
    session: (address) => terminalSession(address, opencode.of(address).records, opencode.of(address).sessions),
    model: (address) => terminalModel(address, opencode.of(address).records, opencode.of(address).sessions),
    modelLabel,
    // Each terminal's subagent jobs, matched only where exactly one terminal holds the root session.
    jobs: (agents) => new Map([...opencode.looks].flatMap(([machine, d]) => [...matchJobs(d.jobs, d.sessions, d.records, agents, d.active, machine)])),
    viewers: childViewers, // of those: the terminals of tabs opened on a subagent
    // How to start OpenCode on a machine. Elsewhere the command that reached it may be relative to
    // that machine's home, so it isn't used there.
    command: (machine) => (!machine && opencode.binaries.get(null)) || "opencode",
    // The same beside a terminal running it: elsewhere, what that one was started with.
    commandOf(address) {
      const first = machineOf(address) ? opencode.of(address).records[address]?.foreground?.argv?.[0] : null;
      return /(?:^|[/\\])opencode(?:\.exe|\.cmd)?$/i.test(first ?? "") ? first : opencode.command(machineOf(address));
    },
  };
  return {
    api: API,
    beat: 0, // when the core was last seen running
    opencode,
    claude: { tasks: claudeTasks, byTerminal: tasksByTerminal },
    history: { inFolders: readHistory, claude: readClaude, opencode: readOpencode, openTerminal },
    git: readGit,
  };
}

// What is written to Herdr's shared values, for mods that only need this much (the office, quick
// answer). Each is by terminal address:
//   opencode.subagents  [{ id, title, agent, status, viewer }]; viewer: the terminal of the tab
//                       opened on that subagent, or null
//   opencode.models     "provider/model"
//   opencode.started    when its session started (ms)
//   opencode.tokens     how many its session has used, in thousands so it isn't written on every message
//   opencode.shells     true while it runs a shell command, so it waits rather than thinks
//   opencode.errors     { since, error }: how its last turn ended, error null or
//                       { kind: "limit" | "error", message, at }; since: the agent state it is about
export function published(core, agents) {
  const { opencode } = core;
  const subagents = {}, models = {}, started = {}, tokens = {}, shells = {}, errors = {};
  for (const [address, jobs] of opencode.jobs(agents)) {
    subagents[address] = jobs.map((j) => ({ id: j.id, title: j.title, agent: j.agent ?? null, status: j.status, viewer: j.viewer ?? null }));
  }
  for (const { address } of agents.filter(isOpencode)) {
    const session = opencode.session(address), model = [session?.model?.providerID, session?.model?.id].filter(Boolean).join("/");
    if (model) models[address] = model;
    if (Number.isFinite(session?.time?.created)) started[address] = session.time.created;
    const t = session?.tokens;
    const used = t ? (t.input ?? 0) + (t.output ?? 0) + (t.reasoning ?? 0) + (t.cache?.read ?? 0) + (t.cache?.write ?? 0) : 0;
    if (used > 0) tokens[address] = Math.round(used / 1000) * 1000;
  }
  for (const d of opencode.looks.values()) {
    Object.assign(shells, d.shells ?? {});
    Object.assign(errors, d.errors ?? {});
  }
  return { "opencode.subagents": subagents, "opencode.models": models, "opencode.started": started,
    "opencode.tokens": tokens, "opencode.shells": shells, "opencode.errors": errors };
}
