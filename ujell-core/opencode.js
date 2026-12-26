export function selectedSession(terminal) {
  const argv = terminal?.foreground?.argv ?? [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--session" || argv[i] === "-s") return argv[i + 1] ?? null;
    if (argv[i].startsWith("--session=")) return argv[i].slice(10);
  }
  return null;
}

// "host/t7" is on machine "host"; "t7" is on this one (null).
export function machineOf(address) {
  const i = address.lastIndexOf("/");
  return i < 0 ? null : address.slice(0, i);
}

export function childViewers(jobsByParent) {
  return new Set([...jobsByParent.values()].flatMap(jobs => jobs.map(job => job.viewer).filter(Boolean)));
}

// Compact recognizable names without inventing a model when OpenCode omits it.
export function modelLabel(model) {
  const raw = typeof model?.id === "string" ? model.id.split("/").pop() : "";
  if (!raw) return null;
  const id = raw.replace(/[_\s]+/g, "-");
  let m = id.match(/gpt-?(\d+(?:\.\d+)?)(?:-([a-z]+))?/i);
  if (m) {
    const name = m[2] && !/^(?:latest|preview|stable|free)$/i.test(m[2])
      ? ` ${m[2][0].toUpperCase()}${m[2].slice(1).toLowerCase()}` : "";
    return `GPT ${m[1]}${name}`;
  }
  m = id.match(/deepseek-?v?(\d+(?:\.\d+)?)(?:-([a-z]+))?/i);
  if (m) {
    const tier = m[2] && /^(?:flash|pro|lite)$/i.test(m[2])
      ? ` ${m[2][0].toUpperCase()}${m[2].slice(1).toLowerCase()}` : "";
    return `DeepSeek ${m[1]}${tier}`;
  }
  m = id.match(/qwen-?(\d+(?:\.\d+)?)(?:-([0-9]+(?:\.[0-9]+)?b))?/i);
  if (m) return `Qwen ${m[1]}${m[2] ? ` ${m[2].toUpperCase()}` : ""}`;
  return raw;
}

export function terminalSession(address, records, sessions) {
  const terminal = records[address];
  if (!terminal) return null;
  const ids = Object.keys(terminal.records ?? {});
  const selected = selectedSession(terminal);
  const id = selected || (ids.length === 1 ? ids[0] : null);
  if (id) return sessions.find(s => s.id === id) ?? null;
  return ids.length ? null : titleSession(terminal, sessions);
}

// When Herdr keeps no session records for a terminal, OpenCode's own terminal
// title ("OC | <session title>") and the terminal's folder still name its root
// session; of several with that title there, the most recently updated.
const OC_TITLE = /^OC \| /;
export function titleSession(terminal, sessions) {
  const raw = String(terminal?.title ?? "");
  if (!OC_TITLE.test(raw)) return null;
  const title = raw.replace(OC_TITLE, "").trim();
  if (!title) return null;
  const cwd = terminal.foreground?.cwd ?? terminal.cwd ?? null;
  const named = sessions.filter(s => !s.parentID && s.title === title);
  const here = cwd ? named.filter(s => (s.location?.directory ?? s.directory) === cwd) : [];
  const pick = here.length ? here : named;
  if (!pick.length) return null;
  return pick.reduce((a, b) => ((b.time?.updated ?? 0) > (a.time?.updated ?? 0) ? b : a));
}

export function terminalModel(address, records, sessions) {
  return terminalSession(address, records, sessions)?.model ?? null;
}

// Herdr's terminal records are keyed by the root session, including child viewers.
// Jobs and sessions come from one machine's OpenCode, so only its terminals match.
export function matchJobs(jobs, sessions, records, agents, active = null, machine = null) {
  const byId = new Map(sessions.map(s => [s.id, s]));
  const terminals = agents.filter(a => machineOf(a.address) === machine &&
    (a.app === "opencode" || a.program?.key === "opencode"));
  const result = new Map();
  const running = jobs.filter(j => j.kind === "subagent" && j.status === "running");
  const seenChildren = new Set(running.map(j => j.childSessionID));
  // Keep a finished child in the tree while its separate viewer remains open.
  const viewed = terminals.flatMap(a => {
    const id = selectedSession(records[a.address]);
    const session = byId.get(id);
    if (!session?.parentID || seenChildren.has(id)) return [];
    seenChildren.add(id);
    return [{ id, sessionID: session.parentID, childSessionID: id,
      description: session.title, agent: session.agent, status: active?.[id] ? "running" : "finished" }];
  });
  for (const job of [...running, ...viewed]) {
    let root = byId.get(job.sessionID);
    const seen = new Set();
    while (root?.parentID && !seen.has(root.id)) {
      seen.add(root.id);
      root = byId.get(root.parentID);
    }
    if (!root || root.parentID) continue;
    const candidates = terminals.filter(a => {
      const terminal = records[a.address];
      const selected = selectedSession(terminal);
      const held = terminal?.records ?? {};
      if (selected && selected !== root.id) return false;
      // An idle terminal may have no records: then what it was started with, or its title, tells.
      return Object.hasOwn(held, root.id) ||
        (!Object.keys(held).length && terminalSession(a.address, records, sessions)?.id === root.id);
    });
    if (candidates.length !== 1) continue;
    const address = candidates[0].address;
    const items = result.get(address) ?? [];
    const viewers = terminals.filter(a => selectedSession(records[a.address]) === job.childSessionID);
    const session = byId.get(job.childSessionID);
    items.push({ id: job.id, sessionID: job.childSessionID, folder: root.location?.directory,
      viewer: viewers.length === 1 ? viewers[0].address : null,
      title: job.description || job.title || job.agent, agent: job.agent,
      model: session?.model ?? null, status: job.status === "running" ? "working" : "idle",
      outcome: job.status === "running" ? null : session?.outcome ?? null });
    result.set(address, items);
  }
  return result;
}

