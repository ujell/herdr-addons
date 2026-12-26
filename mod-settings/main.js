// ujell's mod set: one panel for the settings of this repository's mods, and a welcome page.
//
// props.role "button" is the layout's button, which opens the panel and, the very first time,
// opens it by itself. Without a role it is the panel. Like Herdr's own Settings, changes are
// written at once: a mod's settings to the shown layout's file, keys to keys.json, and the Gitea
// token to its secrets file.
import { View, div, image, svg } from "gpui-kit";
import { v_flex, h_flex, Scrollbar, InputState, Input } from "gpui-base";
import {
  appHome, checking, closeOverlay, exec, home, nextCommand, openOverlay, pickFolder, props, readTextFile, run, setShared, settings, shared,
  theme, window as app, writeTextFile,
} from "herdr";
import {
  CORE, MODS, NEEDS_CORE, REPLACES, USES_CORE, bindKey, blockOf, hasFilesButton, hasToken, keepsOn, keyOf, propsOf, readDecorations, readHost,
  readLocation, removeMod, setProps, statusOf, switchOff, turnOn, wantsCore, withFilesButton, withToken,
} from "./model.js";

const WELCOMED = "mod-settings.welcomed", KEPT = "mod-settings.kept";
const OVERLAY = { mod: "mod-settings", kind: "dialog", width: 900 };
const SKIES = [[null, "Auto"], ["day", "Day"], ["dusk", "Dusk"], ["night", "Night"]];
const WEATHERS = [[null, "Auto"], ["clear", "Clear"], ["clouds", "Clouds"], ["rain", "Rain"], ["snow", "Snow"], ["fog", "Fog"], ["storm", "Storm"]];
const HEIGHTS = [[200, "Small"], [null, "Medium"], [480, "Large"]]; // quick-answer's own is 320
const BACK = [[3, "3 days"], [null, "A week"], [30, "A month"], ["forever", "Forever"]]; // where-was-i's own is 7
const MARKDOWN = [[null, "Formatted"], ["source", "As source"]]; // files-git's own is formatted
const GREETERS = ["claude", "gpt-sol", "deepseek-v4", "gemma", "scarf", "qwen4"];
const TABS = [{ id: "welcome", title: "Welcome" }, ...MODS, { id: "shortcuts", title: "Shortcuts" }];
const SHORTCUTS = [
  { id: "panel", title: "Open this panel", section: "global", action: "mod.open:mod-settings" },
  { id: "qa-next", title: "Answer the next agent that needs you", mod: "quick-answer", section: "global", action: "quick-answer.next" },
  { id: "qa-close", title: "Close the agent you're answering", mod: "quick-answer", section: "global", action: "quick-answer.close" },
  { id: "office", title: "Show or hide the office", mod: "office-rooms", section: null, action: "layout.toggle:office-rooms" },
  { id: "occ-open", title: "Open OpenCode config", mod: "opencode-config", section: "global", action: "mod.open:opencode-config" },
  { id: "occ-save", title: "Save in OpenCode config", mod: "opencode-config", section: "mod:opencode-config", action: "opencode-config.save" },
  { id: "occ-close", title: "Close OpenCode config", mod: "opencode-config", section: "mod:opencode-config", action: "opencode-config.close" },
];

const secretsFile = () => `${home()}/.config/mcp-secrets.env`;
const copy = (value) => JSON.parse(JSON.stringify(value));
const errorText = (e) => String(e?.message ?? e);

export default class ModSettings extends View {
  init(_props, cx) {
    this.isButton = props()?.role === "button";
    if (this.isButton) {
      if (!checking() && !shared(WELCOMED)) openOverlay({ ...OVERLAY, props: { page: "welcome" } });
      return;
    }
    const page = props()?.page;
    this.page = TABS.some((p) => p.id === page) ? page : "welcome";
    this.file = null; // the shown layout: { name, path, raw, tree, shipped }
    this.keys = null; // { raw, value }
    this.token = false;
    this.installed = new Set();
    this.outfits = [];
    this.outfit = "scarf";
    this.decorations = { days: [], extras: [] }; // what the installed office can put up
    this.errors = {}; // field or setting -> text
    this.notice = null;
    this.queue = Promise.resolve();
    this.fields = {};
    this.makeFields();
    this.handle = cx.focus_handle();
    this.handle.focus();
    if (checking()) return;
    setShared(WELCOMED, true);
    cx.spawn(async (cx) => { await this.load(); cx.notify(); });
    // Follows edits made elsewhere, and a layout switch.
    cx.timer.every(3000, (cx) => cx.spawn(async (cx) => { if (await this.load()) cx.notify(); }));
    // mod-settings.goto:<tab> and mod-settings.close, for keys.json.
    cx.spawn(async (cx) => {
      for (;;) {
        const [name, to] = String(await nextCommand()).split(":");
        if (name === "goto" && TABS.some((p) => p.id === to)) this.go(to, cx);
        else if (name === "close") closeOverlay(props()?.overlay);
      }
    });
  }

