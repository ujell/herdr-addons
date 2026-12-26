// The READMEs' pictures: each mod's own main.js runs with stand-ins for Herdr's modules and made-up
// projects, is drawn as a web page, and photographed by a headless Chrome into docs/<scene>.png.
//
//   node docs/tools/pictures.mjs                  all of them
//   node docs/tools/pictures.mjs gitea mod-updates   only these
//
// Needs Node 24 or newer, a Herdr that has been started once (for its icons), a network connection
// (the Geist font comes from Google Fonts), and Chrome or Chromium: its path in CHROME, or the one
// Playwright installed. Only made-up names belong in the scenes: this repository is public.
import { spawn } from "node:child_process";
import { registerHooks } from "node:module";
import { globSync, mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const DOCS = join(import.meta.dirname, ".."), REPO = join(DOCS, "..");
const APP = process.env.HERDR_APP_HOME || join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "herdr-app");
const load = (path) => import(pathToFileURL(join(REPO, path)).href);
// Herdr's light theme, "paper", as theme() gives it.
const T = { accent: "#1f62d0", accent_foreground: "#ffffff", ansi1: "#c62a2a", ansi2: "#1a7f37", ansi3: "#8f5d00", ansi4: "#1f62d0", ansi5: "#7a45c8", ansi6: "#0f6f74",
  background: "#ffffff", blocked: "#c93c2c", border: "#00000017", canvas: "#fafaf9", chrome: "#f1f1ee", dim: "#7f7f81", done: "#2f6fe4", foreground: "#1b1b1e", hover: "#0000000c",
  idle: "#a8a8aa", input: "#00000026", muted: "#69696b", popover: "#ffffff", raised: "#f6f6f6", ring: "#5f5f62", selected: "#00000012", solid: "#1b1b1e", solid_foreground: "#ffffff",
  surface: "#ffffff", unknown: "#a8a8aa", working: "#9a6700" };
const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR, NOW = Date.now();
const H = globalThis.H = { files: {}, props: {}, shared: {}, layout: { id: "root", type: "row", children: [] }, spaces: [], panes: [], agents: [], terminals: [], known: [], unknown: new Set() };
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.window = { viewport_size: () => ({ width: 1500, height: 1000 }) };

const px = (v) => (typeof v === "number" ? `${v}px` : v);
const asset = (src) => [src.startsWith("mods/") ? join(REPO, src.slice(5)) : null, join(APP, src)].find((p) => p && existsSync(p));
const uri = (src) => !asset(src) ? (() => { throw new Error(`the mod asks for a picture that doesn't exist: ${src}`); })() : `data:image/${src.endsWith("svg") ? "svg+xml" : src.split(".").pop()};base64,${readFileSync(asset(src)).toString("base64")}`;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const VAL = { w: "width", h: "height", bg: "background", opacity: "opacity", text_size: "font-size", text_color: "color", rounded: "border-radius", rounded_bl: "border-bottom-left-radius",
  border: "border-width", border_t: "border-top-width", border_b: "border-bottom-width", border_l: "border-left-width", border_r: "border-right-width", border_color: "border-color",
  p: "padding", px: "padding-inline", py: "padding-block", pt: "padding-top", pb: "padding-bottom", pl: "padding-left", pr: "padding-right", m: "margin", mx: "margin-inline", my: "margin-block",
  mt: "margin-top", mb: "margin-bottom", ml: "margin-left", mr: "margin-right", gap: "gap", min_w: "min-width", max_w: "max-width", min_h: "min-height", max_h: "max-height",
  line_height: "line-height", left: "left", right: "right", top: "top", bottom: "bottom", flex_grow: "flex-grow", flex_basis: "flex-basis", font_family: "font-family" };
const FLAG = { absolute: "position:absolute", relative: "position:relative", inset_0: "inset:0", flex: "display:flex", flex_col: "flex-direction:column", flex_wrap: "flex-wrap:wrap", flex_none: "flex:none",
  flex_1: "flex:1 1 0", flex_auto: "flex:1 1 auto", flex_initial: "flex:0 1 auto", items_center: "align-items:center", items_start: "align-items:flex-start", items_end: "align-items:flex-end", items_stretch: "align-items:stretch", text_center: "text-align:center", text_right: "text-align:right",
  justify_center: "justify-content:center", justify_end: "justify-content:flex-end", justify_between: "justify-content:space-between", self_start: "align-self:flex-start",
  size_full: "width:100%;height:100%", w_full: "width:100%", h_full: "height:100%", min_h_full: "min-height:100%", max_w_full: "max-width:100%",
  overflow_hidden: "overflow:hidden", overflow_y_scroll: "overflow:hidden", overflow_scroll: "overflow:hidden", overflow_y_scrollbar: "overflow:hidden", overflow_x_scrollbar: "overflow:hidden",
  truncate: "overflow:hidden;text-overflow:ellipsis;white-space:nowrap", font_semibold: "font-weight:600", font_bold: "font-weight:700", font_medium: "font-weight:500", whitespace_nowrap: "white-space:nowrap",
  rounded_full: "border-radius:999px", border_1: "border-width:1px", border_2: "border-width:2px", border_l_1: "border-left-width:1px", border_r_1: "border-right-width:1px", border_dashed: "border-style:dashed" };
