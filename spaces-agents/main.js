// Workspace spaces with their agents: a copy of Herdr's Spaces panel that lists
// each space's agents beneath it. Stable colored avatars, worktrees under their
// checkout, grouped by machine when more than one is known. After a space's name,
// the repo its first terminal is in now, only where unusual: branch, ahead/behind.
// Under it, its agents with their status, their sub-agents, the OpenCode
// subagents OpenCode reports for them, and what Claude Code runs besides its turn
// (told by claude-hook.mjs). Click a space to switch, an agent to focus
// it, an OpenCode subagent to open it; right-click a space for its menu, drag to
// reorder, the chevron folds its agents, the clock lists its past conversations.

import { View, div, image, svg } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle } from "gpui-base";
import { spaces, machines, panes, agents, terminals, run, openOverlay, exec, hc, home, checking, theme, shared, setShared, watchFolder, window, layout } from "herdr";
import { childViewers, machineOf, matchJobs, modelLabel, readJobs, terminalModel, terminalSession } from "./opencode.js";
import { openTerminal, readHistory } from "./history.js";
import { claudeTasks } from "./claude.js";

// Past conversations shown under a space before "Show more".
const RECENT = 8;
// What a Claude Code agent has running, listed under it before "N more running".
const TASKS = 5;

const NO_JOBS = { jobs: [], records: {}, sessions: [], active: null };
const isOpencode = (a) => a.app === "opencode" || a.program?.key === "opencode";

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// The sidebar's rail goes by its width, not a flag: dragging its edge narrows it too.
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

// Where a space is now: its first terminal's live folder, else where it was made.
// `ps`: panes(), read once by the caller (each read copies every pane).
function place(s, ps) {
  const tabs = new Set((s.tabs ?? []).map((c) => c.id));
  return ps.find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder;
}
const rowHeight = ({ tree }) => (tree ? 28 : 30);
const RAIL_CELL = 32;
// A space's name and its git tail never shrink below this, so a short one ("api")
// stays readable instead of turning into an ellipsis next to a long branch.
const SIDE_MIN = 48;
const railCell = (el) => h_flex().flex_none().justify_center().child(el);
const where = (s, ps) => JSON.stringify([s.machine ?? null, place(s, ps)]);
const base = (path) => path.replace(/\/+$/, "").split("/").pop();
// A repo's name from its git folder: the folder holding .git, a bare repo's own
// name, or the folder holding a hidden bare repo (<project>/.bare).
const repoName = (common) => {
  if (common.endsWith("/.git")) return base(common.slice(0, -5));
  const own = base(common);
  return own === ".bare" ? base(common.slice(0, -own.length - 1)) : own.replace(/\.git$/, "");
};
// Changes made outside Herdr (an editor's save, a commit in another app): looked
// for this often, in repos the list shows, while the window is in front.
const FALLBACK = 60000;
// Places looked at together (two git runs each). All at once, a few hundred spaces
// run out of the app's open files (256 when started from the Dock on macOS) or
// past a machine core's 16 running execs, and those spaces wait for FALLBACK.
const AT_ONCE = 6;

// Both runs, finished: a place isn't done while one of its runs still holds a slot.
async function both(a, b) {
  const done = await Promise.allSettled([a, b]);
  const failed = done.find((d) => d.status === "rejected");
  if (failed) throw failed.reason;
  return done.map((d) => d.value);
}

// What a stored color name looks like on an avatar (the same in every mod
// that draws space avatars): one strong color per hue, light and dark alike.
const MARK = { ansi6: "#22a99a", ansi3: "#e3814f", ansi4: "#5b8def", ansi5: "#8b7cf6", ansi2: "#3fae6a", ansi1: "#d9649a" };