  // ---- Files ----------------------------------------------------------------------------------

  // Reads everything again; resolves with whether anything changed.
  async load() {
    const before = JSON.stringify([this.file?.name, this.file?.raw, this.keys?.raw, this.token, [...this.installed], this.notice]);
    const name = String(shared("layout") ?? "main");
    const path = `${appHome()}/layouts/${name}.json`;
    try {
      const raw = await readTextFile(path);
      const shipped = JSON.parse(await readTextFile(`${appHome()}/installed.json`) ?? "{}");
      this.file = { name, path, raw, tree: JSON.parse(raw), shipped: Boolean(shipped[`layout:${name}`]) };
    } catch (e) {
      this.file = { name, path, raw: null, tree: {}, shipped: false };
      this.notice = `The layout “${name}” could not be read: ${errorText(e)}`;
    }
    try {
      const raw = await readTextFile(`${appHome()}/keys.json`);
      this.keys = { raw, value: JSON.parse(raw ?? "{}") };
    } catch (e) {
      this.keys = { raw: null, value: null };
      this.notice = `keys.json could not be read: ${errorText(e)}`;
    }
    const found = await Promise.all(MODS.map((m) => readTextFile(`${appHome()}/mods/${m.id}/mod.json`).catch(() => null)));
    this.installed = new Set(MODS.filter((_m, i) => found[i] !== null).map((m) => m.id));
    // Only whether there is a token is kept, never the text.
    this.token = hasToken(await readTextFile(secretsFile()).catch(() => null));
    if (!this.outfits.length && this.installed.has("office-rooms")) {
      const list = /OUTFITS = (\[[^\]]*\])/.exec(await readTextFile(`${appHome()}/mods/office-rooms/assets.js`).catch(() => "") ?? "");
      try { this.outfits = JSON.parse(list?.[1] ?? "[]"); } catch { this.outfits = []; }
      this.decorations = readDecorations(await readTextFile(`${appHome()}/mods/office-rooms/calendar.js`).catch(() => null));
    }
    this.follow();
    return before !== JSON.stringify([this.file?.name, this.file?.raw, this.keys?.raw, this.token, [...this.installed], this.notice]);
  }

  // One write at a time, each on the file as it is by then. `edit` returns an error or nothing.
  change(id, cx, edit) {
    delete this.errors[id];
    this.notice = null;
    cx.notify();
    this.queue = this.queue.then(() => new Promise((done) => cx.spawn(async (cx) => {
      try {
        const error = await edit();
        if (error) this.errors[id] = error;
      } catch (e) {
        this.notice = `Not saved: ${errorText(e)}`;
      }
      const notice = this.notice;
      await this.load();
      this.notice ??= notice;
      cx.notify();
      done();
    })));
  }

  editLayout(id, cx, edit) {
    this.change(id, cx, async () => {
      await this.load();
      const { path, raw, shipped } = this.file;
      if (raw === null) return "The layout can't be read.";
      if (shipped) return "This is one of Herdr's own layouts: make your own copy first.";
      const tree = JSON.parse(raw);
      const error = edit(tree);
      if (error) return error;
      const next = `${JSON.stringify(tree, null, 2)}\n`;
      if (next === raw) return null;
      if (!this.backedUp) {
        const backup = `${path}.bak-mod-settings`;
        await writeTextFile(backup, raw, await readTextFile(backup));
        this.backedUp = true;
      }
      await writeTextFile(path, next, raw);
      return null;
    });
  }

  setProp(mod, patch, cx, id = mod) {
    this.editLayout(id, cx, (tree) => setProps(tree, mod, patch));
  }

  setOn(mod, on, cx) {
    this.editLayout(mod, cx, (tree) => {
      const kept = { ...(shared(KEPT) ?? {}) };
      if (on) {
        const error = turnOn(tree, mod, this.installed, kept);
        // Without its button there would be no way to open it.
        if (!error && mod === "files-git") this.setFilesButton(true);
        return error;
      }
      const needed = keepsOn(tree, mod);
      if (needed) return needed;
      const taken = removeMod(tree, mod);
      if (taken) setShared(KEPT, { ...kept, [mod]: taken });
      return null;
    });
  }

  setFilesButton(on) {
    setShared("workspace.panels", withFilesButton(shared("workspace.panels"), on));
  }

  setKey(shortcut, text, cx) {
    this.change(`key-${shortcut.id}`, cx, async () => {
      await this.load();
      if (!this.keys.value) return "keys.json has errors: fix it first.";
      const value = copy(this.keys.value);
      const error = bindKey(value, this.sectionOf(shortcut), shortcut.action, text);
      if (error) return error;
      await writeTextFile(`${appHome()}/keys.json`, `${JSON.stringify(value, null, 2)}\n`, this.keys.raw);
      return null;
    });
  }

  sectionOf(shortcut) {
    return shortcut.section ?? `layout:${this.file?.name}`;
  }

  saveToken(cx) {
    const box = this.fields.token, text = box.state.value().trim();
    if (!text) return;
    this.change("token", cx, async () => {
      const path = secretsFile();
      const old = await readTextFile(path);
      const next = withToken(old, text);
      if (next === null) return "That doesn't look like a token.";
      // Files made by Herdr can be read by other users of the computer; this one must not be.
      // On Windows, only you and administrators can read your home folder anyway.
      const unix = app()?.platform !== "windows";
      if (unix) {
        const r = await exec("sh", ["-c", 'umask 077; mkdir -p "${1%/*}"; [ -e "$1" ] || : >"$1"; chmod go-rwx "$1"', "sh", path]);
        if (r.code !== 0) throw new Error(r.stderr.trim());
      }
      await writeTextFile(path, next, unix ? old ?? "" : old);
      box.state.set_value("");
      if (unix) {
        const r = await exec("chmod", ["go-rwx", path]);
        if (r.code !== 0) throw new Error(`the token is saved, but other users can read ${path}`);
      }
      return null;
    });
  }

  saveRepo(folder, cx) {
    const text = folder.trim();
    this.change("repo", cx, async () => {
      if (text) {
        const full = text.replace(/^~(?=$|[\\/])/, home());
        const r = await exec("git", ["rev-parse", "--show-toplevel"], { cwd: full }).catch(() => null);
        if (r?.code !== 0) return "That folder isn't a git checkout.";
      }
      const base = home();
      const short = text === base || text.startsWith(`${base}/`) || text.startsWith(`${base}\\`) ? `~${text.slice(base.length)}` : text;
      this.setProp("mod-updates", { repo: short }, cx, "repo");
      return null;
    });
  }

  // ---- Text fields ----------------------------------------------------------------------------

  // `saved` is the text on disk, which the box follows while nobody types in it; `commit` runs on
  // Enter, and on leaving the box when it has a saved text to differ from.
  field(id, placeholder, commit, saved) {
    const box = { state: InputState.new({ placeholder }), focused: false, shown: "", saved };
    box.state.on("focus", (_e, cx) => { box.focused = true; cx.notify(); });
    box.state.on("change", (_e, cx) => cx.notify());
    box.state.on("submit", (_e, cx) => commit(box.state.value(), cx));
    box.state.on("blur", (_e, cx) => {
      box.focused = false;
      if (saved && box.state.value() !== box.shown) commit(box.state.value(), cx);
      cx.notify();
    });
    this.fields[id] = box;
  }

  makeFields() {
    const prop = (mod, get) => () => String(get(propsOf(this.file?.tree, mod)) ?? "");
    const place = (_text, cx) => {
      const { location, error } = readLocation(this.fields.lat.state.value(), this.fields.lon.state.value());
      if (error) {
        this.errors.location = error;
        return cx.notify();
      }
      this.setProp("office-rooms", { location }, cx, "location");
    };
    this.field("host", "gitea.example.com", (_t, cx) => this.addHost(cx));
    this.field("token", "Paste a new token", (_t, cx) => this.saveToken(cx));
    this.fields.token.state.set_masked(true);
    this.field("lat", "48.1", place, prop("office-rooms", (p) => p.location?.lat));
    this.field("lon", "11.6", place, prop("office-rooms", (p) => p.location?.lon));
    this.field("model", "part of a model's name", (_t, cx) => this.addOutfit(cx));
    this.field("repo", "~/code/herdr-addons", (text, cx) => this.saveRepo(text, cx), prop("mod-updates", (p) => p.repo));
    this.field("address", "192.0.2.10", (_t, cx) => this.addName(cx));
    this.field("name", "laptop", (_t, cx) => this.addName(cx));
    for (const s of SHORTCUTS) {
      this.field(`key-${s.id}`, "not set", (text, cx) => this.setKey(s, text, cx),
        () => keyOf(this.keys?.value, this.sectionOf(s), s.action));
    }
  }

  // Shows the saved texts in the boxes nobody is typing in.
  follow() {
    for (const box of Object.values(this.fields)) {
      const saved = box.saved?.();
      if (saved === undefined || box.focused || saved === box.shown) continue;
      box.shown = saved;
      box.state.set_value(saved);
    }
  }

  // Empties the boxes of an "add" row once what was in them is saved.
  added(cx, error, ...ids) {
    if (error) return;
    for (const id of ids) this.fields[id].state.set_value("");
    cx.notify();
  }

  addHost(cx) {
    const text = this.fields.host.state.value();
    if (!text.trim()) return;
    this.editLayout("host", cx, (tree) => {
      const host = readHost(text);
      if (!host) return "Write the host's name, such as gitea.example.com.";
      const hosts = propsOf(tree, "gitea").hosts ?? [];
      const error = setProps(tree, "gitea", { hosts: hosts.includes(host) ? hosts : [...hosts, host] });
      this.added(cx, error, "host");
      return error;
    });
  }

  addOutfit(cx) {
    const model = this.fields.model.state.value().trim();
    if (!model) return;
    this.editLayout("model", cx, (tree) => {
      const error = setProps(tree, "office-rooms", { outfits: { ...(propsOf(tree, "office-rooms").outfits ?? {}), [model]: this.outfit } });
      this.added(cx, error, "model");
      return error;
    });
  }

  addName(cx) {
    const address = this.fields.address.state.value().trim(), name = this.fields.name.state.value().trim();
    if (!address && !name) return;
    this.editLayout("name", cx, (tree) => {
      if (!address || !name) return "Fill in both the address and the name.";
      if (!/^[0-9a-f.:]+$/i.test(address)) return "Write the address as the indicator shows it, such as 192.0.2.10.";
      const error = setProps(tree, "remote-clients", { names: { ...(propsOf(tree, "remote-clients").names ?? {}), [address]: name } });
      this.added(cx, error, "address", "name");
      return error;
    });
  }

  without(mod, prop, key, cx) {
    this.editLayout(mod, cx, (tree) => {
      const now = propsOf(tree, mod)[prop];
      const rest = Array.isArray(now) ? now.filter((x) => x !== key) : Object.fromEntries(Object.entries(now ?? {}).filter(([k]) => k !== key));
      return setProps(tree, mod, { [prop]: rest });
    });
  }

  // ---- Pieces, after Herdr's Settings -----------------------------------------------------------

  heading(t, text) {
    return div().px(2).pb(8).text_size(13).font_semibold().text_color(t.foreground).child(text);
  }

  caption(t, text) {
    return div().px(2).pt(8).text_size(12).line_height("17px").text_color(t.muted).child(text);
  }

  group(t, title, rows, caption) {
    const shown = rows.filter(Boolean);
    return v_flex().w_full()
      .child(this.heading(t, title))
      .child(v_flex().w_full().rounded(11).border_1().border_color(t.border).bg(t.surface)
        .children(shown.map((row, i) => (i ? row.border_t(1).border_color(t.border) : row))))
      .when(Boolean(caption), (el) => el.child(this.caption(t, caption)));
  }

  row(t, title, about, control, error) {
    return h_flex().w_full().min_h(52).px(16).py(12).gap(12).items_center().flex_wrap()
      .child(v_flex().flex_grow(1).flex_basis(180).min_w(0).gap(3)
        .child(div().text_size(13.5).text_color(t.foreground).child(title))
        .when(Boolean(about), (el) => el.child(div().text_size(12).line_height("17px").text_color(t.muted).child(about)))
        .when(Boolean(error), (el) => el.child(div().text_size(12).line_height("17px").text_color(t.blocked).child(error))))
      .child(h_flex().flex_none().max_w_full().gap(8).items_center().children([control].flat().filter(Boolean)));
  }

  button(t, id, label, onClick, primary = false) {
    return div().id(id).px(12).py(5).rounded(7).border_1().cursor_pointer().text_size(13).flex_none()
      .border_color(primary ? t.solid : t.border).bg(primary ? t.solid : t.raised)
      .text_color(primary ? t.solid_foreground : t.foreground)
      .hover((s) => (primary ? s.opacity(0.9) : s.bg(t.hover)))
      .on_click(onClick).child(label);
  }

  toggle(t, id, on, onClick) {
    return div().id(id).w(36).h(20).rounded(10).p(2).cursor_pointer().flex().bg(on ? t.accent : t.hover)
      .when(on, (el) => el.justify_end()).on_click(onClick)
      .child(div().w(16).h(16).rounded(8).bg(on ? t.accent_foreground : t.muted));
  }

  segmented(t, id, options, current, select) {
    return h_flex().p(2).gap(2).rounded(8).border_1().border_color(t.border).bg(t.background)
      .children(options.map(([value, label]) => div().id(`${id}-${label}`).px(10).py(4).rounded(6).text_size(13).cursor_pointer()
        .when(current === value, (el) => el.bg(t.raised).text_color(t.foreground).border_1().border_color(t.border))
        .when(current !== value, (el) => el.text_color(t.muted).hover((s) => s.text_color(t.foreground)))
        .on_click((_e, cx) => select(value, cx)).child(label)));
  }

  input(t, id, width) {
    const box = this.fields[id];
    return div().w(width).h(30).px(10).rounded(7).border_1().bg(t.background).flex().items_center()
      .border_color(box.focused ? t.accent : t.input)
      .child(Input.new(box.state).h(28).w_full().text_size(13).text_color(t.foreground));
  }

  // One entry of a list, with a button that takes it out.
  entry(t, id, what, onRemove) {
    return h_flex().w_full().min_h(42).px(16).py(8).gap(12).items_center()
      .child(h_flex().flex_1().min_w(0).gap(8).items_center().text_size(13).text_color(t.foreground).children([what].flat()))
      .child(this.button(t, `remove-${id}`, "Remove", onRemove));
  }

  character(outfit, pose, scale) {
    // The office has them at 4x and 6x. Only its .webp poses: walk, run and wave are strips of frames.
    return image(`mods/office-rooms/assets/c-${outfit}-0-${pose}@${scale > 2 ? 6 : 4}x.webp`).w(26 * scale).h(28 * scale).flex_none();
  }

  status(mod) {
    return statusOf(mod, { installed: this.installed, tree: this.file?.tree, token: this.token });
  }

  go(page, cx) {
    this.page = page;
    this.handle.focus();
    cx.notify();
  }

  // ---- Pages ------------------------------------------------------------------------------------

  welcome(t) {
    const all = MODS.map((m) => ({ ...m, status: this.status(m.id) }));
    const todo = all.filter((m) => m.status.state === "setup");
    const color = { ready: t.done, setup: t.blocked, off: t.dim, missing: t.dim };
    const card = (m) => v_flex().id(`card-${m.id}`).flex_grow(1).flex_basis(190).min_w(0).p(14).gap(6).rounded(11).border_1()
      .border_color(t.border).bg(t.surface).cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.go(m.id, cx))
      .child(div().text_size(13.5).font_semibold().text_color(t.foreground).child(m.title))
      .child(div().flex_1().text_size(12).line_height("17px").text_color(t.muted).child(m.about))
      .child(h_flex().pt(4).gap(6).items_center().text_size(12).text_color(m.status.state === "setup" ? t.foreground : t.muted)
        .child(div().size(7).rounded(4).flex_none().bg(color[m.status.state])).child(m.status.text));
    const summary = todo.length
      ? `${todo.length === 1 ? "One mod still needs" : `${todo.length} mods still need`} something from you.`
      : "Everything that is on is ready to use.";
    return v_flex().w_full().gap(18)
      .when(this.installed.has("office-rooms"), (el) => el.child(h_flex().w_full().h(96).px(20).gap(14).items_end().justify_center()
        .rounded(11).bg(t.raised).overflow_hidden().children(GREETERS.map((o) => this.character(o, "cheer", 3)))))
      .child(v_flex().gap(6)
        .child(div().text_size(22).font_semibold().text_color(t.foreground).child("Welcome to ujell's mod set"))
        .child(div().text_size(13.5).line_height("20px").text_color(t.muted)
          .child(`Mods that show your agents at work and keep your computers in step. Pick one to set it up. ${this.file ? summary : ""}`)))
      .child(h_flex().w_full().gap(10).flex_wrap().items_stretch().children(all.map(card)))
      .child(h_flex().w_full().justify_end().gap(8)
        .when(todo.length > 0, (el) => el.child(this.button(t, "w-next", `Set up ${todo[0].title}`, (_e, cx) => this.go(todo[0].id, cx), true)))
        .child(this.button(t, "w-done", todo.length ? "Later" : "Done", () => closeOverlay(props()?.overlay), !todo.length)));
  }

  // The top of a mod's page: what it is, and whether the shown layout has it.
  head(t, mod) {
    const m = MODS.find((x) => x.id === mod), { state } = this.status(mod);
    const on = Boolean(blockOf(this.file?.tree, mod));
    const missing = state === "missing";
    return [
      v_flex().gap(4)
        .child(div().text_size(18).font_semibold().text_color(t.foreground).child(m.title))
        .child(div().text_size(13).line_height("19px").text_color(t.muted).child(m.about)),
      missing
        ? this.group(t, "Install", [this.row(t, "Not installed", `Copy the ${mod} folder of the repository into Herdr's mods folder; its README has the commands.`, null)])
        : mod !== "opencode-config" && this.group(t, "Layout", [
          this.row(t, `${mod === CORE ? "Run" : "Show"} in “${this.file?.name}”`, mod === CORE ? "One pixel wide, by the tabs." : REPLACES[mod] ? `Takes the place of the ${REPLACES[mod].what}.` : "Its settings are kept while it is off.",
            this.toggle(t, `on-${mod}`, on, (_e, cx) => this.setOn(mod, !on, cx)), this.errors[mod]),
          on && this.coreRow(t, mod),
        ].filter(Boolean)),
    ];
  }

  // For a mod that is on without the core it needs or gains from: what that is, and a way to it.
  coreRow(t, mod) {
    if (!wantsCore(mod) || (this.installed.has(CORE) && blockOf(this.file?.tree, CORE))) return null;
    const about = NEEDS_CORE.includes(mod) ? "This mod can't work without it." : `Adds: ${USES_CORE[mod]}`;
    return this.row(t, NEEDS_CORE.includes(mod) ? "Needs ujell core" : "More with ujell core", about, this.installed.has(CORE)
      ? this.button(t, "core-on", "Turn on", (_e, cx) => this.setOn(CORE, true, cx), true)
      : this.button(t, "core-how", "How to install", (_e, cx) => this.go(CORE, cx)), this.errors[CORE]);
  }

  // Which mods the core works for in this layout.
  core(t) {
    const users = MODS.filter((m) => wantsCore(m.id));
    return [this.group(t, "Used by", users.map((m) => this.row(t, m.title,
      NEEDS_CORE.includes(m.id) ? "Can't work without it." : USES_CORE[m.id],
      div().text_size(12).text_color(t.muted).child(blockOf(this.file?.tree, m.id) ? "On" : "Off"))),
    "It has no settings. Past conversations it reads stay in memory.")];
  }

  gitea(t, p) {
    const hosts = p.hosts ?? [];
    return [
      this.group(t, "Hosts", [
        ...hosts.map((h) => this.entry(t, `host-${h}`, h, (_e, cx) => this.without("gitea", "hosts", h, cx))),
        this.row(t, "Add a host", "As in your repositories' remotes, with the port if it has one.",
          [this.input(t, "host", 220), this.button(t, "add-host", "Add", (_e, cx) => this.addHost(cx))], this.errors.host),
      ], "The mod only opens repositories on these hosts, and sends your token to no other."),
      this.group(t, "Token", [
        this.row(t, this.token ? "A token is saved" : "No token yet", "Create one in Gitea under Settings → Applications.",
          [this.input(t, "token", 220), this.button(t, "save-token", this.token ? "Replace" : "Save", (_e, cx) => this.saveToken(cx))], this.errors.token),
      ], "Saved as GITEA_TOKEN in ~/.config/mcp-secrets.env, readable only by you. The rest of that file stays as it is."),
    ];
  }

  office(t, p) {
    const outfits = Object.entries(p.outfits ?? {});
    const tile = (o) => v_flex().id(`outfit-${o}`).w(76).py(6).gap(2).items_center().rounded(8).border_1().cursor_pointer()
      .border_color(o === this.outfit ? t.accent : "#00000000").bg(o === this.outfit ? t.raised : "#00000000").hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { this.outfit = o; cx.notify(); })
      .child(this.character(o, "idle", 2))
      .child(div().w_full().px(2).text_size(10).text_center().truncate().text_color(t.muted).child(o));
    return [
      this.group(t, "Outside", [
        this.row(t, "Your location", "The office follows your sun and weather. Leave empty for clear daylight.",
          [this.input(t, "lat", 90), this.input(t, "lon", 90)], this.errors.location),
        this.row(t, "Light", null, this.segmented(t, "sky", SKIES, p.sky ?? null, (sky, cx) => this.setProp("office-rooms", { sky }, cx))),
        this.row(t, "Weather", null, this.segmented(t, "weather", WEATHERS, p.weather ?? null, (weather, cx) => this.setProp("office-rooms", { weather }, cx))),
      ], "Latitude, then longitude, in degrees; north and east are positive. With weather on Auto they are sent to open-meteo.com every half hour."),
      ...this.festive(t, p),
      this.group(t, "Outfits", [
        ...outfits.map(([model, outfit]) => this.entry(t, `outfit-${model}`,
          [this.outfits.includes(outfit) ? this.character(outfit, "idle", 1) : div(), `${model} wears ${outfit}`],
          (_e, cx) => this.without("office-rooms", "outfits", model, cx))),
        this.row(t, "Dress a model", "Pick the outfit below.",
          [this.input(t, "model", 200), this.button(t, "add-outfit", "Add", (_e, cx) => this.addOutfit(cx))], this.errors.model),
        this.outfits.length > 0 && h_flex().w_full().p(10).gap(2).flex_wrap().children(this.outfits.map(tile)),
      ], "Known models already have their own; an entry here wins."),
    ];
  }

  // The office's decorations: a switch for each, and a look at one out of its time.
  festive(t, p) {
    const { days, extras } = this.decorations;
    if (!days.length) return [];
    const off = Array.isArray(p.decorationsOff) ? p.decorationsOff : [];
    const show = p.decorationsShow ?? null;
    const put = (patch, cx) => this.setProp("office-rooms", patch, cx, "decorations");
    const flip = (ids, on) => (_e, cx) => put({ decorationsOff: switchOff(off, ids, on) }, cx);
    const ids = days.map(([id]) => id);
    const about = {
      seasons: "Trees, grass and flowers through the year. Snow lies only while it snows where you are.",
      birthday: "Cake and party hats, a year after the office first opened and every year from then.",
      friday: "In the waiting room.",
    };
    const cell = ([id, name]) => h_flex().flex_grow(1).flex_basis(250).min_w(0).h(34).px(8).gap(8).items_center().rounded(7).border_1()
      .border_color(show === id ? t.accent : "#00000000").bg(show === id ? t.raised : "#00000000")
      .child(this.toggle(t, `day-${id}`, !off.includes(id), flip([id], off.includes(id))))
      .child(div().id(`look-${id}`).flex_1().min_w(0).truncate().text_size(13).cursor_pointer()
        .text_color(off.includes(id) ? t.muted : t.foreground).tooltip(show === id ? "Back to today" : "Show it now")
        .on_click((_e, cx) => put({ decorationsShow: show === id ? null : id }, cx)).child(name));
    const shown = show && ([...days, ...extras].find(([id]) => id === show)?.[1] ?? show);
    return [
      this.group(t, "Seasons and extras", extras.map(([id, name]) => this.row(t, name, about[id] ?? null,
        this.toggle(t, `extra-${id}`, !off.includes(id), flip([id], off.includes(id)))))),
      this.group(t, "Festive days", [
        this.row(t, shown ? `Showing now: ${shown}` : "Decorated on their days", shown ? "It stays until you go back to today." : "Click a name to see it now.",
          [shown && this.button(t, "days-today", "Back to today", (_e, cx) => put({ decorationsShow: null }, cx), true),
            this.button(t, "days-all", "All on", flip(ids, true)), this.button(t, "days-none", "All off", flip(ids, false))], this.errors.decorations),
        h_flex().w_full().p(10).gap(2).flex_wrap().children(days.map(cell)),
      ], "The dates are worked out for any year. When two share a day, the shorter one shows. Lamps, lanterns and fireworks wait for the dark: set Light to Night to see them."),
    ];
  }

  filesGit(t, p) {
    const button = hasFilesButton(shared("workspace.panels"));
    return [this.group(t, "Panel", [
      this.row(t, "Files button in the tab bar", "Opens and closes the panel.",
        this.toggle(t, "fg-button", button, (_e, cx) => { this.setFilesButton(!button); cx.notify(); })),
      this.row(t, "Markdown files open", "The other way is one click away in the file.",
        this.segmented(t, "fg-markdown", MARKDOWN, p.markdown ?? null, (markdown, cx) => this.setProp("files-git", { markdown }, cx))),
    ])];
  }

  whereWasI(t, p) {
    return [this.group(t, "List", [
      this.row(t, "How far back", "Projects with a note stay longer.",
        this.segmented(t, "wwi-days", BACK, p.days ?? null, (days, cx) => this.setProp("where-was-i", { days }, cx))),
    ], "Everything is read from this computer and stays on it.")];
  }

  answer(t, p) {
    return [this.group(t, "Look", [
      this.row(t, "Height of the terminal", "How much room an agent gets when you open it.",
        this.segmented(t, "qa-height", HEIGHTS, p.height ?? null, (height, cx) => this.setProp("quick-answer", { height }, cx))),
    ], "Click a line to open its agent, or set a key under Shortcuts.")];
  }

  updates(t) {
    return [this.group(t, "Repository", [
      this.row(t, "Your checkout", "The folder you cloned the mods into.", [
        this.input(t, "repo", 260),
        this.button(t, "pick-repo", "Choose…", (_e, cx) => cx.spawn(async (cx) => {
          const folder = await pickFolder({ prompt: "Choose" });
          if (folder) this.saveRepo(folder, cx);
        })),
      ], this.errors.repo),
    ], "Checked when Herdr starts and every hour. Nothing is updated for you.")];
  }

  remote(t, p) {
    return [
      this.group(t, "Names", [
        ...Object.entries(p.names ?? {}).map(([address, name]) => this.entry(t, `name-${address}`,
          [name, div().text_color(t.muted).child(address)], (_e, cx) => this.without("remote-clients", "names", address, cx))),
        this.row(t, "Name a computer", "Its address, as the indicator's tooltip shows it.",
          [this.input(t, "address", 140), this.input(t, "name", 120), this.button(t, "add-name", "Add", (_e, cx) => this.addName(cx))], this.errors.name),
      ]),
      this.group(t, "Look", [
        this.row(t, "Line along the top", "Matches a status bar that has one.",
          this.toggle(t, "rc-border", p.border === true, (_e, cx) => this.setProp("remote-clients", { border: p.border === true ? null : true }, cx))),
      ]),
    ];
  }

  opencode(t) {
    return [this.group(t, "OpenCode", [
      this.row(t, "Providers, models, permissions and agents", "They have a dialog of their own.",
        this.button(t, "open-occ", "Open", () => { closeOverlay(props()?.overlay); run("mod.open", { name: "opencode-config" }); }, true)),
    ], "Its shortcuts are under Shortcuts.")];
  }

  shortcuts(t) {
    const usable = SHORTCUTS.filter((s) => !s.mod || this.installed.has(s.mod));
    return [
      v_flex().gap(4)
        .child(div().text_size(18).font_semibold().text_color(t.foreground).child("Shortcuts"))
        .child(div().text_size(13).line_height("19px").text_color(t.muted).child("Type a key such as ctrl-shift-i and press Enter. Empty the box to remove it.")),
      this.group(t, "Keys", usable.map((s) => this.row(t, s.title, s.section === null ? `In the layout “${this.file?.name}”.` : null,
        this.input(t, `key-${s.id}`, 170), this.errors[`key-${s.id}`])), "Saved in keys.json. Herdr's own keys are under Settings."),
    ];
  }

  body(t) {
    if (this.page === "welcome") return this.welcome(t);
    let parts;
    if (this.page === "shortcuts") parts = this.shortcuts(t);
    else {
      const p = propsOf(this.file?.tree, this.page);
      const pages = { "files-git": () => this.filesGit(t, p), "where-was-i": () => this.whereWasI(t, p), "quick-answer": () => this.answer(t, p), gitea: () => this.gitea(t, p), "office-rooms": () => this.office(t, p), "mod-updates": () => this.updates(t), "remote-clients": () => this.remote(t, p), "opencode-config": () => this.opencode(t), [CORE]: () => this.core(t) };
      const usable = this.installed.has(this.page) && (this.page === "opencode-config" || this.page === CORE || blockOf(this.file?.tree, this.page));
      parts = [...this.head(t, this.page), ...(usable ? pages[this.page]?.() ?? [] : [])];
    }
    return v_flex().w_full().gap(20).children(parts.filter(Boolean));
  }

  banner(t) {
    if (this.notice) return div().px(14).py(10).rounded(9).bg(t.raised).text_size(12.5).line_height("18px").text_color(t.blocked).child(this.notice);
    if (!this.file?.shipped) return null;
    return h_flex().px(14).py(10).gap(12).items_center().rounded(9).bg(t.raised)
      .child(div().flex_1().min_w(0).text_size(12.5).line_height("18px").text_color(t.foreground)
        .child(`“${this.file.name}” is one of Herdr's own layouts, which can't be changed. Make your own copy to put mods in it.`))
      .child(this.button(t, "clone", "Make my copy", (_e, cx) => {
        run("layout.clone", { name: this.file.name });
        cx.spawn(async (cx) => { await cx.sleep(800); await this.load(); cx.notify(); });
      }, true));
  }

  render() {
    const t = theme();
    if (this.isButton) {
      return h_flex().size_full().items_center().justify_center().bg(t.chrome)
        .child(div().id("open").p(6).rounded(7).cursor_pointer().hover((s) => s.bg(t.hover)).tooltip("ujell's mod set")
          .on_click(() => openOverlay(OVERLAY)).child(svg("mods/mod-settings/sliders.svg").size(15).text_color(t.muted)));
    }
    const zoom = settings().zoom, viewport = globalThis.window.viewport_size();
    const nav = v_flex().min_h_full().p(10).gap(2)
      .child(div().px(10).pt(6).pb(12).text_size(16).font_semibold().text_color(t.foreground).child("ujell's mod set"))
      .children(TABS.map((s) => {
        const on = s.id === this.page;
        const state = this.file && MODS.some((m) => m.id === s.id) ? this.status(s.id).state : null;
        return h_flex().id(`tab-${s.id}`).gap(10).px(10).py(7).items_center().rounded(7).cursor_pointer()
          .bg(on ? t.raised : "#00000000").hover((st) => st.bg(t.hover)).on_click((_e, cx) => this.go(s.id, cx))
          .child(div().flex_1().text_size(13.5).text_color(on ? t.foreground : state === "missing" || state === "off" ? t.dim : t.muted).child(s.title))
          .when(state === "setup", (el) => el.child(div().size(7).rounded(4).bg(t.blocked)));
      }));
    const banner = this.banner(t);
    return h_flex().id("mod-settings").track_focus(this.handle).w_full().items_start().min_h(0)
      .h(Math.max(1, Math.min(640, viewport.height * 0.85 / zoom - 2)))
      .child(div().id("ms-nav").flex_none().w(190).h_full().min_h(0).border_r(1).border_color(t.border).overflow_y_scrollbar().child(nav))
      .child(div().relative().flex_1().min_w(0).h_full()
        .child(div().id(`ms-body-${this.page}`).size_full().overflow_y_scroll()
          .child(v_flex().px(28).py(22).gap(18).children([banner, this.body(t)].filter(Boolean))))
        .child(Scrollbar.vertical(`ms-body-${this.page}`).mode("always").absolute().inset_0()));
  }
}
