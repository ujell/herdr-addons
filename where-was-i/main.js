// Where was I: under the Spaces panel, the last agent of every project, newest first, whether it
// still runs or ended with yesterday's shutdown. Click one to go there or continue it; leave a
// note on it, put it away until tomorrow, or tick it off.
//
// Conversations are read from what Claude Code and OpenCode keep themselves, by the ujell-core mod:
// without it there is no list. This mod keeps only what those programs don't: how an agent left
// off, your notes, and what you put away.
import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex, Input, InputState } from "gpui-base";
import { agents, checking, exec, home, layout, panes, props, run, setShared, shared, spaces, terminals, theme, window } from "herdr";
import { DAYS, FOREVER, ago, dayOf, describeAgents, gitMarks, gitText, leftOff, openAgents, projects, remember, tomorrow } from "./model.js";

// The ujell-core mod while it runs, else null: see ../ujell-core/core.js.
const core = () => { const c = globalThis.ujellCore; return c?.api === 1 && Date.now() - c.beat < 60000 ? c : null; };

const SEEN = "where-was-i.seen"; // how agents left off (see remember)
const KEPT = "where-was-i.kept"; // { notes, hidden, folded: the open height while folded }
const LOOK_MS = 5000;
const RELOAD_MS = 30000;
const OPENCODE_MS = 5 * 60000;
const HEAD_PX = 31;
const RAIL_PX = 160;
const GIT_ROWS = 12; // projects whose git is read
// What a stored color name looks like, as on the Spaces panel's avatars.
const MARK = { ansi6: "#22a99a", ansi3: "#e3814f", ansi4: "#5b8def", ansi5: "#8b7cf6", ansi2: "#3fae6a", ansi1: "#d9649a" };

function blockOf(node) {
  if (node?.content?.mod === "where-was-i") return node;
  for (const child of node?.children ?? []) {
    const found = blockOf(child);
    if (found) return found;
  }
  return null;
}

export default class WhereWasI extends View {
  init(_props, cx) {
    this.claude = [];
    this.opencode = [];
    this.waited = false; // for the core, which may start after this
    this.had = false; // a core, at the last look
    this.memory = {}; // see readClaude in ../ujell-core/history.js
    this.command = null; // the one that reached OpenCode
    this.failed = [];
    this.git = {}; // folder -> { branch, changed } or null
    this.loaded = false;
    this.loading = false;
    this.loadedAt = 0;
    this.askedAt = 0; // OpenCode
    this.states = ""; // the agents and their states at the last look
    this.expanded = new Set(); // projects showing their earlier conversations
    this.showAway = false;
    this.editing = null; // { key, keys, state } of the note being written
    this.opened = {}; // conversation -> when it was last opened, so a double click opens one tab
    this.width = Infinity;
    this.minute = 0;
    if (checking()) return;
    cx.spawn(async (cx) => {
      for (let i = 0; i < 30 && !core(); i++) await cx.sleep(100);
      this.waited = true;
      this.had = Boolean(core());
      this.load(cx, true);
      cx.notify();
    });
    cx.timer.every(LOOK_MS, (cx) => this.look(cx));
  }

  conversations() {
    return [...this.claude, ...this.opencode].sort((a, b) => b.updated - a.updated);
  }

  live() {
    return describeAgents(agents(), panes(), terminals());
  }

  kept() {
    return shared(KEPT) ?? {};
  }

  // Remembers how the agents are doing, so it's known after a crash too, and reads the
  // conversations again after a change or a while.
  look(cx) {
    if (!this.waited) return;
    const has = Boolean(core());
    if (has !== this.had) {
      this.had = has;
      this.load(cx, true);
      cx.notify();
    }
    const live = this.live(), now = Date.now();
    const seen = shared(SEEN) ?? {};
    const next = remember(seen, openAgents(this.conversations(), live), live, now);
    if (JSON.stringify(next) !== JSON.stringify(seen)) setShared(SEEN, next);

    const states = JSON.stringify(live.map((a) => [a.address, a.status, a.title]));
    const changed = states !== this.states;
    this.states = states;
    if (changed || (window()?.active && now - this.loadedAt > RELOAD_MS)) {
      const opencode = live.some((a) => a.app === "opencode" && !a.machine);
      this.load(cx, opencode && (changed || now - this.askedAt > OPENCODE_MS));
    }
    const minute = Math.floor(now / 60000);
    if (minute !== this.minute) {
      this.minute = minute;
      cx.notify();
    }
  }