const QUIET = /^(on_|track_|cursor_|hover$|active$|tooltip$|mode$|spin$|id$|block_mouse|disabled$|transition$|viewport_from_layout$)/;
function el(first = "", kind = "div", src = "") {
  const s = [first], kids = [];
  const e = new Proxy({}, { get(_, k) {
    if (k === "html") return () => {
      if (kind === "svg") { const u = uri(src); s.push(`background:currentColor;flex-shrink:0;-webkit-mask:url(${u}) center/contain no-repeat`); return `<div style="${s.join(";")}"></div>`; }
      if (kind === "img") return `<img src="${uri(src)}" style="${s.join(";")}">`;
      return `<div style="${s.join(";")}">${kids.map((c) => (c?.html ? c.html() : esc(c))).join("")}</div>`;
    };
    if (k === "then" || typeof k === "symbol") return undefined;
    return (...a) => {
      if (k === "child") kids.push(a[0]);
      else if (k === "children") kids.push(...[...a[0]].filter((x) => x !== null && x !== undefined && x !== false));
      else if (k === "when") { if (a[0]) a[1](e); }
      else if (k === "size") s.push(`width:${px(a[0])};height:${px(a[0])}`);
      else if (k === "frames") kids.push(a[0][1]);
      else if (k === "loop") s.push(a[0] === "opacity" ? `opacity:${a[1].from > a[1].to ? 1 : 0}` : `${VAL[a[0]]}:${px(a[1].to)}`);
      else if (FLAG[k]) s.push(FLAG[k]);
      else if (VAL[k]) s.push(`${VAL[k]}:${["opacity", "flex_grow"].includes(k) ? a[0] : px(a[0])}`);
      else if (!QUIET.test(k)) H.unknown.add(k);
      return e;
    };
  } });
  return e;
}
class State {
  constructor(o) { this.o = o; this.v = o.value ?? ""; }
  on() {} focus() {} blur() {} release() {} set_masked() { this.masked = true; }
  value() { return this.v; } set_value(v) { this.v = v ?? ""; }
}
const colorJson = (text) => esc(text).replace(/("(?:[^"\\]|\\.)*")(\s*:)?|\b(true|false|null)\b|(-?\b\d+\b)/g, (m, str, colon, word, num) =>
  str ? (colon ? `${str}${colon}` : `<span style="color:${T.ansi2}">${str}</span>`) : `<span style="color:${word ? T.ansi6 : T.ansi1}">${m}</span>`);