// Keep the whole leading emoji in the avatar (same rule in spaces and picker).
// Newer pictographs such as 🖥 may be drawn as emoji without VS16. A trailing
// selector, modifier or joiner can signal that we matched only part of a glyph.
const EMOJI = /^(?:[#*0-9]\uFE0F?\u20E3|\p{Regional_Indicator}{2}|(?:\p{Emoji_Presentation}|(?=[\u{1F000}-\u{1FFFF}])\p{Extended_Pictographic}|\p{Extended_Pictographic}(?=\uFE0F)|\p{Emoji_Modifier_Base}(?=\p{Emoji_Modifier}))\uFE0F?[\p{Emoji_Modifier}\u{E0020}-\u{E007F}]*(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*)(?![\p{Grapheme_Extend}\p{Emoji_Modifier}\u200D])/u;
function spaceAvatar(name) {
  return EMOJI.exec(name)?.[0] ?? ([...name][0]?.toUpperCase() ?? "?");
}

// A space speaks up only when something in it needs you.
export function glyph(status) {
  return status === "blocked" || status === "done" ? "●" : "·";
}

export function tone(t, status) {
  return t[status] ?? t.unknown;
}

// Shared with other mods (the office):
// { [parent terminal address]: [{ id, title, agent, status, viewer }] }; viewer: the
// terminal of the tab opened on that subagent, or null.
const SUBAGENTS = "opencode.subagents";
// Each OpenCode terminal's model ("provider/model"), for the office rooms' outfits.
const MODELS = "opencode.models";
// When each OpenCode terminal's session started (ms), for the office's desks.
const STARTED = "opencode.started";
// How many tokens each OpenCode terminal's session has used, for the same desks.
const TOKENS = "opencode.tokens";
// OpenCode terminals running a shell command right now ({ address: true }), so the
// office can show them waiting on it rather than thinking.
const SHELLS = "opencode.shells";
// How each OpenCode terminal's last turn ended, for the office: { address: { since, error } },
// error null or { kind: "limit" | "error", message, at }; since: the agent state it is about.
const ERRORS = "opencode.errors";
const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };
// The most urgent of some statuses, idle not counting.
const urgent = (statuses) => statuses.reduce((m, s) => ((RANK[s] ?? 0) > (RANK[m] ?? 0) ? s : m), null);
// A sub-agent without a pane isn't in agents(): its raw word, error counting as
// blocked, done as idle (the parent's done is the news). One with a pane keeps its own.
const kidStatus = (k, listed) => {
  if (listed.has(k.address)) return listed.get(k.address);
  const s = k.status;
  return s === "error" ? "blocked" : s === "done" ? "idle" : s;
};

function duration(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "<1m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

// The agent's icon from the app's program table: a one-color glyph or a picture.
function icon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

// Drops what an agent puts before its title: a status glyph or spinner and the separator
// after it ("✦  Working", "⠋ - Thinking"), and Codex's blinking "[ ! ] " / "[ . ] " mark.
// The same rule as the Agents panel.
const clean = (s) => (s ?? "").replace(/^(?:\[ [!.] \] |[✋⏳]\uFE0F?(?=\s)|(?!(?:\p{Emoji}\uFE0F|[#*]\u20E3))[^\p{L}\p{N}\p{Ps}\p{Pi}\p{Emoji_Presentation}])+/u, "").trim();

// Per tab: its first agent, else its first focused terminal, else its first terminal.
function leadPanes(all) {
  const leads = new Map();
  for (const p of all) {
    if (!p.terminal) continue;
    const current = leads.get(p.tab);
    if (!current || (!current.program?.agent && (p.program?.agent || (!current.focused && p.focused)))) leads.set(p.tab, p);
  }
  return leads;
}

// A tab someone named keeps its name; otherwise the agent's own title, when it says something.
function title(tab, l) {
  const prog = l?.program?.name;
  const live = clean(l?.title);
  const path = /^[~/]|^[A-Za-z]:\\/.test((l?.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
  const telling = live && live !== (l?.terminal ?? l?.address) && live !== prog && !path && !live.includes("@") && live.toLowerCase() !== l?.program?.key;
  return (tab.name === prog || !tab.named) && telling ? live : tab.name;
}

// An agent's state: a spinner while working, "Needs you" (or a ! when compact),
// a dot when done, a ring when idle.
function statusMark(t, status, compact = false) {
  if (status === "working") return svg("mods/workspace-chrome/spinner.svg").size(12).mx(1).flex_none().text_color(t.working).spin(900);
  if (status === "blocked" && compact) return div().size(14).flex_none().rounded(4).bg(t.blocked + "26").text_size(10.5).font_bold().text_color(t.blocked).flex().items_center().justify_center().child("!");
  if (status === "blocked") return div().flex_none().px(6).h(18).rounded(5).bg(t.blocked + "26").text_size(10.5).font_semibold().text_color(t.blocked).flex().items_center().child("Needs you");
  if (status === "idle") return div().size(7).mx(3).flex_none().rounded(4).border(1.5).border_color(t.idle ?? t.dim);
  return div().size(7).mx(3).flex_none().rounded(4).bg(status === "done" ? (t.done ?? t.dim) : t.dim + "00");
}

export default class Spaces extends View {
  init(_props, cx) {
    this.git = {}; // where() -> { name, branch, ahead, behind, repo, linked }, null: not a repo
    this.checked = {}; // where() -> when it was last looked at
    this.unsure = new Set(); // where()s git couldn't answer for (a machine away)
    this.pending = new Set(); // where()s to look at next
    this.busy = {}; // pane -> an agent working or a program in front of its shell
    this.ready = {}; // machine -> its layout was readable at the last look
    this.at = {}; // space -> its where() at the last look
    this.watching = new Map(); // local repos' pending folder watches
    // Spaces made while this runs wait (at most a moment) for their git, so a
    // worktree appears under its repo instead of jumping there.
    this.shown = new Set(spaces().map((s) => s.id));
    this.born = {};
    this.pressed = null;
    this.over = null;
    this.scroll = ScrollHandle.new(); // the list's position: the active space is brought into view through it
    this.activeAt = -1; // the active space's place among the list's children (headers and rows), -1 when not drawn
    this.machines = [];
    try {
      this.reconnecting = JSON.parse(localStorage.getItem("machines.reconnecting") ?? "{}");
      if (!this.reconnecting || typeof this.reconnecting !== "object" || Array.isArray(this.reconnecting)) this.reconnecting = {};
      for (const state of Object.values(this.reconnecting)) state.busy = false;
    } catch { this.reconnecting = {}; }
    try { this.folded = new Set(JSON.parse(localStorage.getItem("machines.folded") ?? "[]")); } catch { this.folded = new Set(); }
    // Spaces whose agents are folded away.
    try { this.agentsFolded = new Set(JSON.parse(localStorage.getItem("spaces.agentsFolded") ?? "[]")); } catch { this.agentsFolded = new Set(); }
    this.crew = new Map(); // space -> its top-level agents, rebuilt each render
    this.past = new Map(); // space -> its shown past conversations: { items (null: loading), failed, all }
    this.ocJobs = new Map(); // parent terminal address -> its OpenCode subagent jobs
    // Per machine (null: this one): its OpenCode's jobs, the command that reached it, failures.
    this.oc = new Map();
    this.ocBinary = new Map();
    this.ocSessions = new Map(); // per machine: its sessions, kept between looks (see readJobs)
    this.ocLooks = new Map(); // per machine: how its terminals' last turns ended (see readJobs)
    this.ocStates = null; // the OpenCode agents' states at the last look
    this.ocErrors = [];
    if (!checking()) {
      this.refreshOpencode(cx);
      cx.timer.every(3000, (cx) => this.refreshOpencode(cx));
    }
    this.refreshMachines(cx);
    // How long each agent has been in its state.
    cx.timer.every(30000, (cx) => cx.notify());
    cx.timer.every(15000, cx => this.refreshMachines(cx));
    // Refresh only when the refs could have changed (see `due`).
    cx.timer.every(250, (cx) => this.checkNew(cx));
  }

  checkNew(cx) {
    const now = Date.now();
    const sp = spaces();
    for (const s of sp) if (!this.shown.has(s.id)) this.born[s.id] ??= now;
    const due = this.due(now, sp, panes());
    if (due.size) this.refreshGit(due, cx);
    if (sp.some((s) => !this.shown.has(s.id)) || this.orderingDue(now)) cx.notify();
    // A turn that just ended may have failed: look now, not at the next poll.
    if (!this.ocLoading && this.ocStates !== null && window()?.active && this.ocStates !== this.opencodeStates()) this.refreshOpencode(cx);
  }

  opencodeStates() {
    return agents().filter(isOpencode).map((a) => `${a.address} ${a.since}`).join("\n");
  }

  // Places whose git could have changed: new ones (a new space, a cd), where a
  // command or an agent's turn just ended (a checkout, a commit, edits), those on
  // a machine that is back, and repos in view whose fallback is due.
  due(now, sp, ps) {
    // Moved there: what it knew of that place may be old.
    const at = {};
    for (const s of sp) at[s.id] = where(s, ps);
    const keys = new Set(Object.values(at).filter((k) => JSON.parse(k)[1]));
    for (const k of Object.keys(this.git)) if (!keys.has(k)) {
      delete this.git[k];
      delete this.checked[k];
      this.unsure.delete(k);
    }
    const repos = new Set(Object.values(this.git).filter(Boolean).map((g) => g.repo));
    for (const [repo, pending] of this.watching) if (!repos.has(JSON.stringify([null, repo]))) {
      this.watching.delete(repo);
      pending.cancel();
    }
    const due = new Set([...keys].filter((k) => !(k in this.git)));
    for (const [id, k] of Object.entries(at)) if (this.at[id] && this.at[id] !== k && keys.has(k)) due.add(k);
    this.at = at;
    const spaceOf = {};
    for (const s of sp) for (const t of s.tabs ?? []) spaceOf[t.id] = s;
    const busy = {};
    for (const p of ps) {
      if (!p.terminal || !spaceOf[p.tab]) continue;
      busy[p.pane] = p.status === "working" || !(p.program?.shell || p.program?.agent);
      if (this.busy[p.pane] && !busy[p.pane]) this.sameRepo(at[spaceOf[p.tab].id], keys).forEach((k) => due.add(k));
    }
    this.busy = busy;
    for (const m of machines()) {
      const ready = m.layout === "ready";
      if (ready && this.ready[m.name] === false) for (const k of keys) if (JSON.parse(k)[0] === m.name) due.add(k);
      this.ready[m.name] = ready;
    }
    if (window().active) {
      for (const k of keys) {
        const asks = this.git[k] || this.unsure.has(k);
        if (asks && !this.folded.has(JSON.parse(k)[0]) && now - (this.checked[k] ?? 0) > FALLBACK) due.add(k);
      }
    }
    return due;
  }

  // `key` and the other places in its repo (a commit there moves their ahead/behind).
  sameRepo(key, keys) {
    const repo = this.git[key]?.repo;
    return [key, ...(repo ? [...keys].filter((k) => this.git[k]?.repo === repo) : [])];
  }

  // OpenCode's running subagents, on the machines running an OpenCode terminal.
  // One look at a time, and none while the window is in the background (it catches
  // up within a poll of coming back).
  refreshOpencode(cx) {
    cx.spawn(async (cx) => {
      if (this.ocLoading || !window()?.active) return;
      this.ocLoading = true;
      try {
        this.ocStates = this.opencodeStates();
        const list = agents().filter(isOpencode);
        const addresses = list.map((a) => a.address);
        const since = Object.fromEntries(list.map((a) => [a.address, a.since ?? null]));
        // A machine the list already shows as away isn't asked (or reported) again;
        // until the list has loaded, no other machine is.
        const away = (m) => !this.machinesKnown || this.machines.some((k) => k.name === m && k.state !== "connected");
        const others = [...new Set(addresses.map(machineOf))].filter((m) => !m || !away(m));
        const results = await Promise.all(others.map(async (machine) => {
          if (!this.ocSessions.has(machine)) this.ocSessions.set(machine, new Map());
          if (!this.ocLooks.has(machine)) this.ocLooks.set(machine, new Map());
          try {
            const data = await readJobs((command, args, options) => command === "hc" ? hc(args) : exec(command, args, { ...options, on: machine }),
              addresses, machine ? "" : home(), { machine, binary: this.ocBinary.get(machine), cache: this.ocSessions.get(machine),
                since, looks: this.ocLooks.get(machine) });
            if (data.binary) this.ocBinary.set(machine, data.binary);
            return { machine, data, error: null };
          } catch (error) { return { machine, data: NO_JOBS, error: String(error) }; }
        }));
        this.oc = new Map(results.map((r) => [r.machine, r.data]));
        this.ocErrors = results.filter((r) => r.error).map((r) => r.machine);
        this.publish();
      } finally { this.ocLoading = false; cx.notify(); }
    });
  }

  // Each OpenCode terminal's subagent jobs, matched only where exactly one terminal holds the root session.
  matchOpencode(list) {
    const out = new Map();
    for (const [machine, d] of this.oc) {
      for (const [address, jobs] of matchJobs(d.jobs, d.sessions, d.records, list, d.active, machine)) out.set(address, jobs);
    }
    return out;
  }

  // Other mods (the office) show the subagents too; written only when they change.
  publish() {
    const out = {};
    for (const [address, jobs] of this.matchOpencode(agents()))
      out[address] = jobs.map((j) => ({ id: j.id, title: j.title, agent: j.agent ?? null, status: j.status, viewer: j.viewer ?? null }));
    const text = JSON.stringify(out);
    if (text !== this.published) {
      this.published = text;
      setShared(SUBAGENTS, out);
    }
    const models = {}, started = {}, used = {};
    for (const a of agents()) {
      if (!isOpencode(a)) continue;
      const d = this.ocFor(a.address);
      const m = terminalModel(a.address, d.records, d.sessions);
      const full = [m?.providerID, m?.id].filter(Boolean).join("/");
      if (full) models[a.address] = full;
      const session = terminalSession(a.address, d.records, d.sessions);
      const created = session?.time?.created;
      if (Number.isFinite(created)) started[a.address] = created;
      const t = session?.tokens;
      const total = t ? (t.input ?? 0) + (t.output ?? 0) + (t.reasoning ?? 0) + (t.cache?.read ?? 0) + (t.cache?.write ?? 0) : 0;
      if (total > 0) used[a.address] = total;
    }
    // Rounded to thousands, so it isn't written on every message.
    for (const k of Object.keys(used)) used[k] = Math.round(used[k] / 1000) * 1000;
    const usedText = JSON.stringify(used);
    if (usedText !== this.publishedTokens) {
      this.publishedTokens = usedText;
      setShared(TOKENS, used);
    }
    const startedText = JSON.stringify(started);
    if (startedText !== this.publishedStarted) {
      this.publishedStarted = startedText;
      setShared(STARTED, started);
    }
    const modelText = JSON.stringify(models);
    if (modelText !== this.publishedModels) {
      this.publishedModels = modelText;
      setShared(MODELS, models);
    }
    const shells = {};
    for (const d of this.oc.values()) Object.assign(shells, d.shells ?? {});
    const shellText = JSON.stringify(shells);
    if (shellText !== this.publishedShells) {
      this.publishedShells = shellText;
      setShared(SHELLS, shells);
    }
    const errors = {};
    for (const d of this.oc.values()) Object.assign(errors, d.errors ?? {});
    const errorText = JSON.stringify(errors);
    if (errorText !== this.publishedErrors) {
      this.publishedErrors = errorText;
      setShared(ERRORS, errors);
    }
  }

  ocFor(address) {
    return this.oc.get(machineOf(address)) ?? NO_JOBS;
  }

  // How to start OpenCode for a viewer tab. Elsewhere the command found for the API may
  // be relative to that machine's home, so reuse what the parent was started with.
  opencodeCommand(address) {
    const machine = machineOf(address);
    if (!machine) return this.opencodeFor(null);
    const first = this.ocFor(address).records[address]?.foreground?.argv?.[0];
    return /(?:^|[/\\])opencode(?:\.exe|\.cmd)?$/i.test(first ?? "") ? first : "opencode";
  }

  // The same without a terminal to go by.
  opencodeFor(machine) {
    return (!machine && this.ocBinary.get(null)) || "opencode";
  }

  modelBadge(t, model) {
    const full = [model?.providerID, model?.id].filter(Boolean).join("/");
    // It gives way before the name does.
    return div().flex_initial().min_w(24).max_w(110).truncate().px(5).py(1).rounded(4)
      .bg(t.raised).text_size(10).text_color(t.muted).tooltip(full)
      .child(modelLabel(model));
  }

  refreshMachines(cx) {
    cx.spawn(async cx => {
      try { const r = await hc(["machine", "ls", "--json"]); if (r.code === 0) { this.machines = (JSON.parse(r.stdout).machines ?? []).filter((m) => !m.temporary); this.machinesKnown = true; } } catch {}
      cx.notify();
    });
  }

  rebuilt(machine) {
    return machine?.state === "unreachable" && /^a different core answers there \("[^"]+"\)$/.test(machine.why ?? "");
  }

  reconnect(machine, cx) {
    const name = machine.name;
    if (this.reconnecting[name]?.busy) return;
    const state = this.reconnecting[name] ??= { machine, removed: false };
    state.busy = true;
    state.error = null;
    localStorage.setItem("machines.reconnecting", JSON.stringify(this.reconnecting));
    cx.notify();
    cx.spawn(async cx => {
      try {
        const ask = async args => {
          const r = await hc([...args, "--json"]);
          if (r.code !== 0) {
            let error;
            try { error = JSON.parse(r.stdout || r.stderr).error?.message; } catch {}
            throw new Error(error || r.stderr || r.stdout || "Couldn't connect.");
          }
        };
        if (!state.removed) {
          await ask(["machine", "rm", name]);
          state.removed = true;
          localStorage.setItem("machines.reconnecting", JSON.stringify(this.reconnecting));
        }
        const args = ["machine", "add"];
        if (machine.via) args.push("--via", machine.target);
        else args.push(machine.target);
        args.push("--name", name);
        if (machine.session) args.push("--session", machine.session);
        if (machine.temporary) args.push("--temp");
        await ask(args);
        this.folded.delete(name);
        localStorage.setItem("machines.folded", JSON.stringify([...this.folded]));
        delete this.reconnecting[name];
      } catch (e) {
        state.error = String(e.message ?? e);
        state.busy = false;
      }
      localStorage.setItem("machines.reconnecting", JSON.stringify(this.reconnecting));
      this.refreshMachines(cx);
      cx.notify();
    });
  }

  // One look at a time, each place once however often it was asked for meanwhile.
  refreshGit(keys, cx) {
    for (const k of keys) this.pending.add(k);
    if (this.refreshing) return;
    this.refreshing = true;
    cx.spawn(async (cx) => {
      while (this.pending.size) {
        const keys = [...this.pending];
        this.pending.clear();
        let next = 0;
        await Promise.all(Array.from({ length: Math.min(AT_ONCE, keys.length) }, async () => {
          while (next < keys.length) await this.check(keys[next++], cx);
        }));
      }
      this.refreshing = false;
      cx.notify();
    });
  }

  // One place's git: branch, ahead/behind, its repo.
  async check(key, cx) {
    const [on, cwd] = JSON.parse(key);
    this.checked[key] = Date.now();
    this.unsure.delete(key);
    try {
      // Ref-only reads avoid scanning the worktree or waking its index watch.
      // Two reads: a folder name may itself contain a newline.
      const [r, common] = await both(
        exec("git", ["rev-parse", "--path-format=absolute", "--show-toplevel"], { cwd, on }),
        exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd, on }),
      );
      if (r.code !== 0 || common.code !== 0) {
        // Only git's own "no" is remembered as no repo; anything else is asked again.
        if (!/not a git repository/i.test(r.code !== 0 ? r.stderr : common.stderr)) {
          this.unsure.add(key);
          this.git[key] ??= null;
        } else this.git[key] = null;
        return;
      }
      // The repo's own .git folder names it; a worktree's top differs from it.
      const top = r.stdout.replace(/\n$/, ""), repo = common.stdout.replace(/\n$/, "");
      const [branch, counts] = await both(
        exec("git", ["symbolic-ref", "-q", "HEAD"], { cwd, on }),
        exec("git", ["rev-list", "--left-right", "--count", "HEAD...@{upstream}"], { cwd, on }),
      );
      const name = repoName(repo);
      const [ahead, behind] = counts.code === 0 ? counts.stdout.trim().split(/\s+/).map(Number) : [0, 0];
      const info = { name, branch: branch.code === 0 ? branch.stdout.trim().replace(/^refs\/heads\//, "") : "(detached)", ahead, behind, repo: JSON.stringify([on, repo]), linked: repo !== `${top}/.git` };
      this.git[key] = info;
      if (!on) this.watch(repo, cx);
    } catch {
      // Couldn't ask (the machine is away): keep what it showed, look again later.
      this.git[key] ??= null;
      this.unsure.add(key);
    }
  }

  watch(repo, cx) {
    if (this.watching.has(repo)) return;
    const pending = watchFolder(repo);
    this.watching.set(repo, pending);
    cx.spawn(async (cx) => {
      let current = pending;
      try {
        for (;;) {
          await current;
          if (this.watching.get(repo) !== current) return;
          const mine = JSON.stringify([null, repo]);
          const keys = Object.keys(this.git).filter((k) => this.git[k]?.repo === mine);
          if (!keys.length) break;
          this.refreshGit(keys, cx);
          current = watchFolder(repo);
          this.watching.set(repo, current);
        }
      } catch {}
      if (this.watching.get(repo) === current) this.watching.delete(repo);
    });
  }

  menu(w) {
    // A popup is as tall as its items; height is only the most.
    openOverlay({ mod: "menu", kind: "popup", width: 200, height: 260, props: { tab: "space", target: { id: w.id } } });
  }

  orderingDue(now) {
    return this.ordering && now - this.ordering.at >= 1000
      && this.ordering.machines.every(name => machines().some(m => m.name === name && m.layout === "ready"));
  }

  // Spaces in order, each worktree space moved under its main checkout's.
  ordered() {
    const sp = spaces(), ps = panes();
    const ready = (w) => this.shown.has(w.id) || where(w, ps) in this.git || Date.now() - (this.born[w.id] ??= Date.now()) > 1500;
    for (const w of sp) if (!this.shown.has(w.id) && ready(w)) this.shown.add(w.id);
    const list = sp.map((w, i) => ({ w, i, g: this.git[where(w, ps)] ?? null }));
    const mains = new Set(list.filter((r) => r.g && !r.g.linked).map((r) => r.g.repo));
    const nested = (r) => r.g?.linked && mains.has(r.g.repo);
    const out = [];
    const placed = new Set(); // repos whose worktrees are listed (under the first of its spaces)
    for (const r of list) {
      if (nested(r)) continue;
      out.push({ ...r, tree: null });
      if (!r.g || r.g.linked || placed.has(r.g.repo)) continue;
      placed.add(r.g.repo);
      const kids = list.filter((k) => nested(k) && k.g.repo === r.g.repo);
      kids.forEach((k, n) => out.push({ ...k, tree: n === kids.length - 1 ? "└─" : "├─" }));
    }
    // Simulate the batch so later indexes include earlier moves. An attempted
    // write can lose a sync conflict: allow the echo to settle before retrying.
    const order = sp.map(w => w.id);
    const target = out.map(r => r.w.id);
    const key = JSON.stringify([order, target, machines()]);
    if (order.every((id, i) => id === target[i])) {
      this.ordering = null;
    } else if (this.ordering?.key !== key || this.orderingDue(Date.now())) {
      const moved = new Set();
      this.ordering = { key, at: Date.now(), machines: [] };
      for (let i = 0; i < out.length; i++) {
        const from = order.indexOf(out[i].w.id);
        if (from === i) continue;
        run("space.move", { id: out[i].w.id, index: i + 1 });
        moved.add(out[i].w.machine ?? null);
        order.splice(i, 0, order.splice(from, 1)[0]);
      }
      this.ordering.machines = [...moved];
    }
    return out.filter(r => this.shown.has(r.w.id));
  }

  // The rows, under a header per machine once one isn't this computer.
  grouped(t, collapsed) {
    const rows = this.ordered();
    const draw = (r) => (collapsed ? this.compact(r, t) : this.withAgents(r, t));
    // Where the active space's row lands among the children this returns: the list scrolls by its direct
    // children, and machine headers, login notes and loading rows count too.
    this.activeAt = -1;
    let before = 0;
    const remote = [...new Set([...rows.map(r => r.w.machine).filter(Boolean), ...this.machines.map(m => m.name), ...Object.keys(this.reconnecting)])].sort();
    const loading = m => {
      const layout = machines().find(k => k.name === m)?.layout;
      return layout === "loading" || (!layout && this.machines.some(k => k.name === m && k.state === "connected"))
        || spaces().some(s => (s.machine ?? null) === m && !this.shown.has(s.id));
    };
    const loadingRow = m => h_flex().id(`machine-loading-${m ?? "local"}`).h(28).flex_none().px(collapsed ? 0 : 8).items_center().when(collapsed, el => el.justify_center()).text_size(12).text_color(t.dim).child(collapsed ? "…" : "Loading…");
    if (!remote.length) {
      if (loading(null) && !rows.length) return [loadingRow(null)];
      this.activeAt = rows.findIndex(r => r.w.active);
      return rows.map(draw);
    }
    const machineNames = [null, ...remote];
    return machineNames.flatMap((m) => {
      const mine = rows.filter((r) => (r.w.machine ?? null) === m);
      const repair = this.reconnecting[m];
      const machine = this.machines.find(k => k.name === m) ?? repair?.machine;
      const connected = !m || machine?.state === "connected";
      const rebuilt = this.rebuilt(machine) || !!repair;
      const login = machine?.state === "needs_login" ? `hc machine login ${m}` : null;
      const folded = this.folded.has(m);
      const icon = svg(`mods/workspace-chrome/${m ? "server" : "monitor"}.svg`).size(13).flex_none();
      const badge = div().absolute().right(-3).bottom(-2).size(6).rounded(3).border_1().border_color(t.chrome).bg(connected ? t.ansi2 : t.dim);
      const head = h_flex().id(`machine-${m ?? "local"}`).h(26).flex_none().px(collapsed ? 0 : 8).gap(7).items_center().text_size(11).text_color(t.dim)
        .when(collapsed, el => el.mt(4).w(RAIL_CELL).justify_center().rounded(6).tooltip(login ? `${m} needs a login: run ${login}. Click for Copy.` : m ? `${m} · ${connected ? "connected" : (machine?.state ?? "asleep").replace(/_/g, " ")}` : "This computer"))
        .cursor_pointer().hover(s => s.bg(t.hover))
        .on_click((_e, cx) => {
          if (collapsed && login) { run("app.settings", { section: "machines" }); return; }
          folded ? this.folded.delete(m) : this.folded.add(m);
          localStorage.setItem("machines.folded", JSON.stringify([...this.folded]));
          cx.notify();
        })
        .when(machine?.keeps_running_after_logout === false, el => el.child(div().id(`machine-logout-${m}`)
          .flex_none().text_color(t.blocked).tooltip("Agents stop when you disconnect. Click for the fix.")
          .on_click((_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "machine-add", kind: "dialog", width: 560 }); }).child("⚠")))
        .when(!collapsed, el => el.child(icon))
        .when(collapsed, el => el.child(div().relative().flex_none().child(icon).when(Boolean(m), el => el.child(badge))))
        .when(!collapsed, el => el.child(div().flex_1().truncate().child(m ?? "This computer"))
          .when(!connected && !rebuilt && !login, el => el.child(div().flex_none().child((machine?.state ?? "asleep").replace(/_/g, " "))))
          .when(rebuilt, el => el.child(h_flex().flex_none().gap(3).items_center()
            .child(div().max_w(140).truncate().child(repair?.error || "rebuilt ·"))
            .child(div().id(`machine-connect-${m}`).text_color(repair?.error ? t.blocked : t.muted)
              .hover(s => s.text_color(t.foreground))
              .tooltip(repair?.error || "This machine was rebuilt or replaced. Click to connect to the new one.")
              .on_click((_e, cx) => { cx.stop_propagation(); this.reconnect(machine, cx); })
              .child(repair?.busy ? "Connecting…" : "Connect"))))
          .when(connected, el => el.child(div().id(`machine-add-${m ?? "local"}`).flex_none().px(4).rounded(4).hover(s => s.bg(t.hover).text_color(t.foreground))
            .on_click((_e, cx) => { cx.stop_propagation(); run("space.new", { machine: m ?? "" }); }).child("+")))
          .child(div().size(6).rounded(3).flex_none().bg(connected ? t.ansi2 : t.dim))
          .child(svg(`mods/workspace-chrome/chevron-${folded ? "right" : "down"}.svg`).size(11).flex_none()));
      const empty = h_flex().id(`machine-new-${m ?? "local"}`).h(28).flex_none().px(collapsed ? 0 : 8).gap(7).items_center().rounded(7)
        .text_size(12).text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground))
        .on_click(() => run("space.new", { machine: m ?? "" }))
        .when(collapsed, el => el.w(RAIL_CELL).rounded(6).justify_center().tooltip(`New space on ${m ?? "this computer"}`)
          .child(h_flex().size(18).rounded(5).border_1().border_color(t.dim).items_center().justify_center()
            .child(svg("mods/workspace-chrome/plus.svg").size(10))))
        .when(!collapsed, el => el.child(svg("mods/workspace-chrome/plus.svg").size(12)).child("New space there"));
      if (!collapsed && rebuilt) { before += 1; return [head]; }
      const cell = collapsed ? railCell : (el) => el;
      const guidance = !collapsed && login ? [v_flex().px(8).pb(6).gap(3).flex_none()
        .child(div().text_size(11).text_color(t.blocked).child("needs a login: run"))
        .child(h_flex().gap(5).items_center()
          .child(div().flex_1().min_w(0).truncate().tooltip(login).text_size(11).text_color(t.muted).child(login))
          .child(div().id(`machine-login-copy-${m}`).flex_none().px(5).py(2).rounded(4)
            .text_size(11).text_color(t.foreground).bg(t.raised).cursor_pointer().hover(s => s.bg(t.hover))
            .on_click((_e, cx) => { cx.stop_propagation(); cx.write_to_clipboard(login); this.copiedLogin = login; cx.notify(); })
            .child(this.copiedLogin === login ? "Copied" : "Copy")))] : [];
      const items = [cell(head), ...guidance, ...(folded ? [] : mine.length ? mine.map(draw) : [loading(m) ? loadingRow(m) : cell(empty)])];
      const first = folded ? -1 : mine.findIndex(r => r.w.active);
      if (first >= 0) this.activeAt = before + 1 + guidance.length + first;
      before += items.length;
      return items;
    });
  }

  // Only what's unusual, after the name: "herdr \u00b7 spike \u21912 \u21931". The repo or
  // branch goes when the name already says it (a worktree is named after its branch),
  // and master/main go: nearly every space is on one. When the row is full, it
  // and the name both start from their text's width and give way in proportion.
  gitTail(g, tree, name, t) {
    const raw = g.branch ?? "detached";
    const fullName = name.toLowerCase();
    const emoji = EMOJI.exec(name)?.[0];
    const label = emoji ? name.slice(emoji.length).trim().toLowerCase() : fullName;
    const same = (a) => {
      const text = a.toLowerCase();
      return text === fullName || text === label;
    };
    const branch = same(raw) || raw === "master" || raw === "main" ? "" : raw;
    const repo = tree || same(g.name) ? "" : g.name;
    const where = [repo, branch].filter(Boolean).join(" \u00b7 ");
    return h_flex()
      .flex_auto()
      .min_w(where ? SIDE_MIN : 0)
      .gap(5)
      .justify_end()
      .items_center()
      .text_size(11.5)
      .text_color(t.dim)
      .when(Boolean(where), (el) => el.child(div().min_w(0).truncate().child(where)))
      .when(g.ahead > 0, (el) => el.child(div().flex_none().text_color(t.ansi2).child(`\u2191${g.ahead}`)))
      .when(g.behind > 0, (el) => el.child(div().flex_none().text_color(t.ansi1).child(`\u2193${g.behind}`)));
  }

  // Who's working where: each space's top-level agents, labels, sub-agents.
  // Read once a render (each host read copies the whole list).
  gatherAgents() {
    let list = agents();
    this.listed = new Map(list.map((a) => [a.address, a.status]));
    this.terms = terminals();
    this.now = Date.now();
    this.ocJobs = this.matchOpencode(list);
    this.claudeJobs = claudeTasks(this.terms, list);
    // A tab viewing an OpenCode subagent shows as that subagent, under its parent.
    const viewers = childViewers(this.ocJobs);
    // OpenCode's session status wins when a terminal keeps a stale "working"
    // after its session stopped. Blocked and done stay.
    list = list.map((a) => {
      const d = this.ocFor(a.address);
      if (!d.active) return a;
      const session = terminalSession(a.address, d.records, d.sessions);
      return session && a.status === "working" && !d.active[session.id] ? { ...a, status: "idle" } : a;
    });
    // A kept sub-agent (one with a pane) is in agents() too: it shows under its parent.
    const nested = new Set(list.flatMap((a) => this.tree(a.address).map((s) => s.t.address)));
    const top = list.filter((a) => !nested.has(a.address) && !viewers.has(a.address));
    const perTab = new Map();
    for (const a of top) perTab.set(a.tab, (perTab.get(a.tab) ?? 0) + 1);
    const leads = leadPanes(panes());
    const tabs = new Map(spaces().flatMap((s) => s.tabs ?? []).map((tab) => [tab.id, tab]));
    this.labels = new Map(top.map((a) => {
      const tab = tabs.get(a.tab);
      const many = perTab.get(a.tab) > 1;
      const text = tab ? title(many ? { ...tab, named: false } : tab, many ? a : leads.get(a.tab)) : (clean(a.title) || a.tab_name);
      // An automatic tab number says nothing: the program's name does.
      return [a.address, !text || /^\d+$/.test(text) ? (a.program?.name || a.tab_name) : text];
    }));
    this.crew = new Map();
    for (const a of top) {
      if (!this.crew.has(a.space)) this.crew.set(a.space, []);
      this.crew.get(a.space).push(a);
    }
  }

  // Live sub-agents of `addr`, depth first, each with the tree lines in front of it.
  tree(addr, lead = []) {
    const kids = this.terms.filter((k) => k.parent === addr && k.state === "live");
    return kids.flatMap((k, i) => {
      const last = i === kids.length - 1;
      return [{ t: k, lines: [...lead, last ? "└" : "├"] }, ...this.tree(k.address, [...lead, last ? "" : "│"])];
    });
  }

  // A space's row with its agents beneath, as one child of the list so the list's
  // scrolling to the active space counts it once.
  withAgents(r, t) {
    const crew = this.crew.get(r.w.id) ?? [];
    const past = this.pastRows(r, t);
    if (!crew.length) return past.length ? v_flex().id(`space-group-${r.w.id}`).flex_none().child(this.row(r, t)).children(past) : this.row(r, t);
    // Most urgent first: needs you, done, working, then idle at the bottom; ties keep
    // tab order. An agent counts as busy as its busiest helper, but a helper's done
    // is only its own news, so it doesn't lift its parent.
    const rank = ({ a, subs, oc, cl }) => Math.max(RANK[a.status] ?? 0,
      ...subs.map((s) => { const st = kidStatus(s.t, this.listed); return RANK[st === "done" ? "idle" : st] ?? 0; }),
      ...[...oc, ...cl].map((j) => RANK[j.status] ?? 0));
    const kids = crew.map((a) => ({ a, subs: this.tree(a.address), oc: this.ocJobs.get(a.address) ?? [], cl: this.claudeJobs.get(a.address) ?? [] }))
      .map((k) => ({ ...k, rank: rank(k) }))
      .sort((x, y) => y.rank - x.rank);
    const statuses = kids.flatMap(({ a, subs, oc, cl }) => [a.status, ...subs.map((s) => kidStatus(s.t, this.listed)), ...[...oc, ...cl].map((j) => j.status)]);
    // Background commands (idle) aren't agents, so they don't count as some.
    const count = kids.reduce((n, k) => n + 1 + k.subs.length + k.oc.length + k.cl.filter((j) => j.status === "working").length, 0);
    const open = !this.agentsFolded.has(r.w.id);
    // Agent names line up with the space's name (after its avatar, or a worktree's branch icon).
    const pad = r.tree ? 52 : 35;
    return v_flex().id(`space-group-${r.w.id}`).flex_none()
      .child(this.row(r, t, { count, top: urgent(statuses), open }))
      .when(open, (el) => el.children(kids.flatMap(({ a, subs, oc, cl }) => [
        this.agentRow(a, t, pad),
        ...subs.map((s) => this.subRow(s, t, pad)),
        ...oc.map((j) => this.opencodeRow(j, a, t, pad)),
        ...cl.slice(0, TASKS).map((j) => this.claudeRow(j, a, t, pad)),
        ...(cl.length > TASKS ? [this.claudeRow({ id: "more", kind: "more", title: `${cl.length - TASKS} more running` }, a, t, pad)] : []),
      ])))
      .children(past);
  }

  // Shows or hides a space's past conversations, read anew each time they're shown.
  togglePast(w, cx) {
    if (this.past.delete(w.id)) return cx.notify();
    const state = { items: null, failed: [], all: false };
    this.past.set(w.id, state);
    cx.notify();
    const machine = w.machine ?? null;
    const tabs = new Set((w.tabs ?? []).map((tab) => tab.id));
    const folders = [w.folder || (machine ? "" : home()), ...panes().filter((p) => tabs.has(p.tab)).map((p) => p.cwd)];
    cx.spawn(async (cx) => {
      try {
        Object.assign(state, await readHistory((command, args, options) => exec(command, args, { ...options, on: machine }),
          folders, { machine, home: home(), binary: this.ocBinary.get(machine) }));
      } catch { Object.assign(state, { items: [], failed: ["past conversations"] }); }
      cx.notify();
    });
  }

  pastRows({ w, tree }, t) {
    const state = this.past.get(w.id);
    if (!state) return [];
    const pad = tree ? 52 : 35;
    const note = (text) => h_flex().pl(pad).pr(8).h(24).flex_none().items_center().text_size(11).text_color(t.dim).child(div().min_w(0).truncate().child(text));
    if (!state.items) return [note("Loading past conversations…")];
    const list = agents(), oc = this.oc.get(w.machine ?? null) ?? NO_JOBS;
    const shown = state.all ? state.items : state.items.slice(0, RECENT);
    const more = state.items.length - shown.length;
    return [
      note(state.items.length ? "Past conversations" : "No past conversations in this folder"),
      ...(state.failed.length ? [note(`Couldn't read ${state.failed.join(" or ")}`)] : []),
      ...shown.map((item) => this.pastRow(item, w, openTerminal(item, w, list, oc, clean), t, pad)),
      ...(more > 0 ? [h_flex().id(`past-more-${w.id}`).pl(pad).pr(8).h(24).flex_none().items_center().rounded(8).text_size(11.5).text_color(t.dim)
        .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => { state.all = true; cx.notify(); })
        .child(`Show ${more} more`)] : []),
    ];
  }

  // A past conversation: a click continues it in a new tab, or shows the tab it's already open in.
  pastRow(item, w, open, t, pad) {
    return h_flex().id(`past-${w.id}-${item.app}-${item.id}`).pl(pad).pr(8).h(24).flex_none().gap(8).items_center().rounded(8).text_size(12)
      .cursor_pointer().hover((s) => s.bg(t.hover))
      .tooltip(`${item.title}\n${open ? "Open now: show its tab" : `Continue in a new ${item.app === "claude" ? "Claude Code" : "OpenCode"} tab`}`)
      .on_click((_e, cx) => {
        if (open) return run("pane.focus", { terminal: open });
        // Claude finds a conversation only from the folder it was started in.
        run("tab.new", { space: w.id, folder: item.folder,
          argv: item.app === "claude" ? ["claude", "--resume", item.id] : [this.opencodeFor(w.machine ?? null), "--session", item.id] });
        this.past.delete(w.id);
        cx.notify();
      })
      .child(svg(`icons/${item.app}.svg`).size(13).flex_none().text_color(t.dim))
      .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(item.title))
      .child(div().flex_none().text_size(11).text_color(t.dim).child(open ? "open" : duration(this.now - item.updated)));
  }

  // The clock on a space's row.
  pastButton(w, t) {
    const open = this.past.has(w.id);
    return div().id(`space-past-${w.id}`).flex_none().size(18).flex().items_center().justify_center().rounded(4)
      .text_color(open ? t.foreground : t.dim)
      .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(open ? "Hide past conversations" : "Past conversations")
      // As on the fold's chevron: neither a drag nor a select.
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_mouse_up("left", (_e, cx) => {
        cx.stop_propagation();
        this.pressed = null;
        this.over = null;
        this.togglePast(w, cx);
      })
      .child(svg("mods/workspace-chrome/clock.svg").size(12).flex_none());
  }

  agentRow(a, t, pad) {
    const pic = icon(a.program, 14, t.foreground);
    const quiet = a.status === "idle" && !a.focused;
    const d = this.ocFor(a.address);
    const model = isOpencode(a) ? terminalModel(a.address, d.records, d.sessions) : null;
    return h_flex().id(`agent-${a.address}`).pl(pad).pr(8).h(26).flex_none().gap(8).items_center().rounded(8).text_size(12.5)
      .when(a.focused, (el) => el.bg(t.raised))
      .cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click(() => run("pane.focus", { pane: a.pane }))
      .when(Boolean(pic), (el) => el.child(pic))
      .child(div().flex_1().min_w(SIDE_MIN).truncate().text_color(quiet ? t.muted : t.foreground).child(this.labels.get(a.address) ?? ""))
      .when(Boolean(modelLabel(model)), (el) => el.child(this.modelBadge(t, model)))
      .when(a.since != null, (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(duration(this.now - a.since))))
      .child(statusMark(t, a.status));
  }

  // A sub-agent terminal, under the agent that started it.
  subRow(s, t, pad) {
    const k = s.t;
    const pic = icon(k.program, 13, t.foreground);
    return h_flex().id(`agent-sub-${k.address}`).pl(pad + 4).pr(8).h(24).flex_none().items_center().rounded(8).text_size(12)
      .cursor_pointer().hover((el) => el.bg(t.hover))
      .on_click(() => (this.listed.has(k.address) ? run("pane.focus", { terminal: k.address }) : run("terminal.peek", { terminal: k.address })))
      .children(s.lines.map((l) => div().self_start().mt(-4).w(9).h(16).mr(4).flex_none()
        .when(Boolean(l), (el) => el.border_l(1.5).border_color(t.input))
        .when(l === "└" || l === "├", (el) => el.border_b(1.5).rounded_bl(6))))
      .when(Boolean(pic), (el) => el.child(div().mr(7).child(pic)))
      .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(k.name || k.template || k.program?.name || k.address))
      .child(statusMark(t, kidStatus(k, this.listed), true));
  }

  // An OpenCode subagent job. A click focuses its viewer tab, or opens one in the
  // parent's space; that tab is interactive, like any OpenCode session.
  opencodeRow(j, parent, t, pad) {
    return h_flex().id(`agent-oc-${j.id}`).pl(pad + 4).pr(8).h(24).flex_none().gap(7).items_center().rounded(8).text_size(12)
      .cursor_pointer().hover((el) => el.bg(t.hover))
      .tooltip(j.viewer ? "Show this subagent's tab" : "Open subagent in an OpenCode tab")
      .on_click(() => {
        if (j.viewer) return run("pane.focus", { terminal: j.viewer });
        if (!j.sessionID || !j.folder) return;
        run("tab.new", { space: parent.space, folder: j.folder,
          name: `Subagent: ${j.title}`, argv: [this.opencodeCommand(parent.address), "--session", j.sessionID] });
      })
      .child(div().flex_none().text_color(t.dim).child("└"))
      .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(j.title || j.agent || "subagent"))
      .when(Boolean(modelLabel(j.model)), (el) => el.child(this.modelBadge(t, j.model)))
      .when(j.outcome === "interrupted", (el) => el.child(div().flex_none().text_size(10).text_color(t.dim).child("Stopped")))
      .when(j.outcome === "failed", (el) => el.child(div().flex_none().text_size(10).text_color(t.blocked).child("Failed")))
      .when(j.outcome === "succeeded", (el) => el.child(div().flex_none().text_size(10).text_color(t.dim).child("Done")))
      .child(statusMark(t, j.status, true));
  }

  // Something a Claude Code agent has running besides its turn. It lives inside
  // Claude, so a click shows its agent.
  claudeRow(j, parent, t, pad) {
    return h_flex().id(`agent-cc-${parent.address}-${j.id}`).pl(pad + 4).pr(8).h(24).flex_none().gap(7).items_center().rounded(8).text_size(12)
      .cursor_pointer().hover((el) => el.bg(t.hover))
      .tooltip(j.kind === "more" ? "Show the agent" : `${j.title}\nRunning in Claude Code (${j.kind}): show the agent`)
      .on_click(() => run("pane.focus", { pane: parent.pane }))
      .child(div().flex_none().text_color(t.dim).child("└"))
      .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(j.title))
      .when(j.status === "working", (el) => el.child(statusMark(t, j.status, true)))
      .when(j.status === "idle", (el) => el.child(div().flex_none().text_size(10).text_color(t.dim).child(j.kind)));
  }

  // The chevron that folds a space's agents; folded, it says how many, in the most urgent one's color.
  agentsFold(w, t, { count, top, open }) {
    const toggle = (cx) => {
      open ? this.agentsFolded.add(w.id) : this.agentsFolded.delete(w.id);
      localStorage.setItem("spaces.agentsFolded", JSON.stringify([...this.agentsFolded]));
      cx.notify();
    };
    return h_flex().id(`space-fold-${w.id}`).flex_none().h(18).px(3).gap(3).items_center().rounded(4).text_size(11)
      .text_color(open ? t.dim : (t[top] ?? t.dim))
      .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(open ? "Hide agents" : `Show ${count} agent${count === 1 ? "" : "s"}`)
      // The row's own press starts a drag and its release selects: keep both out of it.
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_mouse_up("left", (_e, cx) => {
        cx.stop_propagation();
        this.pressed = null;
        this.over = null;
        toggle(cx);
      })
      .when(!open, (el) => el.child(String(count)))
      .child(svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(11).flex_none());
  }

  row({ w, i, g, tree }, t, crew = null) {
    const on = w.active;
    const fromIndex = this.pressed === null ? -1 : spaces().findIndex(s => s.id === this.pressed);
    const colors = shared("space.colors") ?? {};
    const color = colors[w.id] ?? "ansi6";
    const fill = color.startsWith("#") ? color : (MARK[color] ?? t[color]);
    return v_flex()
      .relative()
      .id(`space-${w.id}`)
      .px(8)
      .h(rowHeight({ tree }))
      .flex_none()
      .justify_center()
      .rounded(8)
      .when(on, (el) => el.bg(t.selected))
      .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
      .when(this.pressed === w.id && this.over !== w.id, (el) => el.opacity(0.5))
      .when(this.pressed !== null && this.over === w.id && this.pressed !== w.id, (el) => el.child(
        div().absolute().left(0).right(0).h(2).bg(t.accent)
          .when(fromIndex < i, line => line.bottom(0))
          .when(fromIndex > i, line => line.top(0)),
      ))
      .on_mouse_down("left", () => {
        this.pressed = w.id;
        this.over = w.id;
      })
      .on_mouse_move((_e, cx) => {
        const source = spaces().find(s => s.id === this.pressed);
        const over = source && (source.machine ?? null) === (w.machine ?? null) ? w.id : null;
        if (this.pressed !== null && this.over !== over) {
          this.over = over;
          cx.notify();
        }
      })
      .on_mouse_up("left", (_e, cx) => {
        const from = this.pressed;
        const over = this.over;
        this.pressed = null;
        this.over = null;
        if (from !== null && over === w.id && from !== w.id) {
          const index = spaces().findIndex(s => s.id === w.id);
          if (index !== -1) run("space.move", { id: from, index: index + 1 });
        } else if (from === w.id) run("space.select", { id: w.id });
        cx.notify();
      })
      .on_mouse_down("right", () => this.menu(w))
      .child(
        h_flex()
          .gap(9)
          .items_center()
          .when(Boolean(tree), el => el.pl(22).child(svg("mods/workspace-chrome/branch.svg").size(13).flex_none().text_color(t.dim)))
          .when(!tree, el => el.child(h_flex().size(18).flex_none().rounded(5).bg(fill).items_center().justify_center().text_size(10.5).font_bold().text_color("#ffffff").child(spaceAvatar(w.name))))
          .child(div().flex_initial().min_w(SIDE_MIN).truncate().text_color(t.foreground).child(w.name))
          .child(g ? this.gitTail(g, tree, w.name, t) : div().flex_1())
          // Only where it's likely wanted, so it isn't on every row.
          .when(on || !crew || this.past.has(w.id), (el) => el.child(this.pastButton(w, t)))
          .when(Boolean(crew), (el) => el.child(this.agentsFold(w, t, crew))),
      );
  }

  compact({ w, i }, t) {
    return railCell(h_flex()
      .id(`space-${w.id}`)
      .relative()
      .w(RAIL_CELL)
      .h(26)
      .rounded(6)
      .justify_center()
      .items_center()
      .when(w.active, (el) => el.bg(t.selected))
      .when(!w.active, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click(() => run("space.select", { id: w.id }))
      .child(div().text_color(w.active ? t.foreground : t.muted).child(String(i + 1)))
      .child(div().absolute().right(5).text_color(tone(t, w.status)).child(glyph(w.status))));
  }

  render() {
    const t = theme();
    const collapsed = narrow();
    const palette = ["ansi6", "ansi3", "ansi4", "ansi5", "ansi2", "ansi1"];
    const sp = spaces();
    const ids = new Set(sp.map(p => p.id));
    const kept = Object.fromEntries(Object.entries(shared("space.colors") ?? {}).filter(([id]) => ids.has(id)));
    let changed = Object.keys(kept).length !== Object.keys(shared("space.colors") ?? {}).length;
    for (const p of sp) {
      if (kept[p.id] || p.name === "~") continue;
      const uses = c => Object.values(kept).filter(v => v === c).length;
      kept[p.id] = palette.reduce((best, c) => uses(c) < uses(best) ? c : best);
      changed = true;
    }
    if (changed) setShared("space.colors", kept);
    if (!collapsed) this.gatherAgents();
    const list = this.grouped(t, collapsed);
    // Bring the active space into view when it, or its place in the list, changes; a row already in view stays put.
    const active = sp.find(p => p.active)?.id;
    if (active !== this.revealed || this.activeAt !== this.revealedAt) {
      this.revealed = active;
      this.revealedAt = this.activeAt;
      if (this.activeAt >= 0) this.scroll.scroll_to_item(this.activeAt);
    }
    return v_flex().size_full().min_h(0).bg(t.chrome).text_size(13)
      .child(h_flex().h(31).pl(16).pr(10).items_center().justify_between().text_size(11.5).text_color(t.dim)
        .when(collapsed, el => el.pl(0).pr(0).justify_center())
        .when(!collapsed, el => el.child(div().flex_1().min_w(0).truncate().child(!this.ocErrors.length ? "Spaces and agents"
          : this.ocErrors.every(m => m === null) ? "Spaces and agents · OpenCode unavailable"
          : `Spaces and agents · OpenCode unavailable: ${this.ocErrors.map(m => m ?? "this computer").join(", ")}`)))
        .child(div().id("space-new").size(26).flex_none().flex().items_center().justify_center().rounded(6).hover(s => s.bg(t.hover).text_color(t.foreground))
          .on_click(() => run("space.new")).child(svg("mods/workspace-chrome/plus.svg").size(14))))
      .child(v_flex().flex_1().min_h(0).px(collapsed ? 0 : 8).pb(14).overflow_y_scrollbar().mode("always").track_scroll(this.scroll)
        // A block above (another mod's) growing, or the window resizing, shrinks this list and can push the active space out.
        .on_size_change((_size, cx) => { if (this.activeAt >= 0) { this.scroll.scroll_to_item(this.activeAt); cx.notify(); } })
        .on_mouse_up("left", (_e, cx) => { this.pressed = null; cx.notify(); })
        .children(list));
  }
}