  // One look at a time. OpenCode is asked less often: each time starts a program.
  load(cx, askOpencode) {
    const c = core();
    if (this.loading || !c) return;
    const { history, git: readGit } = c;
    this.loading = true;
    cx.spawn(async (cx) => {
      const before = JSON.stringify([this.claude, this.opencode, this.failed, this.git, this.loaded]);
      try {
        const [claude, opencode] = await Promise.allSettled([
          history.claude(exec, home(), this.memory, { deep: props()?.days === FOREVER }),
          askOpencode ? history.opencode(exec, home(), this.command) : null,
        ]);
        if (claude.status === "fulfilled") this.claude = claude.value;
        if (opencode.status === "fulfilled" && opencode.value) {
          this.opencode = opencode.value.items;
          this.command = opencode.value.command;
        }
        if (askOpencode) this.askedAt = Date.now();
        const failed = new Set(this.failed);
        const mark = (name, bad) => (bad ? failed.add(name) : failed.delete(name));
        mark("Claude Code", claude.status === "rejected");
        if (askOpencode) mark("OpenCode", opencode.status === "rejected");
        this.failed = [...failed];
        this.loaded = true;
        cx.notify();
        const folders = this.rows().filter((r) => !r.machine && !r.away).slice(0, GIT_ROWS).map((r) => r.folder);
        const git = {};
        for (const folder of new Set(folders)) {
          const g = await readGit(exec, folder);
          git[folder] = g && { branch: g.branch, changed: g.changes + g.conflicts, ahead: g.ahead, behind: g.behind };
        }
        this.git = git;
      } finally {
        this.loading = false;
        this.loadedAt = Date.now();
      }
      if (before !== JSON.stringify([this.claude, this.opencode, this.failed, this.git, this.loaded])) cx.notify();
    });
  }

  rows() {
    const { notes, hidden } = this.kept();
    return projects({
      conversations: this.conversations(), live: this.live(), seen: shared(SEEN) ?? {}, spaces: spaces(), panes: panes(),
      notes, hidden, home: home(), days: props()?.days ?? DAYS, now: Date.now(),
    });
  }

  // ---- What a click does ------------------------------------------------------------------------

  open(item, space) {
    if (item.agent) return run("pane.focus", { terminal: item.agent.address });
    if (!item.id || item.gone) {
      if (space) return run("space.select", { id: space.id });
      return run("space.new", { folder: item.folder, ...(item.machine ? { machine: item.machine } : {}) });
    }
    if (Date.now() - (this.opened[item.key] ?? 0) < LOOK_MS) return;
    this.opened[item.key] = Date.now();
    // Claude finds a conversation only from the folder it was started in.
    const argv = item.app === "claude" ? ["claude", "--resume", item.id] : [this.command ?? "opencode", "--session", item.id];
    if (space) run("tab.new", { space: space.id, folder: item.folder, argv });
    else run("space.new", { folder: item.folder, argv });
  }

  // Puts a project away, or brings it back (at: null).
  putAway(row, until, cx) {
    const kept = this.kept(), hidden = { ...(kept.hidden ?? {}) };
    for (const key of row.keys) {
      if (row.away) delete hidden[key];
      else hidden[key] = { at: row.at, ...(until ? { until } : {}) };
    }
    setShared(KEPT, { ...kept, hidden });
    cx.notify();
  }

  edit(row, cx) {
    this.save(cx);
    const state = InputState.new({ placeholder: "A note for later" });
    state.set_value(row.note);
    this.editing = { key: row.key, keys: row.keys, state };
    state.on("submit", (_e, cx) => { state.blur(); this.save(cx); });
    state.on("blur", (_e, cx) => { if (this.editing?.state === state) this.save(cx); });
    state.focus();
    cx.notify();
  }

  save(cx) {
    if (!this.editing) return;
    const { key, keys, state } = this.editing;
    this.editing = null;
    const kept = this.kept(), notes = { ...(kept.notes ?? {}) };
    const text = state.value().trim();
    for (const k of keys) delete notes[k];
    if (text) notes[key] = text;
    setShared(KEPT, { ...kept, notes });
    cx.notify();
  }

  // Folded, the block is only its heading; the height it had comes back.
  fold(cx) {
    const block = blockOf(layout()), kept = this.kept();
    if (!block?.id) return;
    run("layout.resize", { id: block.id, px: kept.folded ?? HEAD_PX });
    setShared(KEPT, { ...kept, folded: kept.folded ? null : Math.max(120, block.size?.px ?? 280) });
    cx.notify();
  }

  // ---- Pieces -----------------------------------------------------------------------------------

  icon(t, name, size = 12) {
    return svg(`mods/workspace-chrome/${name}.svg`).size(size).flex_none().text_color(t.dim);
  }

