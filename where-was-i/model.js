// The list behind the panel: a row per project, from past conversations and the agents running now.
// No imports from "herdr" here: test/ runs this file with node.

export const DAYS = 7;
export const FOREVER = "forever"; // instead of a number of days
const MOST = 100; // projects
const OTHERS = 8; // earlier conversations per project
const REMEMBERED = 100; // agents whose last state is kept
const DAY = 86400000;

// "host/t7" is on machine "host"; "t7" is on this one (null).
export function machineOf(address) {
  const i = address.lastIndexOf("/");
  return i < 0 ? null : address.slice(0, i);
}

// The same folder, however it's written. Windows ignores case and takes both slashes.
export function folderKey(path) {
  const text = String(path ?? "");
  if (/^(?:[a-z]:[/\\]|\\\\)/i.test(text)) return text.replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();
  return text.replace(/\/+$/, "") || (text ? "/" : "");
}

export const keyOf = (machine, folder) => `${machine ?? ""}|${folderKey(folder)}`;
const conversationKey = (c) => `${c.app}:${c.id}`;

// Drops what an agent puts before its title: a status glyph or spinner, Codex's "[ ! ] ", and
// OpenCode's "OC | ". The first two as in the Spaces panel.
export const clean = (s) => (s ?? "")
  .replace(/^(?:\[ [!.] \] |[✋⏳]\uFE0F?(?=\s)|(?!(?:\p{Emoji}\uFE0F|[#*]\u20E3))[^\p{L}\p{N}\p{Ps}\p{Pi}\p{Emoji_Presentation}])+/u, "")
  .replace(/^OC \| /, "").replace(/\s+/g, " ").trim();

// The conversation a terminal was started to continue, or null.
export function resumedId(argv) {
  const list = Array.isArray(argv) ? argv : [];
  for (let i = 0; i < list.length; i++) {
    if (["--resume", "-r", "--session", "-s"].includes(list[i])) return list[i + 1] ?? null;
    const m = /^--(?:resume|session)=(.+)$/.exec(list[i]);
    if (m) return m[1];
  }
  return null;
}

// agents() with what the list needs of their pane and terminal.
export function describeAgents(agents, panes, terminals) {
  const paneOf = new Map(panes.map((p) => [p.pane, p])), terminalOf = new Map(terminals.map((x) => [x.address, x]));
  return agents.map((a) => {
    const app = a.app === "claude-code" || a.program?.key === "claude" ? "claude"
      : a.app === "opencode" || a.program?.key === "opencode" ? "opencode" : a.program?.key ?? a.app ?? "agent";
    const terminal = terminalOf.get(a.address);
    return {
      address: a.address, machine: machineOf(a.address), app, status: a.status, since: a.since ?? null,
      title: clean(a.title) || a.program?.name || app, folder: paneOf.get(a.pane)?.cwd ?? terminal?.cwd ?? "",
      space: a.space, spaceName: a.space_name, resumed: resumedId(terminal?.argv),
      icon: a.program?.icon ?? null, tint: Boolean(a.program?.tint),
    };
  });
}

// Whether past conversations are read from the agent's own program.
const hasHistory = (a) => !a.machine && (a.app === "claude" || a.app === "opencode");

// Conversation key -> the agent that has it open. By the title the program gives its terminal,
// else by what the terminal was started with: a later /clear leaves that behind.
export function openAgents(conversations, live) {
  const out = new Map();
  for (const a of live.filter(hasHistory)) {
    const mine = conversations.filter((c) => c.app === a.app && !out.has(conversationKey(c)));
    const titled = mine.filter((c) => clean(c.title) === a.title);
    const match = titled.find((c) => folderKey(c.folder) === folderKey(a.folder)) ?? titled[0] ?? mine.find((c) => c.id === a.resumed);
    if (match) out.set(conversationKey(match), a);
  }
  return out;
}

// What is remembered of the agents running now, on top of `seen`: a conversation's last state, and
// for programs and machines whose history isn't read, the whole row.
export function remember(seen, open, live, now) {
  const next = { ...seen };
  for (const [key, a] of open) next[key] = { status: a.status, at: a.since ?? seen[key]?.at ?? now };
  for (const a of live) {
    if (hasHistory(a) || !a.folder) continue;
    const key = `agent:${keyOf(a.machine, a.folder)}|${a.app}`;
    const { address: _address, resumed: _resumed, since, ...row } = a;
    next[key] = { ...row, at: since ?? seen[key]?.at ?? now };
  }
  return Object.fromEntries(Object.entries(next).sort(([, a], [, b]) => b.at - a.at).slice(0, REMEMBERED));
}

const baseName = (folder) => folderKey(folder).split(/[/\\]/).pop() || folder;

// The space a folder is open in: the shown one first.
export function spaceFor(folder, machine, spaces, panes) {
  const key = folderKey(folder);
  const here = spaces.filter((s) => {
    if ((s.machine ?? null) !== machine) return false;
    const tabs = new Set((s.tabs ?? []).map((tab) => tab.id));
    const folders = panes.filter((p) => tabs.has(p.tab)).map((p) => p.cwd);
    return [s.folder, ...folders].some((f) => f && folderKey(f) === key);
  });
  return here.find((s) => s.active) ?? here[0] ?? null;
}

// The rows, newest first: each project's last conversation, with its earlier ones in `others`.
// `hidden` (project -> { at, until? }) puts a project away until something happens there, or until then.
export function projects({ conversations, live, seen, spaces, panes, notes = {}, hidden = {}, home = "", days = DAYS, now }) {
  const open = openAgents(conversations, live);
  const items = conversations.map((c) => {
    const key = conversationKey(c), agent = open.get(key) ?? null, last = seen[key];
    return { ...c, key, machine: null, agent, status: agent?.status ?? last?.status ?? null,
      at: Math.max(c.updated, agent?.since ?? 0, last?.at ?? 0), icon: `icons/${c.app}.svg`, tint: true };
  });
  for (const [key, s] of Object.entries(seen)) {
    if (!s.folder) continue;
    const agent = live.find((a) => !hasHistory(a) && a.app === s.app && keyOf(a.machine, a.folder) === keyOf(s.machine, s.folder)) ?? null;
    items.push({ ...s, key, id: null, prompt: "", agent, status: agent?.status ?? s.status });
  }

  const folders = new Map();
  for (const item of items.sort((a, b) => b.at - a.at)) {
    const key = keyOf(item.machine, item.folder);
    folders.set(key, [...(folders.get(key) ?? []), item]);
  }
  // The folders open in one space are one project.
  const groups = new Map();
  for (const [key, list] of folders) {
    const [last] = list;
    const space = spaces.find((s) => s.id === last.agent?.space) ?? spaceFor(last.folder, last.machine, spaces, panes);
    const group = groups.get(space?.id ?? key);
    if (!group) groups.set(space?.id ?? key, { keys: [key], space, list });
    else {
      group.keys.push(key);
      group.list = [...group.list, ...list].sort((a, b) => b.at - a.at);
    }
  }
  const since = days === FOREVER ? -Infinity : now - days * DAY;
  // `keys` are its folders, the last used first: notes and `hidden` go by folder, as spaces come and go.
  const rows = [...groups.values()].map(({ keys, space, list: [last, ...others] }) => {
    const [key] = keys, away = hidden[key];
    return {
      key, keys, last, space, note: keys.map((k) => notes[k]).find(Boolean) ?? "", at: last.at, folder: last.folder, machine: last.machine,
      name: space?.name ?? (folderKey(last.folder) === folderKey(home) ? "~" : baseName(last.folder)),
      others: others.filter((o) => o.at >= since || o.agent).slice(0, OTHERS),
      away: Boolean(away) && last.at <= away.at && !(away.until && now >= away.until),
    };
  });
  // A note is a reminder: it keeps its project listed however old it is.
  return rows.filter((r) => r.at >= since || r.last.agent || r.note).slice(0, MOST);
}

// ---- Words -----------------------------------------------------------------------------------

const midnight = (time, plus = 0) => {
  const d = new Date(time);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + plus).getTime();
};

export function dayOf(at, now) {
  if (at >= midnight(now)) return "Today";
  if (at >= midnight(now, -1)) return "Yesterday";
  return "Earlier";
}

// When a project put away "until tomorrow" is back: at four in the morning, and past midnight the
// coming morning still counts as tomorrow.
const EARLY = 4 * 3600000;
export const tomorrow = (now) => midnight(now - EARLY, 1) + EARLY;

export function ago(at, now) {
  const m = Math.floor((now - at) / 60000);
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

// How an agent that is gone left off, or null when there is nothing to say.
export const leftOff = (status) => ({ working: "was working", blocked: "needed you", done: "finished" })[status] ?? null;

export function gitText(git) {
  if (!git) return "";
  return [git.branch, git.changed ? `${git.changed} uncommitted file${git.changed === 1 ? "" : "s"}` : "nothing uncommitted",
    git.ahead && `${git.ahead} to push`, git.behind && `${git.behind} to pull`].filter(Boolean).join(" · ");
}

// The same in short, after the branch: "±3 ↑1 ↓2".
export const gitMarks = (git) => [["±", git?.changed], ["↑", git?.ahead], ["↓", git?.behind]].filter(([, n]) => n > 0).map(([sign, n]) => sign + n).join(" ");
