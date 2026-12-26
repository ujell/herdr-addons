// Quick answer: a line at the bottom for each agent that waits for you, from every space. Click
// one and its terminal opens under the lines, over the full width, while the space you work in stays.
//
// The terminal is a block this mod adds to the layout and takes out again. It never changes from
// one agent to another by itself, so an answer can't reach an agent you weren't looking at.
import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, checking, focused, layout, nextCommand, panes, props, run, shared, spaces, terminals, theme } from "herdr";
import { BLOCK, LINE_PX, ago, describe, find, listHeight, nextOf, onScreen, openIn, waiting, wants, withTerminal } from "./model.js";

const TICK_MS = 500;
const LINGER_MS = 1500; // an answered agent stays this long, as the next request often follows at once

export default class QuickAnswer extends View {
  init(_props, cx) {
    this.back = null; // the pane that had the keyboard before the terminal opened
    this.workingSince = null;
    this.minute = 0;
    if (checking()) return;
    // One left open when Herdr quit.
    if (openIn(layout())) this.show(null, cx);
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
    // quick-answer.next and quick-answer.close, for keys.json.
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (command === "next") this.next(cx);
        else if (command === "close") this.show(null, cx);
      }
    });
  }

  list() {
    // The subagents are told by the ujell-core mod; without it, their tabs have lines too. What it
    // told outlives it, so an old one mustn't hide an agent that waits.
    const core = globalThis.ujellCore, runs = core?.api === 1 && Date.now() - core.beat < 60000;
    return waiting(agents(), terminals(), onScreen(spaces(), panes()), runs ? shared("opencode.subagents") : undefined);
  }

  // Closes the terminal once its agent works again, ended, or is on screen in the main area.
  // An agent that stops without working on stays: you may want to tell it something.
  tick(cx) {
    const open = openIn(layout());
    if (open) {
      const agent = describe(open, agents(), terminals());
      this.workingSince = agent?.status === "working" ? this.workingSince ?? Date.now() : null;
      if (!agent || onScreen(spaces(), panes()).has(open) || (this.workingSince && Date.now() - this.workingSince >= LINGER_MS)) {
        this.show(null, cx);
      }
    }
    const minute = Math.floor(Date.now() / 60000);
    if (minute !== this.minute) {
      this.minute = minute;
      if (this.list().length) cx.notify();
    }
  }

  next(cx) {
    const open = openIn(layout()), list = this.list();
    const to = nextOf(list, open);
    if (to) this.show(to, cx);
    else if (open && list.some((a) => a.address === open)) this.focusOn(open, cx);
    else if (open) this.show(null, cx);
  }

  // Opens an agent's terminal, or closes the open one (null).
  show(address, cx) {
    const tree = layout(), open = openIn(tree), at = focused();
    const next = withTerminal(tree, address, props()?.height);
    if (!next) return;
    this.workingSince = null;
    if (address && !open) this.back = at?.pane ?? null;
    run("layout.set", { layout: next });
    if (address) this.focusOn(address, cx);
    else if (at?.terminal === open && !at?.pane) this.giveBack();
    cx.notify();
  }

  // Waits for the block: without it, pane.focus would go to the agent's own space.
  focusOn(address, cx) {
    cx.spawn(async (cx) => {
      for (let i = 0; i < 20 && openIn(layout()) !== address; i++) await cx.sleep(25);
      await cx.sleep(50);
      if (openIn(layout()) === address) run("pane.focus", { terminal: address });
    });
  }

  // The keyboard goes back to where it was, unless that is in another tab by now.
  giveBack() {
    const tab = spaces().find((s) => s.active)?.tabs.find((t) => t.active)?.id;
    const here = panes().filter((p) => p.tab === tab);
    const pane = here.find((p) => p.pane === this.back) ?? here[0];
    if (pane) run("pane.focus", { pane: pane.pane });
  }

  // The block is as high as its lines, and a pixel without any. Not layout.hide: Herdr starts a mod
  // when its block first shows, so one still hidden from the last run would never look.
  fit(lines) {
    const block = find(layout(), BLOCK), px = listHeight(lines);
    if (block && !checking() && block.size?.px !== px) run("layout.resize", { id: BLOCK, px });
  }

  button(t, id, label, onClick) {
    return div().id(id).flex_none().px(8).py(2).rounded(5).text_color(t.muted).cursor_pointer()
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); }).child(label);
  }

  line(t, a, open) {
    const on = a.address === open, blocked = a.status === "blocked";
    const p = a.program;
    const icon = p?.icon ? (p.tint ? svg(p.icon).size(13).flex_none().text_color(t.muted) : image(p.icon).w(13).h(13).flex_none()) : null;
    return h_flex().id(`line-${a.address}`).w_full().h(LINE_PX).flex_none().px(14).gap(9).items_center().text_size(12.5).cursor_pointer()
      .bg(on ? t.raised : t.chrome).hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => this.show(on ? null : a.address, cx))
      .child(div().size(7).rounded(4).flex_none().bg(blocked ? t.blocked : t.dim))
      .when(Boolean(icon), (el) => el.child(icon))
      .when(Boolean(a.space), (el) => el.child(div().flex_none().max_w(220).truncate().font_semibold().text_color(t.foreground).child(a.space)))
      .child(div().flex_none().text_color(blocked ? t.blocked : t.muted).child(blocked ? wants(a.kind) : a.status === "working" ? "working again" : "stopped"))
      .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(a.message || a.name))
      .when(blocked, (el) => el.child(div().flex_none().text_size(11.5).text_color(t.dim).child(ago(a.since, Date.now()))))
      .when(on && Boolean(a.pane), (el) => el.child(this.button(t, `go-${a.address}`, "Go to", (cx) => {
        this.show(null, cx);
        run("pane.focus", { pane: a.pane });
      })))
      .when(on, (el) => el.child(this.button(t, `close-${a.address}`, "Close", (cx) => this.show(null, cx))));
  }

  render() {
    const t = theme(), open = openIn(layout());
    const list = this.list();
    // The open one keeps its line after the answer, until its terminal closes.
    if (open && !list.some((a) => a.address === open)) {
      const agent = describe(open, agents(), terminals());
      if (agent) list.unshift(agent);
    }
    this.fit(list.length);
    const root = v_flex().id("quick-answer").size_full().bg(t.chrome);
    if (!list.length) return root;
    return root.border_t(1).border_color(t.border).overflow_y_scroll().children(list.map((a) => this.line(t, a, open)));
  }
}
