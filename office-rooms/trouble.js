// When a model didn't answer: what its agent does about it. Out of quota, the head goes down on
// the desk, under an empty battery; for any other error the laptop blows up. Then they walk
// off under a rain cloud, which stays until a message works again.
// No imports from "herdr" here: test/ runs this file with node.

export const SHOCK_MS = 1700;   // the laptop blows up,
export const SCRATCH_MS = 4300; // then they wonder what that was
export const SLUMP_MS = 6000;   // the head on the desk
export const HOLD_MS = 5000;    // how long someone waits at the desk to hear how the turn ended

const over = (a) => a.status === "idle" || a.status === "done";
const isOpencode = (a) => a.app === "opencode" || a.program?.key === "opencode";
const ends = (kind) => (kind === "limit" ? [SLUMP_MS] : [SHOCK_MS, SHOCK_MS + SCRATCH_MS]);

// Keeps what is going on with each agent between looks.
export class Troubles {
  constructor() {
    this.of = {};   // address -> { error, start }: when they began to act it out; null: once they
                    // are at the desk; 0: not at all, there's only the cloud
    this.busy = {}; // address -> true: was at work, and how that ended isn't known yet
    this.held = {}; // address -> when they began to wait at the desk for that
  }

  // `found`: address -> { since, error }, from the ujell-core mod (undefined: it isn't there).
  // `place(a)`: "desk", "coming" (on the way there) or null. Gives how long until
  // something changes by itself, in ms (null: nothing will).
  look(list, found, place, now) {
    const live = new Set(list.map((a) => a.address));
    for (const map of [this.of, this.busy, this.held]) for (const k of Object.keys(map)) if (!live.has(k)) delete map[k];
    let next = null;
    const due = (at) => { if (at > now) next = next === null ? at - now : Math.min(next, at - now); };
    for (const a of list) {
      const k = a.address, where = place(a);
      if (!over(a)) {
        delete this.of[k];
        delete this.held[k];
        this.busy[k] = true;
        continue;
      }
      const f = a.error ? { since: a.since ?? null, error: a.error } : found?.[k];
      if (f && f.since === (a.since ?? null)) {
        delete this.busy[k];
        delete this.held[k];
        const known = this.of[k]?.error;
        if (!f.error) delete this.of[k];
        // The same error under a new time: you only looked at them. It isn't acted out again.
        else if (known?.at !== f.error.at || known?.kind !== f.error.kind) this.of[k] = { error: f.error, start: where ? null : 0 };
      } else if (found && isOpencode(a) && this.busy[k] && where === "desk") this.held[k] ??= now;
      const t = this.of[k];
      if (t && t.start === null) t.start = where === "desk" ? now : where ? null : 0;
      if (t?.start) for (const ms of ends(t.error.kind)) due(t.start + ms);
      if (this.held[k] !== undefined) due(this.held[k] + HOLD_MS);
    }
    return next;
  }

  error(a) {
    return over(a) ? this.of[a.address]?.error ?? null : null;
  }

  // What they do at their desk: "slump", "shock" or "scratch"; null without trouble.
  pose(a, now) {
    const t = over(a) ? this.of[a.address] : null;
    if (!t) return null;
    if (t.error.kind === "limit") return "slump";
    return t.start === null || (t.start !== 0 && now - t.start < SHOCK_MS) ? "shock" : "scratch";
  }

  // Idle, but not leaving the desk yet: acting it out, or waiting to hear how the turn ended.
  stays(a, now) {
    if (!over(a)) return false;
    const t = this.of[a.address];
    if (t) return t.start !== 0 && (t.start === null || now - t.start < ends(t.error.kind).at(-1));
    const held = this.held[a.address];
    return held !== undefined && now - held < HOLD_MS;
  }
}