// Enough Markdown for a picture: headings, lists, quotes, bold, code and links.
const markdown = (text) => esc(text).replace(/```\w*\n([\s\S]*?)```/g, (_m, code) => `<pre style="margin:0 0 10px;padding:9px 12px;border-radius:7px;background:${T.raised};font:12px/1.5 'Geist Mono'">${code.trim()}</pre>`)
  .replace(/^(#+) (.*)$/gm, (_m, h, title) => `<div style="font-weight:600;font-size:${23 - 4 * h.length}px;margin:${h.length > 1 ? 12 : 0}px 0 6px">${title}</div>`)
  .replace(/^- (.*)$/gm, `<div style="padding-left:14px;text-indent:-10px">• $1</div>`).replace(/^(?=[^<\n])(.+)$/gm, (line) => (/^[\w*`[]/.test(line) ? `<div style="margin-bottom:8px">${line}</div>` : line))
  .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`([^`\n]+)`/g, `<span style="font:12px 'Geist Mono';background:${T.raised};border-radius:4px;padding:1px 4px">$1</span>`)
  .replace(/\[(.+?)\]\(.+?\)/g, `<span style="color:${T.accent}">$1</span>`);
H.kit = { View: class {}, div: () => el(), svg: (s) => el("", "svg", s), image: (s) => el("", "img", s) };
H.base = { v_flex: () => el("display:flex;flex-direction:column"), h_flex: () => el("display:flex;align-items:center"), Scrollbar: { vertical: () => el("display:none") },
  ScrollHandle: { new: () => ({ scroll_to_item() {} }) }, InputState: { new: (o) => new State(o) }, EditorState: { new: (o) => new State(o) },
  Input: { new: (st) => el("display:flex;align-items:center;overflow:hidden;white-space:nowrap").child(st.v ? el().child(st.v) : el(`color:${T.dim}`).child(st.o.placeholder ?? "")) },
  TextView: { markdown: (_id, text) => { const view = { html: () => `<div>${markdown(text)}</div>`, selectable: () => view, on_link_click: () => view }; return view; } },
  v_virtual_list: (_id, count, _height, _key, rows) => el("display:flex;flex-direction:column").children(rows({ start: 0, end: count })),
  Editor: { new: (st) => ({ size_full() { return this; }, html: () => `<div style="font:12.5px/1.5 'Geist Mono';white-space:pre-wrap;padding:2px 4px;color:${T.foreground}">${colorJson(st.v)}</div>` }) } };
const no = async () => ({ code: 1, stdout: "", stderr: "" });
H.herdr = { theme: () => T, checking: () => false, props: () => H.props, shared: (k) => H.shared[k], setShared: (k, v) => { H.shared[k] = v; }, layout: () => H.layout, layoutOptions: () => ({}),
  home: () => "/home/alice", appHome: () => "/app", settings: () => ({ zoom: 1 }), window: () => ({ active: true, visible: true, platform: "macos", titlebar: "native" }),
  spaces: () => H.spaces, panes: () => H.panes, agents: () => H.agents, terminals: () => H.terminals, machines: () => H.machines ?? [], focused: () => null, knownAgents: async () => H.known,
  readTextFile: async (p) => H.files[p] ?? null, writeTextFile: no, exec: (c, a, o) => H.exec?.(c, a, o) ?? no(), hc: (a) => H.hc?.(a) ?? no(),
  run() {}, openOverlay() {}, closeOverlay() {}, notify() {}, pickFolder: no, nextCommand: () => new Promise(() => {}), watchFolder: () => Object.assign(new Promise(() => {}), { cancel() {} }) };
const stub = (o, n) => Object.keys(o).map((k) => `export const ${k} = H.${n}.${k};`).join("");
registerHooks({
  resolve: (s, c, next) => (["gpui-kit", "gpui-base", "herdr"].includes(s) ? { url: `stub:${s}`, shortCircuit: true, format: "module" } : next(s, c)),
  load: (u, c, next) => (u.startsWith("stub:") ? { source: u.endsWith("herdr") ? stub(H.herdr, "herdr") : u.endsWith("base") ? stub(H.base, "base") : stub(H.kit, "kit"), format: "module", shortCircuit: true } : next(u, c)),
});
let seed = 7;
Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const cx = { focus_handle: () => ({ focus() {} }), timer: { every() {}, after() {} }, spawn: (f) => f(cx), notify() {}, sleep: async () => {} };
const wait = () => new Promise((r) => setTimeout(r, 60));
// The ujell-core mod as the others find it while it runs.
async function startCore() {
  const { createCore } = await load("ujell-core/core.js");
  return (globalThis.ujellCore = Object.assign(createCore(), { beat: Date.now() }));
}
async function start(mod, props = {}) {
  H.props = props;
  const { default: Mod } = await load(`${mod}/main.js`);
  const v = new Mod();
  v.init({}, cx);
  await wait();
  return v;
}

// ---- The made-up projects ----------------------------------------------------------------------
const CLAUDE = { key: "claude", name: "Claude Code", icon: "icons/claude.svg", tint: false, agent: true };
const OPENCODE = { key: "opencode", name: "OpenCode", icon: "icons/opencode.svg", tint: true, agent: true };
const CODEX = { key: "codex", name: "Codex", icon: "icons/codex.svg", tint: false, agent: true };
const SHELL = { key: "shell", name: "Terminal", icon: "icons/shell.svg", tint: true, shell: true };
function world() {
  const add = (id, name, folder, tabs, more = {}) => {
    const space = { id, name, folder: `/home/alice/${folder}`, tabs: [], status: "idle", ...more };
    tabs.forEach(([title, program, status, since, extra = {}], i) => {
      const tab = `${id}-${i}`, address = extra.address ?? `t-${tab}`;
      space.tabs.push({ id: tab, name: program.name, named: false, active: Boolean(space.active) && i === 0, status });
      H.panes.push({ pane: `p-${tab}`, tab, terminal: address, cwd: space.folder, program, status, title, focused: Boolean(space.active) && i === 0 });
      H.terminals.push({ address, state: "live", title, cwd: space.folder, program, status, status_ms: NOW - since, ...extra });
      if (program.agent) H.agents.push({ address, pane: `p-${tab}`, tab, tab_name: program.name, space: id, space_name: name, status, since: NOW - since, title, program,
        app: program.key === "claude" ? "claude-code" : program.key, focused: Boolean(space.active) && i === 0 });
    });
    H.spaces.push(space);
  };
  add("s1", "storefront", "storefront", [["Speed up the product search", CLAUDE, "working", 4 * MIN], ["Dark mode for the checkout", OPENCODE, "working", 9 * MIN], ["Fix the flaky cart test", CLAUDE, "done", 2 * MIN]], { active: true });
  add("s2", "billing-api", "billing-api", [["Move invoices to the new queue", CLAUDE, "blocked", 3 * MIN, { report: { kind: "permission", msg: "Run npm run migrate against the staging database" } }], ["Write tests for refunds", CODEX, "idle", 47 * MIN]]);
  add("s3", "handbook", "handbook", [["Rewrite the onboarding page", OPENCODE, "blocked", 12 * MIN, { report: { kind: "question", msg: "Should the old page redirect, or stay as an archive?" } }]]);
  add("s4", "weather-app", "weather-app", [["Terminal", SHELL, null, 0]]);
  H.shared["space.colors"] = { s1: "ansi6", s2: "ansi3", s3: "ansi4", s4: "ansi5", s5: "ansi2" };
}

// ---- The scenes --------------------------------------------------------------------------------
const frame = (inner, w, h, more = "") => `<div style="width:${w}px;height:${h}px;overflow:hidden;position:relative;border:1px solid #d5d5d0;border-radius:11px;background:${T.background};${more}">${inner}</div>`;
const page = (html, w, h, zoom = 1) => ({ html, w, h, zoom });
const tip = (text) => `<div style="display:inline-block;white-space:pre-line;padding:7px 11px;border-radius:7px;background:${T.popover};border:1px solid #d5d5d0;font-size:12px;color:${T.foreground}">${esc(text)}</div>`;

async function sidebar(past) {
  H.spaces = []; H.panes = []; H.agents = []; H.terminals = [];
  world();
  H.hc = async () => ({ code: 0, stdout: JSON.stringify({ machines: [{ name: "build-box", state: "connected" }] }), stderr: "" });
  H.machines = [{ name: "build-box", layout: "ready" }];
  H.spaces.push({ id: "s5", name: "release-bot", folder: "/home/alice/release-bot", machine: "build-box", tabs: [{ id: "s5-0", name: "Claude Code", named: false }] });
  H.panes.push({ pane: "p-s5-0", tab: "s5-0", terminal: "build-box/t1", cwd: "/home/alice/release-bot", program: CLAUDE, status: "working", title: "Draft the release notes" });
  H.agents.push({ address: "build-box/t1", pane: "p-s5-0", tab: "s5-0", tab_name: "Claude Code", space: "s5", space_name: "release-bot", status: "working", since: NOW - 22 * MIN, title: "Draft the release notes", program: CLAUDE, app: "claude-code" });
  H.terminals.push({ address: "k1", parent: "t-s1-0", state: "live", name: "Benchmark the index", program: CLAUDE, status: "working" }, { address: "k2", parent: "t-s1-0", state: "live", name: "Read the query logs", program: CLAUDE, status: "done" });
  H.terminals.push({ address: "build-box/t1", state: "live", program: CLAUDE, status: "working", labels: { "claude.task.5e55.a1": JSON.stringify({ kind: "subagent", title: "Collect the merged changes" }) } });
  const v = await start("spaces-agents");
  const git = (folder, branch, ahead = 0, behind = 0, on = null) => { v.git[JSON.stringify([on, `/home/alice/${folder}`])] = { name: folder, branch, ahead, behind, repo: folder, linked: false }; };
  git("storefront", "faster-search", 2); git("billing-api", "main", 0, 1); git("handbook", "main"); git("weather-app", "main"); git("release-bot", "main", 0, 0, "build-box");
  const session = { id: "ses1", title: "Dark mode for the checkout", model: { providerID: "openai", id: "gpt-6.1-sol" }, location: { directory: "/home/alice/storefront" } };
  const child = { id: "ses2", parentID: "ses1", title: "Check the contrast", agent: "explore", model: { providerID: "deepseek", id: "deepseek-v4-flash" } };
  const other = { id: "ses3", title: "Rewrite the onboarding page", model: { providerID: "qwen", id: "qwen3.8" } };
  if (globalThis.ujellCore) globalThis.ujellCore.opencode.looks = new Map([[null, { jobs: [{ id: "j1", kind: "subagent", status: "running", sessionID: "ses1", childSessionID: "ses2", description: "Check the contrast", agent: "explore" }],
    records: { "t-s1-1": { records: { ses1: {} } }, "t-s3-0": { records: { ses3: {} } } }, sessions: [session, child, other], active: { ses1: {}, ses2: {}, ses3: {} } }]]);
  if (past) {
    const c = (title, ago, app = "claude") => ({ app, id: title, title, folder: "/home/alice/weather-app", updated: NOW - ago });
    v.past.set("s4", { items: [c("Show the rain radar on the map", 5 * HOUR), c("Cache the forecast for an hour", DAY, "opencode"), c("Pick icons for the widget", 2 * DAY), c("Why is the first load slow?", 6 * DAY)], failed: [], all: false });
  }
  return v.render(cx).html();
}

const SCENES = {
  async "spaces-agents"() {
    await startCore();
    return page(frame(await sidebar(true), 372, 642), 372, 642);
  },
  // The same sidebar without the core and with it.
  async "ujell-core"() {
    const without = await sidebar(false);
    await startCore();
    const titled = (title, html) => `<div><div style="padding:0 0 8px 4px;font-weight:600;color:${T.muted}">${title}</div>${frame(html, 372, 520)}</div>`;
    return page(`<div style="display:flex;gap:20px">${titled("Without ujell core", without)}${titled("With ujell core", await sidebar(true))}</div>`, 764, 550);
  },
  async "where-was-i"() {
    await startCore();
    world();
    H.agents = H.agents.filter((a) => a.space === "s1"); H.spaces = H.spaces.filter((s) => s.id !== "s3");
    H.exec = no;
    const f = (x) => `/home/alice/${x}`, key = (x) => `|${f(x)}`;
    H.shared["where-was-i.kept"] = { notes: { [key("handbook")]: "Ask Sam which screenshots are out of date" }, hidden: { [key("scratch")]: { at: NOW } } };
    H.shared["where-was-i.seen"] = { "claude:b1": { status: "blocked", at: NOW - 3 * HOUR }, "opencode:h1": { status: "done", at: NOW - 27 * HOUR }, "claude:w1": { status: "working", at: NOW - 30 * HOUR } };
    const v = await start("where-was-i");
    const c = (app, id, folder, title, prompt, ago) => ({ app, id, folder: f(folder), title, prompt, updated: NOW - ago });
    v.claude = [c("claude", "s1", "storefront", "Speed up the product search", "The search takes two seconds on the big catalogue. Find out why, and fix the slowest part first.", 4 * MIN),
      c("claude", "s2", "storefront", "Fix the flaky cart test", "", HOUR),
      c("claude", "b1", "billing-api", "Move invoices to the new queue", "Go on with the migration, but ask me before you touch staging.", 3 * HOUR),
      c("claude", "w1", "weather-app", "Show the rain radar on the map", "Use the free tile server, and keep the old map as a fallback.", 30 * HOUR), c("claude", "w2", "weather-app", "Pick icons for the widget", "", 40 * HOUR),
      c("claude", "x", "scratch", "Try the new parser", "", 5 * HOUR)];
    v.opencode = [c("opencode", "h1", "handbook", "Rewrite the onboarding page", "", 27 * HOUR), c("opencode", "w3", "weather-app", "Cache the forecast for an hour", "", 45 * HOUR)];
    v.git = { [f("storefront")]: { branch: "faster-search", changed: 6, ahead: 2, behind: 0 }, [f("billing-api")]: { branch: "new-queue", changed: 3, ahead: 1, behind: 2 },
      [f("handbook")]: { branch: "main", changed: 0, ahead: 0, behind: 0 }, [f("weather-app")]: { branch: "radar", changed: 11, ahead: 0, behind: 0 } };
    v.loaded = true; v.failed = [];
    return page(frame(v.render(cx).html(), 372, 452), 372, 452);
  },
  async "quick-answer"() {
    world();
    H.layout = { id: "root", children: [{ id: "quick-answer", type: "block", size: { px: 61 } }, { id: "quick-answer-terminal", content: { terminal: "t-s2-0" }, size: { px: 190 } }] };
    const v = await start("quick-answer");
    v.fit = () => {};
    const l = (text, color = T.foreground) => `<span style="color:${color}">${esc(text)}</span>\n`;
    const terminal = l("I moved the invoice jobs to the new queue. The last step changes the staging database.", T.foreground) + "\n" + l("  npm run migrate -- --env staging", T.ansi4) + l("  Adds the table invoice_jobs", T.muted) + "\n"
      + l("Do you want to proceed?") + l("❯ 1. Yes", T.accent) + l("  2. Yes, and don't ask again for this command", T.muted) + l("  3. No, and say what to do instead", T.muted);
    return page(frame(`<div style="height:61px">${v.render(cx).html()}</div><pre style="margin:0;padding:14px 18px;border-top:1px solid ${T.border};font:13px/1.45 'Geist Mono'">${terminal}</pre>`, 860, 262), 860, 262);
  },
  async "tab-shortcuts"() {
    world();
    H.spaces[0].tabs.splice(1, 1);
    H.shared["workspace.panels"] = ["files", "changes"];
    H.known = [{ ...CLAUDE, installed: true, run: ["claude"] }, { ...OPENCODE, installed: true, run: ["opencode"] }, { ...CODEX, installed: true, run: ["codex"] }];
    const v = await start("tab-shortcuts");
    return page(frame(v.render(cx).html(), 1080, 44), 1080, 44);
  },
  async "files-git"() {
    const root = "/home/alice/shop";
    H.spaces = [{ id: "s1", name: "shop", folder: root, active: true }];
    H.herdr.settings = () => ({ zoom: 1, font_size: 12, font_family: "Geist Mono" });
    const folders = { "": "dapi dstorefront fREADME.md fcompose.yaml", "/storefront": "ddocs dsrc fREADME.md fpackage.json", "/storefront/src": "dcart fsearch.js findex.js", "/storefront/docs": "fsearch.md" };
    const branch = (name, ahead, behind) => `# branch.oid 1\0# branch.head ${name}\0# branch.ab +${ahead} -${behind}\0`;
    const line = (xy, path) => `1 ${xy} N... 1 1 1 1 1 ${path}\0`;
    const status = { "/api": branch("main", 0, 1) + line(".M", "queue.js"),
      "/storefront": branch("faster-search", 2, 0) + line(".M", "README.md") + "? docs/search.md\0" + line(".M", "src/search.js") + line(".D", "src/old-search.js") };
    const diff = ["@@ -8,7 +8,9 @@ export function search(text) {", "   const words = split(text);", "-  const all = loadProducts();", "-  return all.filter((p) => matches(p, words));", "+  const found = index.find(words);",
      "+  // Exact names first.", "+  found.sort(byName(text));", "+  return found.slice(0, 50);", " }", " ", " export function suggest(text) {"].join("\n").replace(/(?<=^.) +/gm, (s) => "\u00a0".repeat(s.length)); // a page drops spaces
    H.exec = async (c, a, o) => {
      const ok = (stdout) => ({ code: 0, stdout, stderr: "" });
      if (c === "sh") return ok(a[1].startsWith("case") ? "api\0storefront\0" : (folders[a[3].slice(root.length)] ?? "").split(" ").filter(Boolean).map((x) => `${x}\0`).join(""));
      const at = status[o.cwd.slice(root.length)];
      if (!at) return { code: 128, stdout: "", stderr: "" };
      if (a.includes("--numstat")) return ok("6\t1\tqueue.js\0" + "3\t1\tREADME.md\0" + "4\t2\tsrc/search.js\0" + "0\t38\tsrc/old-search.js\0");
      return ok(a.includes("status") ? at : a.includes("rev-parse") ? "\n" : diff);
    };
    H.files[`${root}/storefront/docs/search.md`] = "# How search works\n\nEvery product name goes into an **index** when the shop starts, so a search never reads the whole catalogue.\n\n## Order\n\n- Exact names first\n- Then names that start with the text\n- Then everything else, see [`src/search.js`](../src/search.js)\n\n## Try it\n\n```sh\nnpm run search -- \"red shoes\"\n```\n";
    H.files[`${root}/storefront/src/search.js`] = "x";
    const v = await start("files-git");
    v.folders = new Set(["storefront", "storefront/src", "storefront/docs"]);
    v.refresh(cx);
    await wait();
    const shots = [v.render(cx).html()];
    for (const [file, mode] of [["storefront/docs/search.md", "formatted"], ["storefront/src/search.js", "changes"]]) {
      v.show(file, cx, mode);
      await wait();
      shots.push(v.render(cx).html());
    }
    return page(`<div style="display:flex;gap:16px">${shots.map((s, i) => frame(s, [330, 380, 420][i], 410)).join("")}</div>`, 1162, 410);
  },
  async gitea() {
    H.files["/home/alice/.config/mcp-secrets.env"] = "";
    const v = await start("gitea", { role: "list", host: "gitea.example.com", owner: "team", repo: "storefront" });
    const label = { bug: ["bug", "d73a4a"], idea: ["idea", "a2dcef"], ui: ["design", "c5a3ff"], soon: ["next release", "0e8a16"] };
    const i = (index, title, author, ago, ...labels) => ({ index, title, state: "open", author, body: "", labels: labels.map((k) => ({ name: label[k][0], color: label[k][1] })), updated: new Date(NOW - ago).toISOString() });
    v.error = null;
    v.issues = [i(128, "Search is slow with more than 10,000 products", "alice", 25 * MIN, "bug", "soon"), i(127, "Cart forgets the coupon after a reload", "sam", 2 * HOUR, "bug"), i(124, "Dark mode for the checkout", "kim", 7 * HOUR, "ui", "soon"),
      i(121, "Let people save a cart for later", "sam", DAY, "idea"), i(119, "Product photos jump while they load", "kim", 3 * DAY, "bug", "ui"), i(116, "Export orders as a spreadsheet", "alice", 6 * DAY, "idea")];
    const list = v.render(cx).html();
    v.detail = { index: 128, issue: { ...v.issues[0], body: "With the big demo catalogue, typing in the search box takes about two seconds per letter. With the small one it is instant." }, error: null,
      comments: [{ author: "sam", body: "Same here. It loads every product before it filters.", created: new Date(NOW - 5 * HOUR).toISOString() }, { author: "alice", body: "Then an index on the name should be enough for now.", created: new Date(NOW - 25 * MIN).toISOString() }] };
    return page(`<div style="display:flex;gap:16px">${frame(list, 600, 262)}${frame(v.render(cx).html(), 520, 262)}</div>`, 1136, 262);
  },
  async "opencode-config"() {
    world();
    H.files["/home/alice/.config/opencode/opencode.jsonc"] = JSON.stringify({ providers: {
      "local-llm": { package: "@opencode/ai/providers/openai-compatible", name: "Local models", settings: { baseURL: "http://localhost:8000/v1", apiKey: "{env:LOCAL_LLM_KEY}" },
        models: { "qwen3.8": { name: "Qwen 3.8", limit: { context: 131072, output: 16384 }, capabilities: { tools: true, input: ["text", "image"] } }, "gemma": { name: "Gemma" }, "deepseek-v4": { name: "DeepSeek 4" } } },
      openai: { name: "OpenAI", models: { "gpt-6.1-sol": {}, "gpt-6.1-terra": {} } }, mistral: { name: "Mistral", models: { "mistral-large": {} } } },
      permissions: [], agents: {}, mcp: {} });
    H.exec = async (c) => (c === "sh" || c === "find" ? { code: 0, stdout: "", stderr: "" } : no());
    const v = await start("opencode-config");
    v.syncInputs();
    return page(frame(v.render(cx).html(), 1040, 640), 1040, 640);
  },
  ...Object.fromEntries([["mod-settings", "welcome"], ["mod-settings-office", "office-rooms"]].map(([name, tab]) => [name, async () => {
    const block = (mod, props) => ({ id: mod, type: "block", content: { mod, ...(props ? { props } : {}) } });
    H.files = { "/app/layouts/main.json": JSON.stringify({ id: "root", type: "column", children: [block("tab-shortcuts"), block("files-git"), block("spaces-agents"), block("where-was-i"), block("ujell-core"), block("quick-answer"), block("gitea"), block("mod-updates", { repo: "~/herdr-addons" }),
      block("office-rooms", { location: { lat: 48.1, lon: 11.6 }, ...(tab === "welcome" ? {} : { decorationsOff: ["carnival"], decorationsShow: "halloween" }) })] }), "/app/keys.json": "{}", "/app/installed.json": "{}" };
    for (const m of ["mod-settings", "spaces-agents", "where-was-i", "quick-answer", "tab-shortcuts", "files-git", "office-rooms", "gitea", "mod-updates", "remote-clients", "opencode-config", "ujell-core"]) H.files[`/app/mods/${m}/mod.json`] = "{}";
    for (const f of ["assets.js", "calendar.js"]) H.files[`/app/mods/office-rooms/${f}`] = readFileSync(join(REPO, "office-rooms", f), "utf8");
    const v = await start("mod-settings", { page: tab });
    // The office's tab scrolled down to its festive days.
    const html = v.render(cx).html().replace("padding-inline:28px", `margin-top:${tab === "welcome" ? 0 : -714}px;padding-inline:28px`);
    return page(frame(html, 900, 640), 900, 640);
  }])),
  async "remote-clients"() {
    const v = await start("remote-clients");
    v.found = { clients: [{ pid: 1, address: "192.0.2.10", since: NOW - 40 * MIN, started: NOW - 40 * MIN }], maybe: [] };
    v.error = null;
    H.props = { names: { "192.0.2.10": "Laptop" } };
    const { describe } = await load("remote-clients/scan.js");
    return page(`<div style="display:flex;align-items:center;gap:12px;height:52px">${frame(v.render(cx).html(), 150, 34)}${tip(describe(v.found, H.props.names, Date.now()))}</div>`, 480, 52);
  },
  async "mod-updates"() {
    const v = await start("mod-updates");
    const { announce } = await load("mod-updates/check.js");
    v.note = announce({ mods: ["office-rooms", "quick-answer"], behind: 1, subjects: ["office-rooms: seasons and festive days"], ref: "origin/main" });
    return page(`<div style="display:flex;align-items:center;gap:12px;height:64px">${frame(v.render(cx).html(), 150, 34, "flex:none;white-space:nowrap")}${tip(v.note.tip)}</div>`, 600, 64);
  },
};
SCENES["office-errors"] = async () => {
  const who = [["d1", "done", "openai/gpt-6.3-astra", "limit"], ["d1", "done", "deepseek/deepseek-v4", "error"], ["d2", "done", "qwen/qwen-3.8", "error"], ["d2", "idle", "google/gemma", "error"]];
  H.shared = { "office-rooms.waste": { n: 0, closed: [] }, "office-rooms.born": 1 };
  const v = await start("office-rooms", { sky: "day", decorationsShow: "spring", demo: { only: true, order: ["coffee", "sofa"], spaces: [{ id: "d1", name: "storefront" }, { id: "d2", name: "billing" }],
    agents: who.map(([space, status, model, error]) => ({ space, status, model, error, age: 20, app: "opencode" })) } });
  v.size = { width: 760, height: 160 };
  v.render(cx);
  v.troubles.of["demo/1"].start = null; // Caught as it blows up; the others are over it.
  return page(frame(v.render(cx).html(), 760, 160, "border:0;border-radius:9px"), 760, 160);
};
for (const [name, w, props, demo = {}] of [
  ["office-rooms", 1500, { sky: "day" }],
  ["office-rooms-night", 1500, { sky: "night", decorationsShow: "summer" }],
  ["office-halloween", 1500, { decorationsShow: "halloween", sky: "night" }],
  ["office-christmas", 1500, { decorationsShow: "christmas", sky: "dusk", weather: "snow" }],
  ["office-cherry-blossom", 1500, { decorationsShow: "cherry-blossom", sky: "dusk" }],
  ["office-midsummer", 1500, { decorationsShow: "midsummer", sky: "day" }],
]) SCENES[name] = async () => {
  const who = [["d1", "working", "claude", 90], ["d1", "done", "openai/gpt-6.1-sol", 200], ["d2", "blocked", "claude", 45], ["d2", "working", "deepseek/deepseek-v4", 320], ["d1", "idle", "google/gemma", 30], ["d2", "idle", "claude", 30]];
  H.shared = { "office-rooms.waste": { n: 4, closed: [] }, "office-rooms.born": 1 };
  const off = name === "office-rooms" ? { decorationsShow: "spring" } : {};
  const v = await start("office-rooms", { ...off, ...props, demo: { only: true, order: ["sofa", "coffee", "games"],
    spaces: [{ id: "d1", name: "storefront" }, { id: "d2", name: "billing" }, { id: "f1", name: "a" }, { id: "f2", name: "b" }],
    agents: who.map(([space, status, model, age], i) => ({ space, status, model, age, app: model === "claude" ? "claude-code" : "opencode", git: ["clean", "changes", "ahead"][i % 3], ...(i === 3 ? { subagents: 1 } : {}) })),
    terminals: [{ space: "d2", name: "npm", running: true }], ...demo } });
  v.size = { width: w, height: 160 };
  return page(frame(v.render(cx).html(), w, 160, "border:0;border-radius:9px"), w, 160);
};

// ---- Drawing them ------------------------------------------------------------------------------
// Every scene in a process of its own, as each starts a mod in a world of its own.
if (process.argv[2] !== "--page") {
  const names = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(SCENES);
  const strange = names.filter((n) => !SCENES[n]);
  if (strange.length) { console.error(`No scene ${strange.join(", ")}. There are: ${Object.keys(SCENES).join(", ")}`); process.exit(1); }
  const cache = { darwin: "Library/Caches", win32: "AppData/Local" }[process.platform] ?? ".cache";
  const chrome = process.env.CHROME || globSync("ms-playwright/chromium_headless_shell-*/*/*headless*shell{,.exe}", { cwd: join(homedir(), cache) }).map((p) => join(homedir(), cache, p)).sort().at(-1);
  if (!chrome) { console.error("No Chrome found: set CHROME to its path."); process.exit(1); }
  const dir = mkdtempSync(join(tmpdir(), "readme-pictures-"));
  const go = (program, args) => new Promise((done) => {
    const p = spawn(program, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    p.stdout.on("data", (d) => { out += d; });
    p.stderr.on("data", (d) => { err += d; });
    p.on("error", (e) => done({ code: 1, out, err: String(e) }));
    p.on("close", (code) => done({ code, out, err }));
  });
  const draw = async (n) => {
    const html = join(dir, `${n}.html`), png = join(DOCS, `${n}.png`);
    const made = await go(process.execPath, [fileURLToPath(import.meta.url), "--page", n, html]);
    if (made.err.trim()) console.error(`${n}: ${made.err.trim()}`);
    if (made.code !== 0) { process.exitCode = 1; return; }
    const shot = await go(chrome, ["--headless", "--disable-gpu", `--user-data-dir=${join(dir, n)}`, "--hide-scrollbars", "--force-device-scale-factor=2", "--default-background-color=00000000",
      "--virtual-time-budget=5000", `--window-size=${made.out.trim()}`, `--screenshot=${png}`, pathToFileURL(html).href]);
    if (shot.code !== 0) { console.error(`${n}: ${shot.err.trim()}`); process.exitCode = 1; } else console.log(`docs/${n}.png`);
  };
  const queue = [...names];
  await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await draw(queue.shift()); }));
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  process.exit();
}

const [name, file] = process.argv.slice(3);
const { html, w, h } = await SCENES[name]();
writeFileSync(file, `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@100..900&family=Geist+Mono:wght@100..900"><style>
*{box-sizing:border-box}div,img{border:0 solid}html,body{margin:0;background:transparent}body{font:13px/1.45 Geist;color:${T.foreground};width:${w}px;height:${h}px;overflow:hidden}img{image-rendering:pixelated;display:block}</style>${html}`);
if (H.unknown.size) console.error(name, "ignored:", [...H.unknown].join(" "));
console.log(`${w},${h}`);
process.exit();
