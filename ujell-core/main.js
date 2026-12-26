// ujell core: what several of this repository's mods need, done once. It shows nothing; its block is
// there because Herdr runs a mod only while a layout has it. It asks OpenCode what its agents are
// doing, and hands that and the readers for conversations and git to the other mods (see core.js).
import { View, div } from "gpui-kit";
import { agents, checking, exec, hc, home, machines, setShared, theme, window } from "herdr";
import { STALE_MS, createCore, isOpencode, published } from "./core.js";
import { machineOf, readJobs } from "./opencode.js";

const LOOK_MS = 3000;
const TICK_MS = 250;

// The agents' states: a turn that just ended may have failed, so a change is looked at at once.
const states = () => agents().filter(isOpencode).map((a) => `${a.address} ${a.since}`).join("\n");

export default class UjellCore extends View {
  init(_props, cx) {
    if (checking()) return;
    this.sessions = new Map(); // per machine: its sessions, kept between looks (see readJobs)
    this.turns = new Map(); // per machine: how its terminals' last turns ended (see readJobs)
    this.states = null; // at the last look
    this.written = {}; // shared key -> the text last written
    this.core = createCore();
    this.core.beat = Date.now();
    globalThis.ujellCore = this.core;
    this.look(cx);
    cx.timer.every(LOOK_MS, (cx) => this.look(cx));
    cx.timer.every(TICK_MS, (cx) => {
      if (this.leads() && this.states !== null && this.states !== states()) this.look(cx);
    });
  }

  // Of several copies the last one started works; another takes over when that one is gone.
  leads() {
    const other = globalThis.ujellCore, now = Date.now();
    if (other !== this.core) {
      if (other && now - other.beat < STALE_MS) return false;
      globalThis.ujellCore = this.core;
    }
    this.core.beat = now;
    return true;
  }

  // OpenCode's sessions and running subagents, on the machines running an OpenCode terminal. One
  // look at a time, and none while the window is in the background (it catches up within a look of
  // coming back).
  look(cx) {
    if (!this.leads() || this.looking || !window()?.active) return;
    this.looking = true;
    cx.spawn(async () => {
      try {
        this.states = states();
        const list = agents().filter(isOpencode), { opencode } = this.core;
        const addresses = list.map((a) => a.address);
        const since = Object.fromEntries(list.map((a) => [a.address, a.since ?? null]));
        const ready = new Set(machines().filter((m) => m.layout === "ready").map((m) => m.name));
        const asked = [...new Set(addresses.map(machineOf))].filter((m) => !m || ready.has(m));
        const results = await Promise.all(asked.map(async (machine) => {
          if (!this.sessions.has(machine)) this.sessions.set(machine, new Map());
          if (!this.turns.has(machine)) this.turns.set(machine, new Map());
          try {
            const data = await readJobs((command, args, options) => (command === "hc" ? hc(args) : exec(command, args, { ...options, on: machine })),
              addresses, machine ? "" : home(), { machine, binary: opencode.binaries.get(machine), cache: this.sessions.get(machine),
                since, looks: this.turns.get(machine) });
            if (data.binary) opencode.binaries.set(machine, data.binary);
            return { machine, data };
          } catch { return { machine, data: null }; }
        }));
        const news = results.length > 0 || opencode.looks.size > 0 || opencode.failed.length > 0;
        opencode.looks = new Map(results.filter((r) => r.data).map((r) => [r.machine, r.data]));
        opencode.failed = results.filter((r) => !r.data).map((r) => r.machine);
        if (news) opencode.at = Date.now();
        this.publish();
      } finally { this.looking = false; }
    });
  }

  // Written only when they change: every write redraws all mods.
  publish() {
    for (const [key, value] of Object.entries(published(this.core, agents()))) {
      const text = JSON.stringify(value);
      if (text === this.written[key]) continue;
      this.written[key] = text;
      setShared(key, value);
    }
  }

  render() {
    return div().size_full().bg(theme().chrome);
  }
}