// `machine`: read that machine's OpenCode (exec must run there) and terminals.
// `binary`: the command that worked last time, tried first.
// `cache`: a Map kept between calls for one machine. A session's parent and folder never
// change, and its title, model and outcome change only while it runs or as it stops, so a
// session that was idle at the last look and is idle now is not asked for again.
const LISTED = new Map(); // machine ("" here) -> { at, data }: OpenCode's recent sessions
const LIST_EVERY = 30000;

// The commands OpenCode may be under on a machine (null: this one), the known one first.
export function opencodeCandidates(machine, home, known = null) {
  let candidates;
  if (machine) {
    // Another machine's OS is unknown; its commands start in its home folder.
    candidates = ["opencode", ".opencode/bin/opencode", "opencode.exe", "opencode.cmd", ".opencode\\bin\\opencode.exe"];
  } else {
    const windows = /^(?:[a-z]:[/\\]|\\\\|\/\/[^/]+\/[^/]+)/i.test(home);
    candidates = windows ? ["opencode.exe", "opencode.cmd"] : ["opencode"];
    if (home) {
      const root = home.replace(/[/\\]+$/, "");
      candidates.push(windows ? `${root}\\.opencode\\bin\\opencode.exe` : `${root}/.opencode/bin/opencode`);
    }
  }
  return known ? [known, ...candidates.filter(c => c !== known)] : candidates;
}

