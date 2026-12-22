import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { checking, exec, props, setShared, theme, window } from "herdr";
import { command, describe, readScan } from "./scan.js";

const TICK_MS = 5000;
// Starting PowerShell costs more than ps does.
const EVERY_MS = { windows: 30000 }, EVERY_DEFAULT_MS = 10000;
const NARROW = 110;
const SHARED = "remote.clients"; // { count, unknown, tip }, for other mods

// Shows how many other computers' Herdr is connected to this one; empty when none is.
export default class RemoteClients extends View {
  init(_props, cx) {
    this.found = { clients: [], maybe: [] };
    this.error = null;
    this.busy = false;
    this.last = 0;
    if (checking()) return;
    this.scan(cx);
    cx.timer.every(TICK_MS, (cx) => this.scan(cx));
  }

  scan(cx) {
    const w = window(), now = Date.now();
    if (!w?.visible || this.busy || now - this.last < (EVERY_MS[w.platform] ?? EVERY_DEFAULT_MS)) return;
    this.busy = true;
    this.last = now;
    cx.spawn(async (cx) => {
      let found = { clients: [], maybe: [] }, error = null;
      try {
        const [program, args] = command(w.platform);
        const r = await exec(program, args, { timeout: 20000 });
        if (r.code !== 0) throw new Error(r.stderr.trim().slice(0, 200) || `${program} failed`);
        found = readScan(w.platform, r.stdout, Date.now());
      } catch (e) {
        error = String(e?.message ?? e);
      }
      this.busy = false;
      // Every redraw redraws the window: only when who is connected changed. Start times are left
      // out, since ps rounds them to a second.
      const key = (f, e) => JSON.stringify([f.clients.map((c) => [c.pid, c.address]), f.maybe, e]);
      if (this.shared && key(found, error) === key(this.found, this.error)) return;
      this.found = found;
      this.error = error;
      this.share();
      cx.notify();
    });
  }

  // For other mods (the office's camera): how many are connected, and the tooltip's text. The
  // first scan always writes it, so a count left from before a restart doesn't linger.
  share() {
    this.shared = true;
    const n = this.found.clients.length;
    setShared(SHARED, {
      count: n,
      unknown: Boolean(this.error),
      tip: this.error ?? (n ? describe(this.found, props()?.names, Date.now()) : ""),
    });
  }

  render() {
    const t = theme(), set = props() ?? {}, n = this.found.clients.length;
    const narrow = this.width !== undefined && this.width < NARROW;
    const item = (color, text, tip) => h_flex().id("clients").gap(6).items_center().tooltip(tip)
      .child(div().size(7).rounded(4).bg(color)).child(text);
    return h_flex().id("root").size_full().px(set.padding ?? 14).items_center().bg(t.chrome)
      .text_size(11.8).text_color(t.muted)
      .on_size_change((size, cx) => {
        if (size.width === this.width) return;
        this.width = size.width;
        cx.notify();
      })
      .when(set.border === true, (el) => el.border_t(1).border_color(t.border))
      .when(n > 0, (el) => el.child(item(t.accent, narrow ? String(n) : `${n} connected`,
        describe(this.found, set.names, Date.now()))))
      .when(Boolean(this.error), (el) => el.child(item(t.dim, narrow ? "?" : "connections unknown", this.error)));
  }
}