  action(t, id, name, tip, onClick) {
    return div().id(id).size(18).flex_none().flex().items_center().justify_center().rounded(4).cursor_pointer()
      .hover((s) => s.bg(t.raised)).tooltip(tip)
      .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); }).child(this.icon(t, name));
  }

  picture(t, item) {
    if (!item.icon) return this.icon(t, "terminal", 13);
    return item.tint ? svg(item.icon).size(13).flex_none().text_color(t.muted) : image(item.icon).w(13).h(13).flex_none();
  }

  // Running: its state, as in the Spaces panel. Gone: how it left off.
  state(t, item) {
    const s = item.status;
    if (item.agent) {
      if (s === "working") return svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900);
      if (s === "blocked") return div().flex_none().text_size(10.5).font_semibold().text_color(t.blocked).child("Needs you");
      return div().size(7).flex_none().rounded(4).when(s === "done", (el) => el.bg(t.done)).when(s !== "done", (el) => el.border(1.5).border_color(t.idle ?? t.dim));
    }
    const text = leftOff(s);
    return text ? div().flex_none().text_size(10.5).text_color(s === "blocked" ? t.blocked : s === "working" ? t.working : t.dim).child(text) : null;
  }

  tip(item, space) {
    const place = space ? "Show its space" : "Open its folder";
    const what = item.agent ? "Running: show it" : item.gone ? `Deleted by Claude Code, so it can't be continued. ${place}`
      : item.id ? `Continue in a new tab${space ? "" : ", in a new space"}` : place;
    return [item.title, item.prompt && item.prompt !== item.title ? `You: ${item.prompt}` : null, what].filter(Boolean).join("\n");
  }

  row(t, r, now) {
    const { last, space } = r, git = r.machine ? null : this.git[r.folder];
    const color = (shared("space.colors") ?? {})[space?.id];
    const fill = !color ? t.dim : color.startsWith("#") ? color : MARK[color] ?? t[color] ?? t.dim;
    const editing = this.editing?.key === r.key ? this.editing : null;
    const state = this.state(t, last), open = this.expanded.has(r.key);
    const says = last.prompt && last.prompt !== last.title ? last.prompt : "";
    return v_flex().id(`project-${r.key}`).flex_none().w_full().px(8).py(6).gap(3).rounded(8).cursor_pointer()
      .hover((s) => s.bg(t.hover)).when(r.away, (el) => el.opacity(0.55)).tooltip(this.tip(last, space))
      .on_click(() => this.open(last, space))
      .child(h_flex().w_full().gap(7).items_center()
        .child(div().size(8).rounded(2.5).flex_none().bg(fill))
        .child(div().flex_initial().min_w(40).truncate().text_size(12.5).font_semibold().text_color(t.foreground).child(r.name))
        .when(Boolean(r.machine), (el) => el.child(div().flex_none().max_w(70).truncate().text_size(10.5).text_color(t.dim).child(r.machine ?? "")))
        .child(h_flex().id(`git-${r.key}`).flex_1().min_w(0).gap(3).items_center().text_size(10.5)
          .when(Boolean(git), (el) => el.tooltip(gitText(git))
            .child(this.icon(t, "git-branch", 10))
            .child(div().flex_initial().min_w(0).truncate().text_color(t.dim).child(git?.branch ?? ""))
            .child(div().flex_none().text_color(t.muted).child(gitMarks(git)))))
        .when(Boolean(state), (el) => el.child(state))
        .child(div().flex_none().text_size(11).text_color(t.dim).child(ago(r.at, now))))
      .child(h_flex().w_full().gap(6).items_center()
        .child(this.picture(t, last))
        .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.muted).child(last.title)))
      .when(Boolean(r.note) && !editing, (el) => el.child(h_flex().w_full().gap(6).items_center()
        .child(svg("mods/workspace-chrome/square-pen.svg").size(12).flex_none().text_color(t.accent))
        .child(div().flex_1().min_w(0).text_size(12).line_height("16px").text_color(t.foreground).child(r.note))))
      .when(Boolean(editing), (el) => el.child(div().id(`note-${r.key}`).w_full().h(26).px(7).rounded(6).border_1().border_color(t.accent)
        .bg(t.background).flex().items_center().on_click((_e, cx) => cx.stop_propagation())
        .child(Input.new(editing?.state).h(24).w_full().text_size(12).text_color(t.foreground))))
      // Two lines; the tooltip has the rest.
      .when(Boolean(says), (el) => el.child(div().w_full().max_h(32).overflow_hidden().text_size(11.5).line_height("16px").text_color(t.muted).child(says)))
      .child(h_flex().w_full().gap(2).items_center()
        .when(r.others.length > 0, (el) => el.child(h_flex().id(`more-${r.key}`).flex_none().h(18).px(4).gap(2).items_center().rounded(4)
          .text_size(10.5).text_color(t.dim).cursor_pointer().hover((s) => s.bg(t.raised)).tooltip(open ? "Hide earlier ones" : "Earlier here")
          .on_click((_e, cx) => {
            cx.stop_propagation();
            if (!this.expanded.delete(r.key)) this.expanded.add(r.key);
            cx.notify();
          })
          .child(`${r.others.length} earlier`).child(this.icon(t, open ? "chevron-down" : "chevron-right", 10))))
        .child(div().flex_1())
        .child(this.action(t, `edit-${r.key}`, "square-pen", r.note ? "Change the note" : "Leave a note", (cx) => this.edit(r, cx)))
        .when(!r.away, (el) => el
          .child(this.action(t, `later-${r.key}`, "clock", "Put away until tomorrow", (cx) => this.putAway(r, tomorrow(Date.now()), cx)))
          .child(this.action(t, `done-${r.key}`, "check", "Done: put away until something happens here", (cx) => this.putAway(r, null, cx))))
        .when(r.away, (el) => el.child(this.action(t, `back-${r.key}`, "archive", "Bring back", (cx) => this.putAway(r, null, cx)))));
  }

  // An earlier conversation of a project.
  other(t, item, r, now) {
    return h_flex().id(`other-${item.key}`).flex_none().w_full().h(24).pl(23).pr(8).gap(6).items_center().rounded(8).cursor_pointer()
      .hover((s) => s.bg(t.hover)).tooltip(this.tip(item, r.space)).on_click(() => this.open(item, r.space))
      .child(this.picture(t, item))
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.muted).child(item.title))
      .when(Boolean(item.agent), (el) => el.child(this.state(t, item)))
      .child(div().flex_none().text_size(11).text_color(t.dim).child(ago(item.at, now)));
  }

  list(t, rows, now) {
    const out = [];
    let day = null;
    for (const r of rows) {
      const d = dayOf(r.at, now);
      if (d !== day) out.push(div().px(8).pt(day ? 8 : 0).pb(2).flex_none().text_size(10.5).font_semibold().text_color(t.dim).child(d));
      day = d;
      out.push(this.row(t, r, now));
      if (this.expanded.has(r.key)) out.push(...r.others.map((o) => this.other(t, o, r, now)));
    }
    return out;
  }

  render() {
    const t = theme(), now = Date.now();
    const root = v_flex().id("where-was-i").size_full().min_h(0).bg(t.chrome).border_t(1).border_color(t.border)
      .on_size_change((size, cx) => {
        if ((size.width < RAIL_PX) !== (this.width < RAIL_PX)) cx.notify();
        this.width = size.width;
      });
    if (this.width < RAIL_PX) {
      return root.child(h_flex().w_full().h(HEAD_PX).items_center().justify_center().child(this.icon(t, "clock", 14)));
    }
    const missing = this.waited && !core();
    const all = missing ? [] : this.rows(), away = all.filter((r) => r.away), shown = all.filter((r) => !r.away);
    const folded = Boolean(this.kept().folded);
    const note = (text) => div().px(8).py(4).flex_none().text_size(12).line_height("17px").text_color(t.dim).child(text);
    root.child(h_flex().id("wwi-head").w_full().h(HEAD_PX - 1).flex_none().pl(16).pr(10).gap(6).items_center().cursor_pointer()
      .text_size(11.5).text_color(t.dim).on_click((_e, cx) => this.fold(cx))
      .child(div().flex_1().min_w(0).truncate().child(this.failed.length ? `Where was I? · couldn't read ${this.failed.join(" or ")}` : "Where was I?"))
      .when(folded && shown.length > 0, (el) => el.child(String(shown.length)))
      .child(this.icon(t, folded ? "chevron-right" : "chevron-down", 11)));
    if (folded) return root;
    return root.child(v_flex().id("wwi-list").flex_1().min_h(0).px(8).pb(12).overflow_y_scroll()
      .when(!shown.length, (el) => el.child(note(missing ? "This list needs the ujell core mod. Install it, and turn it on in ujell's mod set." : !this.loaded ? "Looking…" : away.length ? "Nothing left: all put away." : props()?.days === FOREVER ? "Nothing yet." : `Nothing in the last ${props()?.days ?? DAYS} days.`)))
      .children(this.list(t, shown, now))
      .when(away.length > 0, (el) => el.child(div().id("wwi-away").mt(6).px(8).py(4).flex_none().rounded(8).text_size(11.5).text_color(t.dim)
        .cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => { this.showAway = !this.showAway; cx.notify(); })
        .child(this.showAway ? "Hide what you put away" : `${away.length} put away`)))
      .when(this.showAway, (el) => el.children(away.flatMap((r) => [this.row(t, r, now),
        ...(this.expanded.has(r.key) ? r.others.map((o) => this.other(t, o, r, now)) : [])]))));
  }
}