// `since`: terminal address -> when its state last changed; `looks`: a Map kept between calls for
// one machine, with what was found at the end of each terminal's last turn (without it, `errors` stays empty).
export async function readJobs(exec, addresses = [], home = "", { machine = null, binary: known = null, cache = null, since = {}, looks = null } = {}) {
  const candidates = opencodeCandidates(machine, home, known);
  let binary;
  const request = (command, path) => exec(command, ["api", "get", path], { timeout: 5000 });
  const parse = (r) => {
    if (r.code !== 0) throw new Error("OpenCode API unavailable");
    return JSON.parse(r.stdout);
  };
  async function get(path) {
    if (binary) return parse(await request(binary, path));
    let launchError;
    for (const command of candidates) {
      let result;
      try { result = await request(command, path); }
      catch (error) { launchError = error; continue; }
      binary = command;
      return parse(result);
    }
    throw launchError;
  }
  const jobResponse = await get("/api/experimental/job");
  const jobs = jobResponse.data.filter(j => j.kind === "subagent" && j.status === "running");
  let active = null;
  try { active = (await get("/api/session/active")).data; } catch { /* Do not guess if status is unavailable. */ }
  const records = {};
  await Promise.all(addresses.filter(a => machineOf(a) === machine).map(async address => {
    try {
      const r = await exec("hc", ["get", address, "--json"], { timeout: 5000 });
      if (r.code === 0) records[address] = JSON.parse(r.stdout);
    } catch { /* An unavailable terminal must not hide other terminals' jobs. */ }
  }));
  const ids = new Set(jobs.flatMap(j => [j.sessionID, j.childSessionID]).filter(Boolean));
  for (const terminal of Object.values(records)) {
    const selected = selectedSession(terminal);
    if (selected) ids.add(selected);
    else for (const id of Object.keys(terminal.records ?? {})) ids.add(id);
  }
  const sessions = new Map();
  const fresh = new Set(); // the sessions asked for in this look
  // Without OpenCode's activity, nothing says a session stood still: ask for all of them.
  const kept = (id) => {
    const c = active && cache?.get(id);
    return c && !c.active && !active[id] ? c.session : null;
  };
  // Follow parents rather than assuming a session list fits on one page.
  while (ids.size) {
    const batch = [...ids].filter(id => !sessions.has(id));
    ids.clear();
    if (!batch.length) break;
    const values = await Promise.all(batch.map(async id => {
      const session = kept(id);
      if (session) return { data: session };
      try {
        const value = await get(`/api/session/${encodeURIComponent(id)}`);
        fresh.add(id);
        return value;
      } catch { return null; }
    }));
    for (const value of values) {
      if (!value) continue;
      const s = value.data ?? value;
      if (!s?.id) throw new Error("Invalid session response");
      sessions.set(s.id, s);
      if (s.parentID && !sessions.has(s.parentID)) ids.add(s.parentID);
    }
  }
  // Terminals without session records are matched by title (titleSession): that
  // needs OpenCode's recent sessions, asked for at most every LIST_EVERY ms.
  if (Object.values(records).some(t => !Object.keys(t?.records ?? {}).length && !selectedSession(t))) {
    const key = machine ?? "";
    let listed = LISTED.get(key);
    if (!listed || Date.now() - listed.at > LIST_EVERY) {
      try {
        const r = await get("/api/session");
        listed = { at: Date.now(), data: Array.isArray(r) ? r : r?.data ?? [] };
        LISTED.set(key, listed);
      } catch { /* Without the list, such terminals just stay unmatched. */ }
    }
    for (const s of listed?.data ?? []) if (s?.id && !sessions.has(s.id)) sessions.set(s.id, s);
  }
  // Terminals whose session is running a shell command right now (not thinking):
  // the newest assistant message has a running "shell" tool. Asked only of
  // sessions OpenCode says are running, newest messages first.
  const shells = {};
  if (active) {
    await Promise.all(Object.keys(records).map(async address => {
      const id = terminalSession(address, records, [...sessions.values()])?.id;
      if (!id || !active[id]) return;
      try {
        const r = await get(`/api/session/${encodeURIComponent(id)}/message?limit=3`);
        if (runningShell(r?.data ?? r)) shells[address] = true;
      } catch { /* Without it, the terminal just counts as working. */ }
    }));
  }
  // Whether each terminal's last turn ended because the model gave an error. Looked at once
  // after a turn: when its state changed, as a turn that fails at once is over between two looks.
  // { address: { since, error: null | { kind, message, at } } }; not there: not known (yet).
  const errors = {};
  if (active && looks) {
    await Promise.all(Object.keys(records).map(async address => {
      const id = terminalSession(address, records, [...sessions.values()])?.id;
      if (!id || active[id]) { looks.delete(address); return; }
      const at = since[address] ?? null, last = looks.get(address);
      if (last?.id === id && last.since === at) { errors[address] = { since: at, error: last.error }; return; }
      try {
        const r = fresh.has(id) ? sessions.get(id) : await get(`/api/session/${encodeURIComponent(id)}`);
        const session = r?.data ?? r;
        let error = null;
        if (session?.outcome === "failed") {
          const m = await get(`/api/session/${encodeURIComponent(id)}/message?limit=3`);
          error = turnError(m?.data ?? m);
        }
        if (session?.id === id) sessions.set(id, session);
        looks.set(address, { id, since: at, error });
        errors[address] = { since: at, error };
      } catch { /* Asked again next time. */ }
    }));
    for (const address of looks.keys()) if (!records[address]) looks.delete(address);
  }
  // Only the sessions reached this time stay remembered.
  if (cache) {
    cache.clear();
    for (const s of sessions.values()) cache.set(s.id, { session: s, active: Boolean(active?.[s.id]) });
  }
  return { jobs, records, sessions: [...sessions.values()], binary, active, shells, errors };
}

// The error that ended the latest turn (messages newest first), or null: its kind, "limit" when
// the plan or the credit is used up or asks came too fast, else "error"; a line of what the
// provider says (not its raw answer, which the error has too); and when.
const LIMIT_TYPE = /(?:usage|rate|chatgpt)[-_. ]?limit|quota/i;
const LIMIT_TEXT = /usage limit|rate.?limit|quota|too many requests|insufficient (?:funds|balance|credits?)|out of credits?/i;
export function turnError(messages) {
  const last = (Array.isArray(messages) ? messages : []).find(m => m?.type === "assistant" || m?.type === "idle");
  const e = last?.error;
  if (!e || typeof e !== "object") return null;
  const message = [...String(e.message ?? e.type ?? "The model gave an error").split("\n")[0].trim()].slice(0, 160).join("");
  const limit = LIMIT_TYPE.test(e.type ?? "") || LIMIT_TEXT.test(e.message ?? "") || e.status === 429 || e.status === 402;
  return { kind: limit ? "limit" : "error", message, at: last.time?.completed ?? last.time?.created ?? null };
}

// Newest first, as OpenCode lists them: is the latest assistant message running a shell?
export function runningShell(messages) {
  const last = (Array.isArray(messages) ? messages : []).find(m => m?.type === "assistant");
  const parts = Array.isArray(last?.content) ? last.content : [];
  return parts.some(p => p?.type === "tool" && p.name === "shell" && p.state?.status === "running");
}
