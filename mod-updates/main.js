import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { appHome, checking, exec, home, layout, props, run, theme } from "herdr";
import { announce, check } from "./check.js";

const BLOCK = "mod-updates"; // the layout block's id
const OPEN_PX = 150;
const TICK_MS = 60000, EVERY_MS = 3600000;
const RETRY_MS = 300000; // when the server couldn't be reached

async function git(args, cwd) {
  const r = await exec("git", args, { cwd, timeout: 120000 });
  if (r.code !== 0) throw new Error(r.stderr.trim().slice(0, 300) || `git ${args[0]} failed`);
  return r.stdout;
}

function find(node, id) {
  if (!node || node.id === id) return node ?? null;
  for (const child of node.children ?? []) {
    const hit = find(child, id);
    if (hit) return hit;
  }
  return null;
}

// Says when the installed mods are older than the ones on the git server. It never updates them.
export default class ModUpdates extends View {
  init(_props, cx) {
    this.note = null;
    this.busy = false;
    this.next = 0;
    if (checking()) return;
    this.look(cx);
    // Compared with the clock rather than one long timer, so a computer that slept looks on waking.
    cx.timer.every(TICK_MS, (cx) => { if (Date.now() >= this.next) this.look(cx); });
  }

  look(cx) {
    if (this.busy) return;
    this.busy = true;
    cx.notify();
    cx.spawn(async (cx) => {
      let wait = EVERY_MS;
      try {
        const repo = String(props()?.repo ?? "").replace(/^~(?=$|[\\/])/, home());
        if (!repo) throw new Error("Add \"repo\", the folder of your checkout, to this block's props in the layout.");
        const found = await check(git, repo, `${appHome()}/mods`);
        if (found.offline) wait = RETRY_MS;
        this.note = announce(found);
      } catch (e) {
        this.note = { text: "Mod check failed", tip: `${e?.message ?? e} · click to check again`, failed: true };
      }
      this.busy = false;
      this.next = Date.now() + wait;
      this.show(Boolean(this.note));
      cx.notify();
    });
  }

  // The block shrinks to a pixel while there is nothing to say. Not layout.hide: Herdr starts a mod
  // when its block first shows, so one still hidden from the last run would never look.
  show(visible) {
    const block = find(layout(), BLOCK), px = visible ? OPEN_PX : 1;
    if (block && block.size?.px !== px) run("layout.resize", { id: BLOCK, px });
  }

  render() {
    const t = theme();
    const root = h_flex().size_full().overflow_hidden().items_center().justify_center().bg(t.chrome);
    if (!this.note) return root;
    return root.child(h_flex().id("note").px(8).py(4).gap(6).items_center().rounded(6).cursor_pointer()
      .text_size(12).text_color(this.note.failed ? t.muted : t.foreground).hover((s) => s.bg(t.raised))
      .tooltip(this.note.tip).on_click((_e, cx) => this.look(cx))
      .child(div().size(7).rounded(4).bg(this.note.failed ? t.dim : t.accent))
      .child(this.busy ? "Checking…" : this.note.text));
  }
}
