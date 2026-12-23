// Office rooms: every space with agents is a room with a desk per agent, in the
// space's color. Working agents sit at their desk; blocked ones wave with a "!";
// done ones show a check. Idle agents get up, walk along the corridor at the
// front to the waiting room on the right (sofa, coffee, snacks, a sleeping pod),
// until they have work again.
// Spaces without agents are behind the waiting room's door: a key for each. Each other
// machine has a building across the street, where its agents show only while
// they work. An agent's clothes say which model it runs.
// calendar.js knows the season and the festive day, festive.js what goes up for them.
// Hover anyone to see what they're on; click them to go to their terminal.
import { View, div, image } from "gpui-kit";
import { agents, spaces, terminals, panes, exec, hc, window, machines as hostMachines, shared, setShared, run, props } from "herdr";
import { SIZE, STRIPS, STRIP_GAP, PEOPLE_PER_OUTFIT, FESTIVE_LIVE, HATS_FIT } from "./assets.js";
import { day, decorations, lookAt } from "./calendar.js";
import { withTasks } from "./claude.js";
import { dress, fit, hatOf, inSeason, light, row, shines } from "./festive.js";
import { Troubles } from "./trouble.js";

// The scene, in art pixels (u). It is drawn at S px per u, 2 or 3.
const WALL_H = 34;        // the wall, rows 0..33
const ROOM_FLOOR = 50;    // rooms' floor rows 34..49, the corridor below
const TOP_BAND = 12;      // wall above the rooms' y 0, for lamps and pictures (y < 0)
const SCENE_H = 66 + TOP_BAND;
const DESK_TOP = 35;
const SEAT_Y = 11;        // a person's top at a desk
const SIT_Y = 16;         // on the sofa
const STAND_Y = 18;       // standing in the waiting room
const CORRIDOR_Y = 37;    // walking in the corridor
const COUCH_TOP = 28;
const SLOT = 38;          // one desk
const ROOM_PAD = 12;
const DIVIDER = 3;
const WALL_W = 12;        // brick, where this office ends and each other machine's begins
const LOBBY_W = 44;       // a hall with the door to the free rooms, in every office
const CLOSED_W = 60;      // a room with nobody at work, the lights off
const SEAT_W = 22;
const DOOR_W = 22;
const SPEED = 5 / 120;    // walking, u per ms
const TRIP_MS = 3000;     // no trip takes longer: farther ones go faster,
const RUN_FROM = 1.6;     // and from this many times walking speed, they run
const PERSON = [26, 28];
const PICTURES = ["hills", "sunset", "shapes", "cat", "mountain", "planet", "flower", "wave", "heart", "stripes"]
  .map((k) => `picture-${k}`);
const DECOS = ["clock", "shelf", "calendar", "cork", "hanging", "rocket"].map((k) => `deco-${k}`);
const POTS = ["pot-tall", "pot-cactus", "pot-flowers", "floor-lamp", "plant"];
const LIVE = new Set(["laptop-on", "monitor-on", "tv-on", "bird-sit", "dog-r", "dog-l", "cat-r", "cat-l", "rabbit", "janitor-idle", "rack-busy", "git-red-blink", "camera-rec", "battery-empty", "sparks", "smoke", "rain-cloud", ...FESTIVE_LIVE]); // animated: .webp
const stripOf = (name) => STRIPS[name.startsWith("c-") ? name.slice(name.lastIndexOf("-") + 1) : name]; // flipped by loops: .png, see figure()
const WAIT_EXTRA = 60;       // room the waiting room gets beyond what it needs, before a garden
const GARDEN_MIN = 60;       // a garden narrower than this isn't worth it
const STARTED = "opencode.started";   // OpenCode sessions' start, from the spaces mod
const SEEN = "office-rooms.seen";      // when this office first saw each other agent
const BORN = "office-rooms.born";      // the day this office first opened, for its birthday
// Fireworks after dark: how many, one after the other, and how long until the next.
const FIREWORKS = { few: { n: 3, every: 2 * 60 * 1000 }, one: { n: 1, every: 10 * 60 * 1000 } };
const BURST_MS = [0, 380, 700, 1050, 1500]; // a firework: rising, open, wide, sparks, gone
const BURST_COLORS = 5;
const TOKENS = "opencode.tokens";      // OpenCode sessions' tokens, from the spaces mod
// Working, but only waiting on a shell command it started, not thinking: OpenCode
// terminals running a shell (from the spaces mod), and agents whose status message
// says a shell is still running (Claude Code: "1 shell still running").
const SHELLS = "opencode.shells";
const SHELL_MSG = /\bshells?\b.*\bstill running\b/i;
const ERRORS = "opencode.errors"; // how OpenCode terminals' last turns ended, from the spaces mod (see trouble.js)
const BG_EVERY = 10000; // how often agents whose turn ended are asked for background tasks
const REMOTE_CLIENTS = "remote.clients"; // { count, unknown, tip }: other computers connected, from the remote-clients mod
// How messy a desk gets, level 1 to 6, by the session's tokens or, without
// them, by its minutes.
const CLUTTER_TOKENS = [100e3, 400e3, 1e6, 2.5e6, 6e6, 15e6];
const CLUTTER_MINUTES = [10, 30, 60, 120, 180, 300];
const WASTE = "office-rooms.waste";   // { n, closed: [addresses] }: the bin, shared by every window
const BIN_W = 24;                      // the bin's corner, left of the rooms
const JANITOR_EVERY = 4 * 60 * 1000;   // how often the janitor may come by
const SUBAGENTS = "opencode.subagents"; // running subagents per terminal, from the spaces mod
const SUB_W = 16;                      // a subagent's screen on its agent's desk, which grows by this
const SUB_MAX = 3;                     // screens shown; more get a "+N"
const MONO = "Geist Mono";   // Herdr's own monospace font, for the boards
const BREAK_MS = 30000;      // how often someone on a break may get up for something else
const VASES = ["vase-pink", "vase-yellow", "vase-blue"];
// Terminals that aren't agents: a server rack each, at the end of their space's
// room, its lights blinking while a command runs.
const RACK_W = 14;           // a rack's place
const RACK_MAX = 3;          // racks shown in a room; more get a "+N"
// The git status of each agent's folder: a lamp on the floor right of its desk.
const GIT_W = 8;             // the desk's place grows by this for it
const GIT_EVERY = 15000;     // how often the folders are looked at
const GIT_DEMO = { clean: {}, changes: { changes: 3 }, ahead: { ahead: 2 }, behind: { behind: 1 }, conflict: { conflicts: 1, changes: 1 } };
// Gardens between the other machines' offices, when there's room: at most this wide.
const GARDEN_BETWEEN_MAX = 110;
const GARDEN_KEEP = 130;     // what ours keeps first (room for the doghouse)

// The waiting room's stations, added as more agents are idle, in an order picked
// at random each time the office opens. Each has places (slots) for a few people:
// x from the station's left, in u. What they do there: chat (or doze alone) on
// the sofa, drink coffee, eat a snack, sleep in the pod, play games on beanbags.
const STATIONS = {
  sofa: { w: 80, slots: [3, 3 + SEAT_W, 3 + 2 * SEAT_W], y: SIT_Y },
  coffee: { w: 72, slots: [-1, 47], y: STAND_Y },
  snack: { w: 72, slots: [-1, 47], y: STAND_Y },
  pod: { w: 42, slots: [9], y: 0 },
  games: { w: 84, slots: [0, 58], y: 19 },
};
// Each other machine's office has a look of its own: floor, desks, screens and
// walls (from the room's color c). Machines get different ones while there are enough.
const STYLES = [
  { floor: "floor-concrete", desk: "desk-metal", screen: "monitor", hall: "#dfe3e8", trim: "#3a4150",
    wall: (c) => tint(c, 0.9), wain: (c) => tint(c, 0.75) },
  { floor: "floor-checker", desk: "desk-white", screen: "laptop", hall: "#f4f5f7", trim: "#b9c1cc",
    wall: (c) => tint(c, 0.95), wain: (c) => tint(c, 0.85) },
  { floor: "floor-dark-wood", desk: "desk", screen: "monitor", hall: "#e8dcc8", trim: "#5a3a26",
    wall: (c) => mix(tint(c, 0.8), "#e8d8bc", 0.5), wain: () => "#8a5a3c" },
  { floor: "floor-carpet", desk: "desk", screen: "laptop", hall: "#e4efdc", trim: "#5a8a5a",
    wall: (c) => tint(c, 0.88), wain: () => "#cfe2c4" },
  { floor: "floor-neon", desk: "desk-black", screen: "monitor", hall: "#3a3654", trim: "#7fe0ff",
    wall: (c) => mix(c, "#24213a", 0.75), wain: (c) => mix(c, "#24213a", 0.6) },
];

const POD_TOP = 47 - 26;    // the pod's picture stands on the floor
const POD_WINDOW = [12, 6, 14, 10]; // its window in the picture: x, y, w, h

// The sidebar's space colors, by stored name (shared "space.colors").
const MARK = { ansi1: "#d9649a", ansi2: "#3fae6a", ansi3: "#e3814f", ansi4: "#5b8def", ansi5: "#8b7cf6", ansi6: "#22a99a" };
const MARK_KEYS = Object.keys(MARK);
const OUTLINE = "#3b2a2a";
const MODELS = "opencode.models";

// Which outfit a model wears, first match wins. Layout props can add their own:
// { "outfits": { "part-of-model-name": "outfit" } }, tried before these.
const MODEL_OUTFITS = [
  [/claude/i, "claude"],
  [/qwen-?4/i, "qwen4"],
  [/qwen-?3\.?6|qwen36/i, "qwen3.6"],
  [/qwen-?3\.?8|qwen38/i, "qwen3.8"],
  [/deepseek.*v4\.1/i, "deepseek-v4.1"],
  [/deepseek.*v4/i, "deepseek-v4"],
  [/gemma/i, "gemma"],
  [/llama/i, "llama"],
  [/mistral/i, "mistral"],
  [/nemotron/i, "nemotron"],
  [/nuextract/i, "nuextract"],
  [/glm/i, "glm"],
];

// Show the agent's tab and focus its terminal there.
function openTab(a) {
  if (a.tab) run("tab.select", { id: a.tab });
  if (a.pane) run("pane.focus", { pane: a.pane });
}

// Agents on another machine come to its building only to work: done, they wait
// at their desk until you've looked (then they're idle); idle, they go home
// (out of view).
const AT_WORK = new Set(["working", "blocked", "done"]);

// An agent's running subagents: OpenCode's from the spaces mod, else its own
// "subagents": Claude Code's tasks (withTasks), or a demo agent's (a number or a
// list of { title, agent, kind }).
function subagentsOf(a) {
  if (Array.isArray(a.subagents)) return a.subagents;
  if (Number.isFinite(a.subagents)) return Array.from({ length: a.subagents }, (_, i) => ({ title: `subagent ${i + 1}`, agent: "general" }));
  const all = shared(SUBAGENTS);
  return Array.isArray(all?.[a.address]) ? all[a.address] : [];
}
// Terminals of tabs opened on a subagent: it has its screen on its agent's desk
// already, so it's no agent of its own.
const viewers = () => new Set(Object.values(shared(SUBAGENTS) ?? {}).flat().map((s) => s?.viewer).filter(Boolean));

// A room's desks: each agent's slot, wider by a screen per subagent shown (the
// first on the right, the second on the left, the third on the right again), and
// by the git lamp right of the desk when its folder is a repository (r.lamps).
// cx: the middle of the agent's own place; left/right: screens either side.
function slotsOf(r, x0) {
  let x = x0 + 6;
  return r.agents.map((a, i) => {
    const subs = subagentsOf(a);
    const shown = Math.min(SUB_MAX, subs.length);
    const left = shown >= 2 ? 1 : 0, right = shown - left;
    const lamp = Boolean(r.lamps?.[i]);
    const w = SLOT + SUB_W * shown + (lamp ? GIT_W : 0);
    const slot = { x0: x, w, cx: x + SLOT / 2 + SUB_W * left, left, right, subs, lamp };
    x += w;
    return slot;
  });
}
const racksOf = (r) => Math.min(RACK_MAX, r.terms?.length ?? 0);
// The desks, then the racks.
const roomWidth = (r) => ROOM_PAD + slotsOf(r, 0).reduce((n, s) => n + s.w, 0) + RACK_W * racksOf(r);

// `git status --porcelain=v2 --branch` -> { branch, upstream, ahead, behind, changes, conflicts }.
function parseGit(text) {
  const g = { branch: null, upstream: false, ahead: 0, behind: 0, changes: 0, conflicts: 0 };
  for (const line of String(text).split(/\r?\n/)) {
    if (line.startsWith("# branch.head ")) g.branch = line.slice(14);
    else if (line.startsWith("# branch.upstream ")) g.upstream = true;
    else if (line.startsWith("# branch.ab ")) {
      const m = /\+(\d+) -(\d+)/.exec(line);
      if (m) { g.ahead = Number(m[1]); g.behind = Number(m[2]); }
    } else if (line.startsWith("u ")) g.conflicts++;
    else if (/^[12?] /.test(line)) g.changes++;
  }
  return g;
}
// The lamp: red (blinking) with conflicts, amber with changes not committed, blue
// with commits to push or pull, else green; gray until it's known.
function gitLamp(g) {
  if (!g) return "git-gray";
  return g.conflicts ? "git-red-blink" : g.changes ? "git-amber" : g.ahead || g.behind ? "git-blue" : "git-green";
}
function gitTip(g, branch) {
  if (!g) return `git: ${branch ?? "?"}`;
  const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
  const bits = [
    g.conflicts && n(g.conflicts, "conflict", "conflicts"),
    g.changes && `${n(g.changes, "file", "files")} changed`,
    g.ahead && `${g.ahead} to push`,
    g.behind && `${g.behind} to pull`,
  ].filter(Boolean);
  if (!bits.length) bits.push(g.upstream ? "clean, in sync" : "clean");
  if (!g.upstream && g.branch) bits.push("no upstream");
  return `git: ${g.branch ?? branch ?? "?"} · ${bits.join(" · ")}`;
}

// For trying the scene without those agents: the "demo" prop adds made-up spaces
// and agents, e.g. { "spaces": [{ "id": "d1", "name": "api", "machine": "box" }],
// "agents": [{ "space": "d1", "status": "working" }] }; "only": true leaves out the
// real ones, "doorOpen": true starts with the free rooms' door open, "offline"
// lists machines to show as unreachable. A demo agent may "arrive" and "leave"
// so many seconds after the office opens, and have a "git" status: "clean",
// "changes", "ahead", "behind" or "conflict". "terminals" adds terminals that
// aren't agents: [{ "space": "d1", "name": "npm", "running": true }]. An idle or done
// demo agent may have an "error": "limit" or "error".
const OPENED = Date.now();
function demo() {
  const d = props()?.demo;
  if (!d || typeof d !== "object") return { spaces: [], agents: [], terminals: [], only: false, offline: [] };
  const sp = Array.isArray(d.spaces) ? d.spaces : [];
  const names = Object.fromEntries(sp.map((s) => [s.id, s.name]));
  const now = (Date.now() - OPENED) / 1000;
  const ag = (Array.isArray(d.agents) ? d.agents : []).map((a, i) => ({
    address: `demo/${i}`, pane: null, tab: null, tab_index: 1, tab_name: "demo", app: "demo", title: "demo",
    space_name: names[a.space] ?? a.space, ...a,
    ...(a.error ? { error: { kind: a.error, message: a.error === "limit" ? "Usage limit reached" : "The model gave an error", at: 1 } } : {}),
  })).filter((a) => !(Number(a.arrive) > now) && !(Number(a.leave) <= now));
  const terms = (Array.isArray(d.terminals) ? d.terminals : []).map((t, i) => ({
    address: `demo-t/${i}`, pane: null, tab: null, space: t.space, title: t.name ?? "zsh",
    program: { name: t.running ? (t.name ?? "npm") : "zsh", shell: !t.running },
  }));
  return { spaces: sp.map((s) => ({ machine: null, ...s })), agents: ag, terminals: terms, only: d.only === true,
    connected: Number.isFinite(d.connected) ? d.connected : undefined,
    offline: Array.isArray(d.offline) ? d.offline : [] };
}

function hashOf(text) {
  let n = 2166136261;
  for (const ch of text) n = Math.imul(n ^ ch.charCodeAt(0), 16777619) >>> 0;
  return n;
}

// "#rrggbb" mixed with white: 0.85 is a pale wall.
function tint(hex, white) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return "#" + c.map((v) => Math.round(v + (255 - v) * white).toString(16).padStart(2, "0")).join("");
}

// The agent's model, "provider/model" for OpenCode (from the spaces mod); a demo
// agent may name one.
function modelOf(a) {
  if (a.model) return String(a.model);
  return a.app === "claude-code" ? "claude" : String((shared(MODELS) ?? {})[a.address] ?? "");
}

// Who provides the model, for the label on the desk: OpenCode's provider, or the
// maker of the agent's app.
const APP_PROVIDERS = { "claude-code": "anthropic", codex: "openai", gemini: "google" };
function providerOf(a) {
  const model = modelOf(a);
  if (model.includes("/")) return model.split("/")[0];
  return APP_PROVIDERS[a.app] ?? "";
}

function outfitOf(a) {
  const model = a.app === "claude-code" && !a.model ? "claude" : modelOf(a);
  const own = props()?.outfits;
  if (own && typeof own === "object") {
    for (const [part, outfit] of Object.entries(own)) {
      if (part && model.toLowerCase().includes(part.toLowerCase()) && SIZE[`c-${outfit}-0-idle`]) return outfit;
    }
  }
  // GPT: by tier (Terra, Sol, Astra), with marks for 6.1, 6.2 or 6.3. Ids come as
  // gpt-6.1-sol, gpt-6-1-sol or gpt-61-sol; other versions get the tier alone.
  const gpt = /gpt.*?(terra|sol|astra)/i.exec(model);
  if (gpt) {
    const tier = gpt[1].toLowerCase();
    const minor = /gpt[-.]?6(?:[.-]?([1-3]))?[-.]?(?:terra|sol|astra)/i.exec(model)?.[1];
    return minor ? `gpt-${tier}-6.${minor}` : `gpt-${tier}`;
  }
  for (const [re, outfit] of MODEL_OUTFITS) if (re.test(model)) return outfit;
  return "plain";
}

function spaceColor(s) {
  const stored = shared("space.colors") ?? {};
  const key = stored[s.id] ?? (s.machine ? stored[`${s.machine}/${s.id}`] : undefined);
  return MARK[key] ?? MARK[MARK_KEYS[hashOf(s.id) % MARK_KEYS.length]];
}

// The sun's height above the horizon, in degrees, at a place and time (a short
// solar position formula, good to about a degree: plenty for dusk).
function sunElevation(lat, lon, date) {
  const rad = Math.PI / 180;
  const d = date.getTime() / 86400000 - 10957.5; // days since 2000-01-01 12:00 UTC
  const g = (357.529 + 0.98560028 * d) * rad;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const e = (23.439 - 0.00000036 * d) * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (((18.697374558 + 24.06570982441908 * d) % 24) + 24) % 24;
  const ha = (gmst * 15 + lon) * rad - ra;
  return Math.asin(Math.sin(lat * rad) * Math.sin(dec) + Math.cos(lat * rad) * Math.cos(dec) * Math.cos(ha)) / rad;
}

// How dark it is, 0 (day) to 1 (night): from the "sky" prop when it names a time
// of day, else from the sun at the "location" prop, else always day.
function darkness() {
  const p = props() ?? {};
  const fixed = { day: 0, dusk: 0.5, night: 1 }[p.sky];
  if (fixed !== undefined) return fixed;
  const lat = Number(p.location?.lat), lon = Number(p.location?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return 0;
  // Full light with the sun 4 degrees up; dark once it's 6 below (civil dusk).
  return Math.min(1, Math.max(0, (4 - sunElevation(lat, lon, new Date())) / 10));
}

// WMO weather codes (Open-Meteo) to what the windows and the garden show.
const WEATHERS = ["clear", "clouds", "rain", "snow", "fog", "storm"];
const FALLING = new Set(["rain", "snow", "storm"]);
function weatherKind(code) {
  if (code >= 95) return "storm";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 51) return "rain";
  if (code === 45 || code === 48) return "fog";
  if (code >= 2) return "clouds";
  return "clear";
}

// The sky over the garden: day, a sunset, then night.
const skyAt = (dark) => (dark < 0.5 ? mix("#cfe8f4", "#f0a888", dark * 2) : mix("#f0a888", "#1e2747", dark * 2 - 1));

// A color between a and b (#rrggbb), t from 0 to 1.
function mix(a, b, t) {
  const n = (c, i) => parseInt(c.slice(1 + 2 * i, 3 + 2 * i), 16);
  return `#${[0, 1, 2].map((i) => Math.round(n(a, i) + (n(b, i) - n(a, i)) * t).toString(16).padStart(2, "0")).join("")}`;
}


export default class OfficeRooms extends View {
  init(_props, cx) {
    this.size = { width: 1200, height: 220 };
    this.spot = {};   // address -> "desk" | "couch", where they settled
    this.trip = {};   // address -> { to, pts, i, from, target, dur }
    this.seat = {};   // address -> waiting room slot index
    this.troubles = new Troubles(); // whose model gave an error, and what they do about it
    this.troubleAt = 0; // when the next change of that is due
    this.started = false;
    const order = Object.keys(STATIONS);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    // The demo can fix the order, to look at one station.
    const fixed = props()?.demo?.order;
    this.order = Array.isArray(fixed) && fixed.every((k) => STATIONS[k]) && fixed.length ? fixed : order;
    this.picFrom = Math.floor(Math.random() * PICTURES.length); // which picture hangs where
    // On a break, now and then someone gets up and goes to a free place at
    // another station: from the sofa to the coffee machine, and so on.
    cx.timer.every(BREAK_MS, (cx) => this.wander(cx));
    // Now and then something in the garden moves: a bird flies to another tree,
    // the dog or the cat walks somewhere else.
    cx.timer.every(6000, (cx) => this.stir(cx));
    this.doorOpen = props()?.demo?.doorOpen === true ? "local" : null; // whose door is open; the demo can open ours
    // Follow the sun: look again every minute, and redraw when the light changed.
    this.dark = darkness();
    // The weather: fixed by the "weather" prop, else Open-Meteo's for the location
    // (asked every half hour), else clear.
    const fixedWeather = props()?.weather;
    this.weather = WEATHERS.includes(fixedWeather) ? fixedWeather : "clear";
    const p = props() ?? {};
    const lat = Number(p.location?.lat), lon = Number(p.location?.lon);
    if (!WEATHERS.includes(fixedWeather) && Number.isFinite(lat) && Number.isFinite(lon)) {
      const ask = (cx) => cx.spawn(async (cx) => {
        try {
          const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=weather_code`);
          const kind = weatherKind((await r.json()).current?.weather_code ?? 0);
          if (kind !== this.weather) { this.weather = kind; cx.notify(); }
        } catch { /* Keep the last weather. */ }
      });
      ask(cx);
      cx.timer.every(30 * 60 * 1000, ask);
    }
    // The seasons and the festive days (calendar.js, festive.js). When two share a day,
    // this office's turn picks one each time it opens.
    this.turn = Math.floor(Math.random() * 1000);
    if (!Number.isInteger(shared(BORN))) setShared(BORN, this.dayNow());
    this.bursts = [];      // fireworks in the sky: { x, y, color, step }
    this.nextFire = null;  // when the next ones go up, while it's dark on such a day
    cx.timer.every(5000, (cx) => this.fireworks(cx));
    // The bin fills up as agents close, by how messy their desk was; now and then
    // the janitor comes from the hall's door and empties it.
    this.levelOf = {};   // address -> its desk's clutter, while it lives
    this.janitor = null; // { pos, dur, walking, bag } while the janitor is in
    // Comings and goings: who arrives after the office has settled walks in
    // through their office's door; who leaves walks out through it.
    this.bornAt = Date.now();
    // The demo's comings and goings: look again when one is due.
    for (const a of Array.isArray(props()?.demo?.agents) ? props().demo.agents : []) {
      for (const t of [a.arrive, a.leave]) if (Number(t) > 0) cx.timer.after(Number(t) * 1000 + 20, (cx) => cx.notify());
    }
    this.ghosts = {};    // address -> { who, tip, target, dur, run, fade }: walking out
    this.lastSeen = {};  // address -> { who, tip, pos, door }: where they were last drawn
    this.revealed = new Set(); // things drawn already (rooms, desks, stations): new ones fade in
    this.fading = {};    // key -> opacity of the veil over something new
    const seedWaste = props()?.demo?.waste;
    if (Number.isFinite(seedWaste)) setShared(WASTE, { n: seedWaste, closed: [] });
    const every = Number(props()?.demo?.janitorEvery) * 1000 || JANITOR_EVERY;
    cx.timer.every(every, (cx) => {
      const n = shared(WASTE)?.n ?? 0;
      // With something to carry for the day, the janitor also comes for an empty bin.
      if (!this.janitor && this.binAt && (n > 0 || this.today().janitor?.carries) && (n >= 6 || Math.random() < 0.4)) this.callJanitor(cx);
    });
    // How long each agent's session has run, for the clutter on its desk.
    this.seen = { ...(shared(SEEN) ?? {}) };
    this.clutterKey = "";
    cx.timer.after(0, (cx) => this.track(cx));
    // Each agent's folder's git status, for the lamp by its desk.
    this.git = {};
    cx.timer.after(1000, (cx) => this.pollGit(cx));
    cx.timer.every(GIT_EVERY, (cx) => this.pollGit(cx));
    // Background tasks of agents whose turn ended.
    this.background = {}; // address -> the running task's title
    cx.timer.after(1500, (cx) => this.pollBackground(cx));
    cx.timer.every(BG_EVERY, (cx) => this.pollBackground(cx));
    cx.timer.every(60000, (cx) => {
      const dark = darkness();
      if (Math.abs(dark - this.dark) > 0.01) { this.dark = dark; cx.notify(); }
      const before = this.dayKey;
      this.today();
      if (before !== this.dayKey) cx.notify(); // midnight, or a Friday's 3 pm
      this.track(cx);
    });
  }

  dayNow() {
    const now = new Date();
    return day(now.getFullYear(), now.getMonth() + 1, now.getDate());
  }

  // What's up today (see festive.js), by the date here and the light and weather now.
  // Props: "decorationsOff", a list of occasions and extras not wanted, and
  // "decorationsShow", one to look at now, or a date.
  today() {
    const p = props() ?? {};
    const off = Array.isArray(p.decorationsOff) ? p.decorationsOff : [];
    const hour = new Date().getHours() >= 15 ? 15 : 0;
    const south = Number(p.location?.lat) < 0;
    const key = JSON.stringify([this.dayNow(), hour, south, off, p.decorationsShow ?? null, shared(BORN) ?? null]);
    if (key !== this.dayKey) {
      this.dayKey = key;
      const look = lookAt(p.decorationsShow, this.dayNow());
      this.day = decorations(look?.n ?? this.dayNow(), { off, south, hour, born: shared(BORN), turn: this.turn, only: look?.only ?? null });
      if (look?.season) this.day.season = look.season;
      this.nextFire = null;
    }
    return dress(this.day, { dark: darkness(), weather: this.weather });
  }

  // On some days, after dark, fireworks over the garden (this.sky: { kind, from, to },
  // set by render). Not while the window is in the background.
  fireworks(cx) {
    const plan = FIREWORKS[this.sky?.kind];
    if (!plan) { this.nextFire = null; return; }
    if (window()?.active === false || Date.now() < (this.nextFire ?? 0)) return;
    this.nextFire = Date.now() + plan.every * (0.8 + Math.random() * 0.4);
    for (let k = 0; k < plan.n; k++) cx.timer.after(k * 1300 + 1, (cx) => {
      const { from, to } = this.sky ?? {};
      if (!(to > from)) return;
      const b = { x: from + Math.random() * (to - from), y: Math.round(Math.random() * 7), color: 1 + Math.floor(Math.random() * BURST_COLORS), step: 0 };
      this.bursts.push(b);
      BURST_MS.forEach((ms, step) => cx.timer.after(ms + 1, (cx) => {
        if (step < 4) b.step = step;
        else this.bursts = this.bursts.filter((x) => x !== b);
        cx.notify();
      }));
    });
  }

  // When each agent was first seen (kept in shared, so a restart doesn't tidy
  // every desk); redraw when someone's desk gets messier.
  track(cx) {
    const all = [...agents(), ...demo().agents];
    const live = new Set(all.map((a) => a.address));
    let changed = false;
    for (const a of all) if (!this.seen[a.address]) { this.seen[a.address] = Date.now(); changed = true; }
    for (const k of Object.keys(this.seen)) if (!live.has(k)) { delete this.seen[k]; changed = true; }
    if (changed) setShared(SEEN, { ...this.seen });
    const key = all.map((a) => `${a.address}:${this.clutterOf(a)}`).join(",");
    if (key !== this.clutterKey) { this.clutterKey = key; cx.notify(); }
  }

  // 0 to 6: how messy the agent's desk is, by the tokens its OpenCode session
  // used, else by how long its session has run (OpenCode's own start, else when
  // the office first saw the agent). A demo agent may give "tokens" or "age"
  // in minutes.
  clutterOf(a) {
    const tokens = Number.isFinite(a.tokens) ? a.tokens : (shared(TOKENS) ?? {})[a.address];
    if (Number.isFinite(tokens)) return CLUTTER_TOKENS.filter((t) => tokens >= t).length;
    const now = Date.now();
    const started = Number.isFinite(a.age) ? now - a.age * 60000
      : (shared(STARTED) ?? {})[a.address] ?? this.seen?.[a.address] ?? now;
    const minutes = (now - started) / 60000;
    return CLUTTER_MINUTES.filter((m) => minutes >= m).length;
  }

  // Agents that closed leave their desk's mess in the bin (at least a little).
  // Every window sees them close: the shared list of closed ones counts each once.
  addWaste(gone, cx) {
    const w = shared(WASTE) ?? { n: 0, closed: [] };
    const closed = new Set(w.closed ?? []);
    let n = w.n ?? 0;
    for (const [addr, level] of gone) {
      if (closed.has(addr)) continue;
      closed.add(addr);
      n += Math.max(1, level);
    }
    setShared(WASTE, { n: Math.min(n, 20), closed: [...closed].slice(-40) });
    cx.notify();
  }

  // The janitor walks in through the hall's door, down to the corridor, to the
  // bin; empties it; and walks back out with the bag.
  callJanitor(cx) {
    const { binX, doorX } = this.binAt;
    const door = { x: doorX - PERSON[0] / 2, y: SEAT_Y + 2 };
    const pts = [{ x: door.x, y: CORRIDOR_Y }, { x: binX, y: CORRIDOR_Y }];
    const back = [{ x: door.x, y: CORRIDOR_Y }, door];
    const walk = (list, i, bag, done) => {
      if (i >= list.length) return done(cx);
      const from = this.janitor.pos, to = list[i];
      const dur = Math.max(40, Math.hypot(to.x - from.x, to.y - from.y) / SPEED);
      this.janitor = { pos: to, dur, walking: true, bag };
      cx.notify();
      cx.timer.after(dur, (cx2) => { cx = cx2; walk(list, i + 1, bag, done); });
    };
    this.janitor = { pos: door, dur: 1, walking: false, bag: false };
    cx.notify();
    cx.timer.after(300, () => walk(pts, 0, false, () => {
      this.janitor = { ...this.janitor, walking: false, dur: 1 };
      cx.notify();
      cx.timer.after(2000, (cx2) => {
        cx = cx2;
        const w = shared(WASTE) ?? {};
        setShared(WASTE, { n: 0, closed: w.closed ?? [] });
        walk(back, 0, true, (cx3) => { this.janitor = null; cx3.notify(); });
      });
    }));
  }

  // Pictures are 4x or 6x: one art pixel is S logical px, 2S physical on a 2x display.
  pic(name) {
    const live = (name.startsWith("c-") && !stripOf(name)) || LIVE.has(name) || name === "rain" || name === "snow"
      || (name.startsWith("window-") && FALLING.has(name.split("-")[2]));
    return `mods/office-rooms/assets/${name}@${this.S * 2}x.${live ? "webp" : "png"}`;
  }

  img(name, xu, yu) {
    const [w, h] = SIZE[name];
    return image(this.pic(name)).absolute().left(this.ox + xu * this.S).top(this.oy + yu * this.S).w(w * this.S).h(h * this.S);
  }

  // A picture that floats up and down by `amp` u, from (xu, yu + amp) to (xu, yu).
  // It moves inside a box of its own, so the motion is a small relative offset.
  bobbing(name, xu, yu, amp, period) {
    const [w, h] = SIZE[name];
    const S = this.S;
    return this.box(xu, yu, w, h + amp).child(image(this.pic(name)).absolute().left(0).w(w * S).h(h * S)
      .loop("top", { from: amp * S, to: 0, period }));
  }

  // Who or what moves, at the top left of its parent. A strip's frames are flipped
  // by loops, shown 0 1 or 0 1 2 1: animated pictures stand still while the window
  // isn't focused, but loops go on. A loop swings from 0 to 1 and back; an opacity
  // this steep around a point of the swing flips there instead of fading. The
  // frames overlap a few ms, or a redraw right at a flip would show neither.
  figure(name) {
    const [w, h] = SIZE[name];
    const S = this.S, K = 200;
    const strip = stripOf(name);
    if (!strip) return image(this.pic(name)).absolute().left(0).top(0).w(w * S).h(h * S);
    const [n, period] = strip;
    const layer = () => div().absolute().left(0).top(0).w(w * S).h(h * S);
    const after = (el, at) => el.loop("opacity", { from: -at * K, to: (1 - at) * K, period, easing: "linear" });
    const before = (el, at) => el.loop("opacity", { from: at * K, to: (at - 1) * K, period, easing: "linear" });
    const frame = (i) => layer().overflow_hidden().child(image(this.pic(name)).absolute()
      .left(-i * (w + STRIP_GAP) * S).top(0).w((n * (w + STRIP_GAP) - STRIP_GAP) * S).h(h * S));
    if (n === 2) return layer().child(before(layer(), 0.51).child(frame(0))).child(after(layer(), 0.49).child(frame(1)));
    return layer()
      .child(before(layer(), 0.26).child(frame(0)))
      .child(after(layer(), 0.24).child(before(layer(), 0.76).child(frame(1))))
      .child(after(layer(), 0.74).child(frame(2)));
  }

  // A rectangle in art pixels.
  box(xu, yu, wu, hu) {
    const S = this.S;
    return div().absolute().left(this.ox + xu * S).top(this.oy + yu * S).w(wu * S).h(hu * S);
  }

  // Rooms for spaces with agents (this machine first, then each other machine),
  // the waiting room, and the spaces without agents (behind the door).
  plan() {
    const fake = demo();
    const all = [...(fake.only ? [] : spaces()), ...fake.spaces];
    const machineOf = new Map(all.map((s) => [s.id, s.machine ?? null]));
    // An agent whose turn ended (done or idle) with a task of its own still running
    // in the background (a shell it left going) is still at work, waiting on it.
    const bg = (a) => (this.background?.[a.address] && (a.status === "done" || a.status === "idle")
      ? { ...a, status: "working", waiting: true, task: this.background[a.address] } : a);
    const viewing = viewers();
    const labels = new Map(fake.only ? [] : terminals().map((t) => [t.address, t.labels]));
    const real = fake.only ? [] : agents().filter((a) => !viewing.has(a.address)).map((a) => withTasks(bg(a), labels.get(a.address)));
    // Herdr keeps the agents of a machine that can't be reached, as they were: they leave.
    const away = new Set([...fake.offline, ...hostMachines().filter((h) => h.name && h.layout === "unavailable").map((h) => h.name)]);
    const everyone = [...real, ...fake.agents].filter((a) => !away.has(machineOf.get(a.space))), now = Date.now();
    const place = (a) => (this.trip[a.address] ? (this.trip[a.address].to === "desk" ? "coming" : null) : this.spot[a.address] === "desk" ? "desk" : null);
    this.troubleDue = this.troubles.look(everyone, fake.only ? undefined : shared(ERRORS), place, now);
    const list = everyone.filter((a) => !machineOf.get(a.space) || AT_WORK.has(a.status) || this.troubles.stays(a, now));
    const bySpace = new Map();
    for (const a of list) {
      if (!bySpace.has(a.space)) bySpace.set(a.space, []);
      bySpace.get(a.space).push(a);
    }
    // Terminals that aren't agents (no status), by space.
    const spaceOfTab = new Map(all.flatMap((s) => (s.tabs ?? []).map((t) => [t.id, s.id])));
    const paneList = fake.only ? [] : panes();
    const plain = [
      ...paneList.filter((p) => p.terminal && !p.status && !p.program?.agent).map((p) => ({
        address: p.terminal, pane: p.pane, tab: p.tab, space: spaceOfTab.get(p.tab), title: p.name || p.title, program: p.program,
      })),
      ...fake.terminals,
    ];
    const termsBySpace = new Map();
    for (const t of plain) {
      if (!termsBySpace.has(t.space)) termsBySpace.set(t.space, []);
      termsBySpace.get(t.space).push(t);
    }
    // An agent's folder, when it's a git repository (the pane knows its branch).
    const paneOf = new Map(paneList.map((p) => [p.pane, p]));
    const repo = (a) => {
      if (a.git) return { key: `demo:${a.address}`, demo: GIT_DEMO[a.git] ?? {}, branch: "main" };
      const p = paneOf.get(a.pane);
      if (!p?.branch || !p.cwd) return null;
      const machine = machineOf.get(a.space) ?? null;
      return { key: `${machine ?? ""}\n${p.cwd}`, cwd: p.cwd, machine, branch: p.branch };
    };
    // A rack too for each command an agent has running in the background (claude.js).
    const commands = (here) => here.flatMap((a) => (a.commands ?? []).map((c, i) => (
      { address: `${a.address}/${c.id ?? i}`, pane: a.pane, tab: a.tab, space: a.space, task: c.title })));
    const room = (s, here) => ({ space: s, agents: here, terms: [...(termsBySpace.get(s.id) ?? []), ...commands(here)], lamps: here.map((a) => Boolean(repo(a))), color: spaceColor(s) });
    const rooms = [], free = [], machines = new Map();
    for (const s of all) {
      const here = bySpace.get(s.id);
      if (s.machine) {
        if (!machines.has(s.machine)) machines.set(s.machine, { rooms: [], free: [] });
        if (here?.length) machines.get(s.machine).rooms.push(room(s, here));
        else machines.get(s.machine).free.push(s);
      } else if (here?.length) rooms.push(room(s, here));
      else free.push(s);
    }
    // A style each, by name, the next free one when two machines would match.
    const used = new Set();
    const out = [...machines].sort(([a], [b]) => a.localeCompare(b)).map(([name, m]) => {
      let k = hashOf(name) % STYLES.length;
      for (let i = 0; i < STYLES.length && used.has(k); i++) k = (k + 1) % STYLES.length;
      used.add(k);
      return { name, ...m, style: STYLES[k], offline: away.has(name) };
    });
    return { list, rooms, free, machines: out, repo };
  }

  // Agents whose turn ended (done or idle) may have left a task running in the
  // background, such as a shell: its terminal's records say so (`hc get`), not
  // its status. Looked at now and then (not while the window is in the
  // background, after the first look).
  pollBackground(cx) {
    if (this.bgBusy || (window()?.active === false && this.bgKey !== undefined)) return;
    const idle = agents().filter((a) => a.status === "done" || a.status === "idle");
    if (!idle.length && this.bgKey === "{}") return;
    this.bgBusy = true;
    cx.spawn(async (cx) => {
      const next = {};
      await Promise.all(idle.map(async (a) => {
        try {
          const r = await hc(["get", a.address, "--json"]);
          if (r.code !== 0) return;
          const records = JSON.parse(r.stdout)?.records ?? {};
          const task = Object.values(records).find((t) => t?.state === "working");
          if (task) next[a.address] = task.title || "a background task";
        } catch { /* Then it just counts as done or idle. */ }
      }));
      this.bgBusy = false;
      const key = JSON.stringify(next);
      if (key !== this.bgKey) { this.bgKey = key; this.background = next; cx.notify(); }
    });
  }

  // Looks at each agent's repository's git status now and then (not while the
  // window is in the background, after the first look), without taking git's locks.
  pollGit(cx) {
    if (this.gitBusy || (window()?.active === false && this.gitKey !== undefined)) return;
    const { list, repo } = this.plan();
    const want = new Map();
    for (const a of list) {
      const r = repo(a);
      if (r?.cwd) want.set(r.key, r);
    }
    if (!want.size) return;
    this.gitBusy = true;
    cx.spawn(async (cx) => {
      const next = {};
      await Promise.all([...want.values()].map(async (r) => {
        try {
          const out = await exec("git", ["--no-optional-locks", "status", "--porcelain=v2", "--branch"],
            { cwd: r.cwd, on: r.machine, timeout: 8000 });
          if (out.code === 0) next[r.key] = parseGit(out.stdout);
        } catch { /* No git there, or the machine is away: the lamp stays gray. */ }
      }));
      this.gitBusy = false;
      const key = JSON.stringify(next);
      if (key !== this.gitKey) { this.gitKey = key; this.git = next; cx.notify(); }
    });
  }

  // Where everything goes, in u, for a given number of waiting room places and
  // at least `keep` stations.
  // The other machines' buildings come after the waiting room and the street; their
  // x is relative to the annex's start until render knows where that is.
  layout(rooms, seats, machines, keep = 0, startX = 0) {
    let x = startX;
    const placed = [];
    for (const r of rooms) {
      const w = roomWidth(r);
      placed.push({ ...r, x, w });
      x += w + DIVIDER;
    }
    // The hall with the door to the free rooms, then the waiting room with its
    // stations until there are places for everyone idle.
    const lobbyX = x;
    const waitX = lobbyX + LOBBY_W + DIVIDER;
    const stations = [];
    let sx = waitX + 8, places = 0;
    // Only as many as it takes for everyone; someone on a break can switch to
    // a place left over, if there is one.
    for (let k = 0; places < seats || k < keep; k++) {
      const kind = this.order[k % this.order.length];
      const st = STATIONS[kind];
      stations.push({ kind, x: sx, first: places, count: st.slots.length });
      places += st.slots.length;
      sx += st.w + 8;
    }
    // Room for the stations and a plant.
    const waitMin = sx - waitX + 20;
    // Then, behind a brick wall each, the other machines' offices: a hall, then a
    // room per space with someone at work (or one dark room).
    const buildings = [];
    let ax = 0;
    for (const m of machines) {
      const hall = ax + WALL_W;
      let ix = hall + LOBBY_W + DIVIDER;
      const inner = [];
      for (const r of m.rooms) {
        const w = roomWidth(r);
        inner.push({ ...r, x: ix, w, remote: true });
        ix += w + DIVIDER;
      }
      if (!inner.length) ix += CLOSED_W + DIVIDER;
      buildings.push({ name: m.name, x: ax, hall, end: ix - DIVIDER, rooms: inner, free: m.free, style: m.style, offline: m.offline });
      ax = ix - DIVIDER;
    }
    return { placed, lobbyX, waitX, waitMin, stations, buildings, annexW: ax };
  }

  // Lowest free waiting room place for everyone headed there ("couch" below means
  // any of them); freed once they're back at a desk.
  seats(list) {
    const want = new Set(list.filter((a) => a.status === "idle" || this.trip[a.address]?.to === "couch" || this.spot[a.address] === "couch").map((a) => a.address));
    for (const k of Object.keys(this.seat)) if (!want.has(k)) delete this.seat[k];
    const taken = new Set(Object.values(this.seat));
    for (const k of want) {
      if (this.seat[k] !== undefined) continue;
      let i = 0;
      while (taken.has(i)) i++;
      this.seat[k] = i;
      taken.add(i);
    }
    return Math.max(1, ...Object.values(this.seat).map((i) => i + 1));
  }

  // A walk from where they are to where they should be, along the corridor.
  startTrip(addr, to, deskAt, slotAt, cx) {
    const pts = to === "couch"
      ? [{ x: deskAt.x, y: CORRIDOR_Y }, { x: slotAt.x, y: CORRIDOR_Y }, { x: slotAt.x, y: slotAt.y + 4 }, slotAt]
      : [{ x: slotAt.x, y: CORRIDOR_Y }, { x: deskAt.x, y: CORRIDOR_Y }, deskAt];
    const from = to === "couch" ? deskAt : slotAt;
    let length = 0;
    pts.reduce((a, b) => { length += Math.hypot(b.x - a.x, b.y - a.y); return b; }, from);
    const speed = Math.max(SPEED, length / TRIP_MS);
    this.trip[addr] = { to, pts, i: -1, target: from, dur: 1, speed, run: speed >= SPEED * RUN_FROM };
    this.step(addr, cx);
  }

  step(addr, cx) {
    const t = this.trip[addr];
    if (!t) return;
    t.i += 1;
    if (t.i >= t.pts.length) {
      this.spot[addr] = t.to;
      delete this.trip[addr];
      cx.notify();
      return;
    }
    const from = t.target;
    const to = t.pts[t.i];
    t.dur = Math.max(40, Math.hypot(to.x - from.x, to.y - from.y) / t.speed);
    t.target = to;
    cx.timer.after(t.dur, (cx) => this.step(addr, cx));
    cx.notify();
  }

  // A newcomer walks in from the door: down to the corridor, along it, to their place.
  enter(addr, to, door, dest, cx) {
    const pts = [{ x: door.x, y: CORRIDOR_Y }, { x: dest.x, y: CORRIDOR_Y },
      ...(to === "couch" ? [{ x: dest.x, y: dest.y + 4 }] : []), dest];
    let length = 0;
    pts.reduce((a, b) => { length += Math.hypot(b.x - a.x, b.y - a.y); return b; }, door);
    const speed = Math.max(SPEED, length / TRIP_MS);
    this.trip[addr] = { to, pts, i: -1, target: door, dur: 1, speed, run: speed >= SPEED * RUN_FROM };
    this.step(addr, cx);
  }

  // Someone who left walks from where they were out through the door, and fades.
  leave(addr, cx) {
    const g = this.ghosts[addr];
    if (!g) return;
    const pts = [{ x: g.target.x, y: CORRIDOR_Y }, { x: g.door.x, y: CORRIDOR_Y }, g.door];
    let length = 0;
    pts.reduce((a, b) => { length += Math.hypot(b.x - a.x, b.y - a.y); return b; }, g.target);
    const speed = Math.max(SPEED, length / TRIP_MS);
    g.run = speed >= SPEED * RUN_FROM;
    const walk = (i, cx) => {
      const ghost = this.ghosts[addr];
      if (ghost !== g) return; // came back meanwhile
      if (i >= pts.length) {
        g.fade = true;
        cx.notify();
        cx.timer.after(450, (cx) => { if (this.ghosts[addr] === g) { delete this.ghosts[addr]; cx.notify(); } });
        return;
      }
      g.dur = Math.max(40, Math.hypot(pts[i].x - g.target.x, pts[i].y - g.target.y) / speed);
      g.target = pts[i];
      cx.notify();
      cx.timer.after(g.dur, (cx) => walk(i + 1, cx));
    };
    walk(0, cx);
  }

  // One move in the garden, sometimes: positions are in u from the garden's start.
  stir(cx) {
    const g = this.garden, pets = this.pets;
    if (!g || !pets || g.night) return;
    const r = Math.random();
    const done = (thing, dur) => cx.timer.after(dur, (cx) => { thing.moving = false; cx.notify(); });
    if (r < 0.18 && !g.wet && g.spots.length > pets.birds.length) {
      const still = pets.birds.filter((b) => !b.moving);
      if (!still.length) return;
      const b = still[Math.floor(Math.random() * still.length)];
      const taken = new Set(pets.birds.map((x) => x.spot));
      const free = g.spots.map((_, i) => i).filter((i) => !taken.has(i));
      const to = free[Math.floor(Math.random() * free.length)];
      const a = g.spots[b.spot], c = g.spots[to];
      const dur = Math.max(400, Math.hypot(c.x - a.x, c.y - a.y) / 0.05);
      Object.assign(b, { spot: to, moving: true, dur, dir: c.x >= a.x ? 1 : -1 });
      done(b, dur);
    } else if (r < 0.32 && !g.wet && !g.dogInside && !pets.dog.moving) {
      const d = pets.dog;
      const to = Math.random() < 0.4 ? g.dogHome : g.dogMin + Math.random() * (g.dogMax - g.dogMin);
      if (Math.abs(to - d.x) < 6) return;
      const dur = Math.abs(to - d.x) / 0.02;
      Object.assign(d, { dir: to > d.x ? 1 : -1, x: Math.round(to), moving: true, dur });
      done(d, dur);
    } else if (r < 0.42 && !g.wet && !pets.cat.moving) {
      const c = pets.cat;
      const seg = g.catSegs.find(([a, b]) => c.x >= a && c.x <= b);
      if (!seg) return;
      const to = seg[0] + Math.random() * (seg[1] - seg[0]);
      if (Math.abs(to - c.x) < 6) return;
      const dur = Math.abs(to - c.x) / 0.015;
      Object.assign(c, { dir: to > c.x ? 1 : -1, x: Math.round(to), moving: true, dur });
      done(c, dur);
    } else return;
    cx.notify();
  }

  // Someone on a break goes to a free place at another station, if there is one.
  wander(cx) {
    const info = this.breakInfo;
    if (!info || Math.random() < 0.6) return;
    const resting = Object.keys(this.seat).filter((k) => this.spot[k] === "couch" && !this.trip[k]);
    if (!resting.length) return;
    const addr = resting[Math.floor(Math.random() * resting.length)];
    const from = this.seat[addr];
    const taken = new Set(Object.values(this.seat));
    // Only to places there already are, so the waiting room doesn't grow.
    const limit = info.places;
    const options = [];
    for (let i = 0; i < limit; i++) if (!taken.has(i) && info.kindOf(i) !== info.kindOf(from)) options.push(i);
    if (!options.length) return;
    const to = options[Math.floor(Math.random() * options.length)];
    const a = info.posOf(from), b = info.posOf(to);
    this.seat[addr] = to;
    const pts = [{ x: a.x, y: CORRIDOR_Y }, { x: b.x, y: CORRIDOR_Y }, { x: b.x, y: b.y + 4 }, b];
    this.trip[addr] = { to: "couch", pts, i: -1, target: a, dur: 1, speed: SPEED, run: false };
    this.step(addr, cx);
  }

  render(cx) {
    const { width: W, height: H } = this.size;
    const { list, rooms, free, machines, repo } = this.plan();
    const now = Date.now(), troubles = this.troubles;
    // Draw again when someone in trouble does the next thing.
    if (this.troubleDue !== null && (this.troubleAt <= now || this.troubleAt > now + this.troubleDue + 50)) {
      this.troubleAt = now + this.troubleDue + 20;
      cx.timer.after(this.troubleDue + 20, (cx) => cx.notify());
    }
    const seatCount = this.seats(list);
    // A station, once there, stays while the office is open, so the office doesn't
    // change size each time someone comes back to work; unless it no longer fits.
    // The bin's corner goes first when there's no room; then the extra stations.
    const fits = (l) => l.waitX + l.waitMin + l.annexW <= Math.ceil(W / 2);
    let binW = BIN_W;
    let lay = this.layout(rooms, seatCount, machines, this.keptStations ?? 0, binW);
    if (!fits(lay)) { binW = 0; lay = this.layout(rooms, seatCount, machines, this.keptStations ?? 0); }
    if (!fits(lay) && (this.keptStations ?? 0) > 0) lay = this.layout(rooms, seatCount, machines);
    let needU = lay.waitX + lay.waitMin + lay.annexW;
    this.keptStations = lay.stations.length;
    this.S = needU * 3 <= W && SCENE_H * 3 <= H ? 3 : 2;
    const S = this.S;
    this.ox = 0;
    this.oy = Math.max(0, H - SCENE_H * S) + TOP_BAND * S;
    const widthU = Math.max(needU, Math.ceil(W / S));
    // Width to spare: the waiting room takes a little; the rest, if it's enough,
    // is a garden between a brick wall of ours and the other machines'.
    const slack = widthU - needU;
    // With more machines and room enough, smaller gardens between their offices
    // too (each behind a brick wall closing the office before it): once ours has
    // GARDEN_KEEP, as many as fit at least GARDEN_MIN each, from the first gap on.
    const rest = slack - Math.min(slack, WAIT_EXTRA);
    let between = 0, betweenW = 0;
    for (let k = lay.buildings.length - 1; k >= 1; k--) {
      const share = Math.floor((rest - WALL_W - GARDEN_KEEP - k * WALL_W) / k);
      if (share >= GARDEN_MIN) { between = k; betweenW = Math.min(GARDEN_BETWEEN_MAX, share); break; }
    }
    let gardenW = rest - WALL_W - between * (WALL_W + betweenW);
    if (gardenW < GARDEN_MIN) gardenW = 0;
    const waitW = lay.waitMin + (gardenW ? Math.min(slack, WAIT_EXTRA) : slack);
    const gardenX = lay.waitX + waitW + (gardenW ? WALL_W : 0);
    const annexX = gardenX + gardenW;
    const gardensBetween = []; // { x, w }: after a building, behind its closing wall
    let shift = annexX;
    lay.buildings.forEach((b, i) => {
      if (i > 0 && i <= between) {
        const prev = lay.buildings[i - 1];
        gardensBetween.push({ x: prev.end + WALL_W, w: betweenW, wall: prev.end });
        shift += WALL_W + betweenW;
      }
      b.x += shift;
      b.hall += shift;
      b.end += shift;
      for (const r of b.rooms) r.x += shift;
    });
    const allRooms = [...lay.placed, ...lay.buildings.flatMap((b) => b.rooms)];
    const textSize = S === 3 ? 12 : 10;
    // Evening and night: darker, the sky in the windows changes and the lamps come on.
    const dark = (this.dark = darkness());
    const lit = dark >= 0.4;
    const weather = this.weather ?? "clear";
    const deco = this.today(); // the season's and the festive day's decorations
    const windowPic = `window-${dark >= 0.75 ? "night" : dark >= 0.3 ? "dusk" : "day"}-${weather}`;
    const glows = [];

    // Desks and waiting room places, in u.
    const deskOf = {};
    for (const r of allRooms) {
      r.slots = slotsOf(r, r.x);
      r.agents.forEach((a, i) => { deskOf[a.address] = { cx: r.slots[i].cx, room: r, index: i, slot: r.slots[i] }; });
    }
    // Slot i: its station and where its person is.
    const slotOf = (i) => {
      const st = lay.stations.find((t) => i >= t.first && i < t.first + t.count) ?? lay.stations[0];
      const def = STATIONS[st.kind];
      const y = st.kind === "pod" ? POD_TOP + POD_WINDOW[1] - 7 : def.y;
      return { st, x: st.x + def.slots[Math.min(i - st.first, def.slots.length - 1)], y };
    };
    const seatAt = (i) => { const o = slotOf(i); return { x: o.x, y: o.y }; };
    this.breakInfo = {
      places: lay.stations.reduce((n, t) => n + t.count, 0),
      kindOf: (i) => slotOf(i).st.kind,
      posOf: seatAt,
    };
    const deskAt = (addr) => ({ x: deskOf[addr].cx - PERSON[0] / 2, y: SEAT_Y });

    // Each office's door, where people come in and go out.
    const doorOf = (machine) => {
      const b = machine ? lay.buildings.find((x) => x.name === machine) : null;
      return { x: (b ? b.hall : lay.lobbyX) + LOBBY_W / 2 - PERSON[0] / 2, y: SEAT_Y + 2 };
    };
    const doorFor = (a) => doorOf(deskOf[a.address]?.room.space.machine);
    // Settled: what's there in the first seconds was there before; after that,
    // newcomers come in through the door and things fade in.
    const settled = this.started && Date.now() - this.bornAt > 4000;
    // Who goes where: idle to the couch, everyone else to their desk.
    for (const a of list) {
      const remote = deskOf[a.address]?.room.remote;
      // The other building's people are only ever at their desks.
      const want = remote || a.status !== "idle" || troubles.stays(a, now) ? "desk" : "couch";
      if (settled && !this.spot[a.address] && !this.trip[a.address] && deskOf[a.address]) {
        const addr = a.address, door = doorFor(a);
        const dest = want === "couch" ? seatAt(this.seat[addr] ?? 0) : deskAt(addr);
        delete this.ghosts[addr];
        this.trip[addr] = { to: want, pts: [], i: -1, target: door, dur: 1 };
        cx.timer.after(30, (cx) => this.enter(addr, want, door, dest, cx));
        continue;
      }
      if (remote) { if (!this.trip[a.address]) this.spot[a.address] = "desk"; continue; }
      if (!this.started || !this.spot[a.address]) {
        if (!this.trip[a.address]) this.spot[a.address] = want;
      } else if (!this.trip[a.address] && this.spot[a.address] !== want) {
        // Render may not re-render itself: the trip starts from a timer, at the
        // positions known now. Until then they stay where they are.
        const addr = a.address, from = deskAt(addr), seat = seatAt(this.seat[addr] ?? 0);
        this.trip[addr] = { to: want, pts: [], i: -1, target: want === "couch" ? from : seat, dur: 1 };
        cx.timer.after(0, (cx) => this.startTrip(addr, want, from, seat, cx));
      }
    }
    // Agents gone from Herdr altogether closed: their mess goes in the bin (from a
    // timer: render mustn't change shared state).
    const everyone = [...(demo().only ? [] : agents()), ...demo().agents];
    const present = new Set(everyone.map((a) => a.address));
    const gone = Object.entries(this.levelOf).filter(([k]) => !present.has(k));
    for (const [k] of gone) delete this.levelOf[k];
    // A tab opened on a subagent has no desk, so closing it leaves no mess.
    const viewing = viewers();
    for (const a of everyone) {
      if (viewing.has(a.address)) delete this.levelOf[a.address];
      else this.levelOf[a.address] = this.clutterOf(a);
    }
    if (gone.length && this.started) cx.timer.after(0, (cx) => this.addWaste(gone, cx));
    const live = new Set(list.map((a) => a.address));
    for (const k of Object.keys(this.spot)) {
      if (live.has(k)) continue;
      // Gone: they walk out through the door they last had.
      const last = this.lastSeen[k];
      if (settled && last && !this.ghosts[k]) {
        // The door as it is now: rooms after theirs may have moved, and their own
        // room may be gone, so everything shifts. They start where they were as
        // seen from their door, not at the old spot, which may now be elsewhere.
        const door = doorOf(last.machine);
        const from = { x: last.pos.x - last.door.x + door.x, y: last.pos.y };
        this.ghosts[k] = { who: last.who, tip: last.tip, wet: last.wet, target: from, door, dur: 1, run: false, fade: false };
        cx.timer.after(30, (cx) => this.leave(k, cx));
      }
      delete this.spot[k]; delete this.trip[k]; delete this.lastSeen[k];
    }
    for (const k of Object.keys(this.trip)) if (!live.has(k)) delete this.trip[k];

    // Each person's look: their model's outfit and one of its people, kept while the
    // agent lives; nobody else in the office has the same one while there are enough.
    const look = {};
    this.looks ??= {};
    for (const k of Object.keys(this.looks)) if (!live.has(k)) delete this.looks[k];
    for (const a of list) {
      const outfit = outfitOf(a);
      const kept = this.looks[a.address];
      if (kept?.startsWith(`c-${outfit}-`)) { look[a.address] = kept; continue; }
      const used = new Set(Object.values(this.looks));
      let n = hashOf(a.address) % PEOPLE_PER_OUTFIT;
      for (let k = 0; k < PEOPLE_PER_OUTFIT && used.has(`c-${outfit}-${n}`); k++) n = (n + 1) % PEOPLE_PER_OUTFIT;
      look[a.address] = this.looks[a.address] = `c-${outfit}-${n}`;
    }

    const lamps = []; // { x }: ceiling lamps, drawn with the light (see below)
    const back = [], chairs = [], seated = [], desks = [], couchBack = [], onCouch = [], couchFront = [], over = [], walkers = [], top = [];
    // Something new (a room, a desk, a station, the bin) fades in: a veil of the
    // background's color over it, fading out. Not in the first seconds.
    const veils = [], drawn = new Set();
    const reveal = (key, xu, yu, wu, hu) => {
      drawn.add(key);
      if (!this.revealed.has(key)) {
        this.revealed.add(key);
        if (settled) {
          this.fading[key] = 1;
          cx.timer.after(40, (cx) => {
            this.fading[key] = 0;
            cx.notify();
            cx.timer.after(700, (cx) => { delete this.fading[key]; cx.notify(); });
          });
        }
      }
      if (this.fading[key] === undefined) return;
      veils.push(this.box(xu, yu, wu, hu).id(`veil-${key}`).bg("#ece6da").opacity(this.fading[key])
        .transition("opacity", { duration: 600, easing: "ease-out" }));
    };
    const blockTop = -Math.ceil(this.oy / S);
    for (const r of allRooms) {
      reveal(`room-${r.space.id}`, r.x, blockTop, r.w + DIVIDER, ROOM_FLOOR - blockTop);
      r.agents.forEach((a) => { const sl = deskOf[a.address].slot; reveal(`desk-${a.address}`, sl.x0, 19, sl.w, ROOM_FLOOR - 19); });
      const n = racksOf(r);
      r.terms.slice(0, n).forEach((t, k) => reveal(`rack-${t.address}`, r.x + r.w - 6 - RACK_W * (n - k), 47 - SIZE.rack[1] - 1, RACK_W, ROOM_FLOOR - 46 + SIZE.rack[1]));
    }
    lay.stations.forEach((st, i) => reveal(`station-${i}-${st.kind}`, st.x, 8, STATIONS[st.kind].w + 4, ROOM_FLOOR - 8));
    if (binW) reveal("bin", 0, 30, binW - DIVIDER, ROOM_FLOOR - 30);
    for (const k of [...this.revealed]) if (!drawn.has(k)) this.revealed.delete(k);

    // The floor: wood in the rooms, tiles in the corridor, across the whole strip.
    for (let x = 0; x < annexX; x += SIZE["floor-wood"][0]) back.push(this.img("floor-wood", x, WALL_H));
    for (let x = 0; x < widthU; x += SIZE["floor-corridor"][0]) back.push(this.img("floor-corridor", x, ROOM_FLOOR));
    back.push(this.box(0, ROOM_FLOOR, widthU, 0.34).bg("#b8a888"));
    // A picture repeated over an area, cut at its edges.
    const tiles = (name, xu, yu, wu, hu) => {
      const [tw, th] = SIZE[name];
      const kids = [];
      for (let y = 0; y < hu; y += th) for (let x = 0; x < wu; x += tw) {
        kids.push(image(this.pic(name)).absolute().left(x * S).top(y * S).w(tw * S).h(th * S));
      }
      return div().absolute().left(xu * S).top(this.oy + yu * S).w(wu * S).h(hu * S).overflow_hidden().children(kids);
    };
    const divider = (xu) => {
      back.push(this.box(xu, 0, DIVIDER, ROOM_FLOOR).bg("#d9c6a4").border_1().border_color(OUTLINE));
      if (this.oy > 0) back.push(div().absolute().left(xu * S).top(0).w(DIVIDER * S).h(this.oy).bg("#d9c6a4"));
    };

    // On the corridor's floor in front of our rooms: confetti and such; oil lamps in a
    // row and a pattern before the free rooms' door.
    const ourEnd = lay.waitX + waitW;
    if (deco.floor) back.push(tiles(deco.floor, 0, ROOM_FLOOR, ourEnd, SIZE[deco.floor][1]));
    if (deco.rangoli) back.push(this.img("f-rangoli", lay.lobbyX + LOBBY_W / 2 - 20, 51));
    if (deco.diyas) {
      for (let x = 4; x + 9 < ourEnd; x += 20) {
        if (deco.rangoli && x + 9 > lay.lobbyX && x < lay.lobbyX + LOBBY_W) continue;
        back.push(this.img("f-diya", x, 64 - SIZE["f-diya"][1]));
        if (lit) glows.push(this.img("f-glow", x - 8, 47));
      }
    }

    const wall = (xu, wu, wallC, wainC, boardC) => {
      // The wall reaches the top of the block when it's taller than the scene.
      back.push(div().absolute().left(xu * S).top(0).w(wu * S).h(this.oy + (WALL_H - 8) * S).bg(wallC));
      back.push(this.box(xu, WALL_H - 8, wu, 6).bg(wainC));
      back.push(this.box(xu, WALL_H - 2, wu, 2).bg(boardC));
    };
    const plate = (xu, maxU, text, color, tip, onClick, yu = 3) => div().id(`plate-${xu}`).absolute().left(this.ox + xu * S).top(this.oy + yu * S)
      .h(8 * S).max_w(maxU * S).flex().items_center().overflow_hidden().bg("#fff8ec").border_1().border_color(OUTLINE)
      .when(Boolean(tip), (el) => el.tooltip(tip))
      .when(Boolean(onClick), (el) => el.cursor_pointer().on_click(onClick))
      .children([
        div().flex_none().w(2 * S).h_full().bg(color),
        div().px(1.5 * S).text_size(textSize).font_semibold().text_color("#4a3a30").whitespace_nowrap().truncate().child(text),
      ]);

    // Windows between the desks (one in a single-desk room), a lamp and a picture
    // above. Every room gets the next picture, so neighbors differ.
    let picN = this.picFrom, decoN = this.picFrom; // the next picture and decoration, so neighbors differ
    const decorate = (r, avoid = null, end = r.x + r.w) => {
      // avoid: [from, to] in u, where a sign hangs: no picture or decoration there.
      // end: how far a garland may go.
      const clear = (x, w) => !avoid || x + w <= avoid[0] || x >= avoid[1];
      const n = r.agents.length;
      // A window every three desks, between two of them; a one-desk room is
      // crowded enough with its picture and lamp.
      const spots = Array.from({ length: Math.max(0, n - 1) }, (_, i) => i + 1).filter((i) => (i - 1) % 3 === 0)
        .map((i) => r.slots[i].x0 - 11);
      for (const x of spots) back.push(this.img(windowPic, x, 6));
      const narrow = r.w < 70;
      lamps.push({ x: r.x + r.w / 2 + (narrow ? 5 : 0) });
      const picX = narrow ? r.x + 2 : r.x + Math.round(r.w / 4) - 9;
      const festive = deco.garland || deco.pictures || deco.webs;
      if (deco.webs) {
        back.push(this.img("f-web-l", r.x, -TOP_BAND));
        const w = SIZE["f-web-r"][0];
        if (clear(r.x + r.w - w, w)) back.push(this.img("f-web-r", r.x + r.w - w, -TOP_BAND));
      }
      // A garland along the wall, up to the camera when there's one. (A machine's sign
      // hangs in front of it.)
      if (deco.garland) {
        back.push(tiles(deco.garland, r.x, -TOP_BAND + 1, end - r.x, SIZE[deco.garland][1]));
      }
      if (deco.pictures) {
        const name = deco.pictures[picN++ % deco.pictures.length];
        const w = SIZE[name][0];
        const x = narrow ? r.x + r.w - w - 1 : r.x + Math.round(r.w * 3 / 4) - Math.round(w / 2);
        if (clear(x, w)) back.push(this.img(name, x, -TOP_BAND));
      }
      // Festive days need the wall: the room's own pictures are down.
      if (festive) return;
      if (clear(picX, SIZE["picture-cat"][0])) back.push(this.img(PICTURES[picN++ % PICTURES.length], picX, -TOP_BAND + 1));
      // In the wider rooms, something else on the wall too, picked by the room.
      if (!narrow) {
        const deco = DECOS[decoN % DECOS.length];
        const decoX = r.x + Math.round(r.w * 3 / 4) - Math.round(SIZE[deco][0] / 2);
        if (clear(decoX, SIZE[deco][0])) { back.push(this.img(deco, decoX, -TOP_BAND + 1)); decoN++; }
      }
    };
    // A dot-matrix board: amber light on black, the lines given.
    const board = (big, small) => div().flex().flex_col().items_center().min_w(DOOR_W * S).px(2 * S).py(S)
      .bg("#121418").border_2().border_color("#6a707c").rounded(S).font_family(MONO)
      .children([
        ...(big === null ? [] : [div().text_size(textSize + 6).line_height(`${textSize + 7}px`).font_bold().text_color("#ffb84a").child(big)]),
        small.line_height(`${Math.max(9, textSize - 2) + 2}px`).text_size(Math.max(9, textSize - 2)).font_semibold()
          .text_color(big === null ? "#ffb84a" : "#ff9a3c").whitespace_nowrap(),
      ]);

    // The desk's clutter, by level: papers; a mug; books and a phone; a folder
    // under the books and a pile of books behind the desk; a tall stack of paper,
    // a second pile and paper balls on the floor; a higher pile, another mug and
    // more paper balls. On a laptop desk the mugs and phone go right of it; with
    // a monitor on the right, they go in the middle. Piles go in `behind`.
    const clutter = (a, cxU, screen, behind) => {
      const level = this.clutterOf(a);
      const out = [];
      if (level >= 4) out.push(this.img("clutter-folder", cxU - 17, DESK_TOP - 3));
      if (level >= 3) out.push(this.img("clutter-books", cxU - 16, DESK_TOP - (level >= 4 ? 7 : 5)));
      else if (level >= 1) out.push(this.img("clutter-papers", cxU - 17, DESK_TOP - 3));
      const monitor = screen === "monitor";
      const [mugX, phoneX] = monitor ? [cxU - 6, cxU] : [cxU + 8, cxU + 9];
      if (level >= 5) out.push(this.img("clutter-stack", monitor ? cxU - 6 : cxU + 7, DESK_TOP - 7));
      if (level >= 6) out.push(this.img("clutter-mug2", monitor ? cxU - 1 : cxU + 12, DESK_TOP - 4));
      if (level >= 2) out.push(this.img("clutter-mug", level >= 5 ? (monitor ? cxU - 9 : cxU + 4) : mugX, DESK_TOP - 4));
      // Beside a laptop the phone lies in front of the mug, to stay on the desk.
      if (level >= 3) out.push(this.img("clutter-phone", phoneX, monitor ? DESK_TOP - 1 : DESK_TOP));
      // On the floor behind the desk, by the wall, they rise above it either side of the chair.
      const pile = (name, x) => behind.push(this.img(name, x, 37 - SIZE[name][1]));
      if (level >= 4) pile(level >= 6 ? "book-pile-high" : "book-pile-low", cxU - 19);
      if (level >= 5) pile("book-pile-low", cxU + 10);
      // Paper balls that missed the bin, on the floor in front of the desk.
      const balls = level >= 6 ? 4 : level >= 5 ? 2 : 0;
      const h = hashOf(a.address);
      for (let k = 0; k < balls; k++) out.push(this.img("clutter-ball", cxU - 18 + ((h >>> (k * 3)) % 36), 46 - (k % 2)));
      return { items: out, level };
    };
    // A desk, wider for subagents' screens: its two ends and its middle repeated
    // (pieces of the same picture), as one clickable thing.
    const wideDesk = (name, slot, el) => {
      const [dw, dh] = SIZE[name];
      const x0 = slot.cx - 17 - SUB_W * slot.left, w = dw + SUB_W * (slot.left + slot.right);
      if (w === dw) return el(this.box(x0, DESK_TOP - 1, dw, dh)).child(image(this.pic(name)).size_full());
      const cap = 8, mid = dw - 2 * cap;
      const piece = (offset, at, width) => div().absolute().left(at * S).top(0).w(width * S).h(dh * S).overflow_hidden()
        .child(image(this.pic(name)).absolute().left(-offset * S).top(0).w(dw * S).h(dh * S));
      const kids = [piece(0, 0, cap)];
      for (let x = cap; x < w - cap; x += mid) kids.push(piece(cap, x, Math.min(mid, w - cap - x)));
      kids.push(piece(dw - cap, w - cap, cap));
      return el(this.box(x0, DESK_TOP - 1, w, dh)).children(kids);
    };
    // Subagents' screens on the desk, each with what it's doing; "+N" for more.
    const subScreens = (a, slot) => {
      const out = [];
      const shown = slot.subs.slice(0, SUB_MAX);
      shown.forEach((sub, j) => {
        const x = j === 1 ? slot.cx - 17 - SUB_W + 1 : slot.cx + 20 + (j === 2 ? SUB_W : 0);
        // Finished, but its tab is still open: its screen is off.
        const over = sub.status === "idle";
        const what = sub.kind && sub.kind !== "subagent" ? `Running (${sub.kind})` : over ? "Finished subagent" : "Subagent";
        out.push(this.box(x, DESK_TOP - 10, SIZE["monitor-on"][0], SIZE["monitor-on"][1]).id(`sub-${a.address}-${j}`)
          .tooltip(`${what}: ${sub.title || "untitled"}${sub.agent ? ` (${sub.agent})` : ""}`)
          .child(image(this.pic(over ? "monitor-off" : "monitor-on")).size_full()));
      });
      const more = slot.subs.length - shown.length;
      if (more > 0) {
        const x = slot.cx + 20 + SUB_W * (slot.right - 1) + 7;
        out.push(this.box(x, DESK_TOP - 15, 12, 6).flex().items_center().justify_center().child(
          div().px(S).h(6 * S).flex().items_center().bg("#ffffff").border_1().border_color(OUTLINE).rounded(2 * S)
            .text_size(Math.max(9, textSize - 2)).font_bold().text_color("#2b2020").whitespace_nowrap()
            .tooltip(slot.subs.slice(SUB_MAX).map((s) => s.title || "untitled").join(", ")).child(`+${more}`)));
      }
      return out;
    };
    // Over the desk: a "!" from who needs you, a check from who is done; or, when the
    // model gave an error, the empty battery, or the laptop blowing up (trouble.js).
    const above = (a, cxU) => {
      if (a.status === "blocked") over.push(this.bobbing("bubble-alert", cxU + 6, 1, 1, 700));
      const pose = troubles.pose(a, now);
      if (pose === "slump") over.push(this.img("battery-empty", cxU - 9, 12));
      else if (pose) {
        over.push(this.img("smoke", cxU - 22, 10));
        over.push(pose === "shock" ? this.img("sparks", cxU - 19, 17) : this.img("bubble-puzzled", cxU + 6, 1));
      } else if (a.status === "done") over.push(this.img("bubble-done", cxU + 6, 2));
    };
    // A small sticker on the desk's front with who provides the agent's model.
    const providerTag = (a, cxU) => {
      const name = providerOf(a);
      if (!name) return div();
      return this.box(cxU - 17, DESK_TOP + 4, 34, 7).flex().items_center().justify_center().child(
        div().max_w(32 * S).px(2 * S).h(6 * S).flex().items_center().bg("#ffffff").border_1().border_color(OUTLINE).rounded(1.5 * S)
          .text_size(textSize).font_semibold().text_color("#2b2020").whitespace_nowrap().truncate()
          .tooltip(modelOf(a) || name).child(name));
    };
    // The git lamp on the floor right of the desk (in its slot's extra room).
    const gitLampOf = (a, slot) => {
      if (!slot.lamp) return [];
      const r = repo(a);
      if (!r) return [];
      const g = r.demo ? { branch: r.branch, upstream: true, ahead: 0, behind: 0, changes: 0, conflicts: 0, ...r.demo } : this.git?.[r.key];
      const name = gitLamp(g);
      const [w, h] = SIZE[name];
      return [this.box(slot.x0 + slot.w - GIT_W, ROOM_FLOOR - h, w, h).id(`git-${a.address}`)
        .tooltip(gitTip(g, r.branch)).child(image(this.pic(name)).size_full())];
    };
    // The room's racks, at its end: one per terminal that isn't an agent, its
    // lights blinking while a command runs; "+N" over the last for more.
    const racks = (r) => {
      const n = racksOf(r);
      if (!n) return [];
      const out = [];
      const x0 = r.x + r.w - 6 - RACK_W * n;
      const [rw, rh] = SIZE.rack;
      r.terms.slice(0, n).forEach((t, k) => {
        const busy = t.task || (t.program && !t.program.shell);
        const x = x0 + k * RACK_W + 1;
        const what = t.program?.name ?? "shell";
        out.push(this.box(x, 47 - rh, rw, rh).id(`rack-${t.address}`)
          .tooltip(t.task ? `${r.space.name} · in the background: ${t.task}` : busy ? `${r.space.name} · running ${what}` : `${r.space.name} · ${what}, waiting for a command`)
          .when(Boolean(t.tab), (el) => el.cursor_pointer().on_click(() => openTab(t)))
          .child(image(this.pic(busy ? "rack-busy" : "rack")).size_full()));
      });
      const more = r.terms.length - n;
      if (more > 0) {
        out.push(this.box(x0 + (n - 1) * RACK_W, 47 - rh - 7, RACK_W, 6).flex().items_center().justify_center().child(
          div().px(S).h(6 * S).flex().items_center().bg("#ffffff").border_1().border_color(OUTLINE).rounded(2 * S)
            .text_size(Math.max(9, textSize - 2)).font_bold().text_color("#2b2020").whitespace_nowrap()
            .tooltip(r.terms.slice(n).map((t) => t.task ?? t.program?.name ?? "shell").join(", ")).child(`+${more}`)));
      }
      return out;
    };
    // While another computer's Herdr is connected to this one (from the
    // remote-clients mod), a security camera hangs high in each of this office's
    // rooms, its red light blinking. Nobody connected: no cameras.
    const clients = shared(REMOTE_CLIENTS);
    const watched = Number.isFinite(demo().connected) ? demo().connected : clients?.count ?? 0;
    const camera = (r) => {
      if (!(watched > 0)) return;
      const [cw, ch] = SIZE["camera-rec"];
      back.push(this.box(r.x + r.w - cw - 2, -TOP_BAND + 2, cw, ch).id(`camera-${r.space.id}`)
        .tooltip(clients?.tip || `${watched} other computer${watched === 1 ? "" : "s"} connected`)
        .child(image(this.pic("camera-rec")).size_full()));
    };
    for (const r of lay.placed) {
      wall(r.x, r.w, tint(r.color, 0.84), tint(r.color, 0.72), tint(r.color, 0.45));
      const name = r.space.name;
      over.push(plate(r.x + 4, r.w - 8, name, r.color, r.space.machine ? `${name} on ${r.space.machine}` : name,
        () => run("space.select", { id: r.space.id })));
      // Nothing else on the wall where the camera hangs.
      const cameraX = r.x + r.w - SIZE["camera-rec"][0] - 4;
      if (watched > 0) decorate(r, [cameraX, r.x + r.w], cameraX);
      else decorate(r);
      camera(r);
      // The wall to the next room, down to the corridor.
      divider(r.x + r.w);

      const chairName = `chair-${MARK_KEYS.find((k) => MARK[k] === r.color) ?? "plain"}`;
      // (The other building's rooms are drawn with it, below.)
      r.agents.forEach((a) => {
        const d = deskOf[a.address];
        const mess = clutter(a, d.cx, "laptop", chairs);
        chairs.push(this.img(chairName, d.cx - 9, 21));
        // Clicking the desk opens the agent's tab (Herdr only clicks elements with an id).
        desks.push(wideDesk("desk", d.slot, (el) => el.id(`desk-${a.address}`)
          .cursor_pointer().tooltip(`${a.space_name} · ${a.tab_name || `tab ${a.tab_index}`}`)
          .on_click(() => openTab(a))));
        desks.push(...subScreens(a, d.slot));
        desks.push(providerTag(a, d.cx));
        desks.push(...gitLampOf(a, d.slot));
        desks.push(...mess.items);
        // Flowers on some desks, until the mug needs the room; or something of the day's.
        const h = hashOf(a.address);
        const treat = mess.level < 2 && deco.desk?.length ? deco.desk[(h >>> 5) % deco.desk.length] : null;
        if (treat) desks.push(this.img(treat, d.cx + 9, DESK_TOP + 1 - SIZE[treat][1]));
        else if (h % 3 === 0 && mess.level < 2) desks.push(this.img(VASES[(h >>> 3) % VASES.length], d.cx + 9, DESK_TOP - 10));
        const here = this.spot[a.address] === "desk" && !this.trip[a.address];
        if (here) {
          desks.push(this.img(a.status === "working" ? "laptop-on" : "laptop-off", d.cx - 7, DESK_TOP - 4));
          above(a, d.cx);
        }
      });
      desks.push(...racks(r));
    }

    // A door to the free rooms in a hall (key: whose), a sign above it. Clicked, it
    // swings open onto a rack with a key for each; a key opens its space.
    const door = (key, hallU, freeList, sign, signTip) => {
      const doorX = hallU + (LOBBY_W - DOOR_W) / 2;
      // A plant beside the door, picked by the hall, on one side or the other.
      const h = hashOf(key) + this.picFrom;
      const plants = POTS.filter((p) => p !== "floor-lamp");
      const pot = plants[h % plants.length];
      const [pw, ph] = SIZE[pot];
      const px = h % 2 ? hallU + (doorX - hallU - pw) / 2 : doorX + DOOR_W + (hallU + LOBBY_W - doorX - DOOR_W - pw) / 2;
      back.push(this.img(pot, Math.round(px), 48 - ph));
      const open = this.doorOpen === key && freeList.length > 0;
      const toggle = (_e, cx) => { this.doorOpen = this.doorOpen === key ? null : key; cx.notify(); };
      back.push(this.box(doorX, 47 - SIZE.door[1], SIZE.door[0], SIZE.door[1]).id(`door-${key}`)
        .cursor_pointer().tooltip(freeList.length ? freeList.map((f) => f.name).join(", ") : "No free rooms")
        .on_click(toggle).child(image(this.pic(open ? "door-open" : "door")).size_full())
        .when(Boolean(deco.door) && !open, (el) => {
          const [w, h] = SIZE[deco.door];
          return el.child(image(this.pic(deco.door)).absolute().left((SIZE.door[0] - w) / 2 * S).top(6 * S).w(w * S).h(h * S));
        }));
      over.push(div().id(`sign-${key}`).absolute().left((hallU - WALL_W / 2) * S).w((LOBBY_W + WALL_W) * S)
        .top(this.oy - 6 * S).h(18 * S).flex().items_end().justify_center()
        .child(sign.id(`sign-in-${key}`).cursor_pointer().tooltip(signTip).on_click(toggle)));
      if (!open) return;
      // The key rack: in screen px so the names stay readable; it grows up the wall.
      const rackW = 220;
      const rackLeft = Math.max(4, Math.min((hallU + LOBBY_W) * S + 4, W - rackW - 4));
      const rackBottom = this.oy + (WALL_H - 2) * S;
      const rackH = Math.min(rackBottom - 4, 34 + Math.ceil(freeList.length / 2) * 22);
      // In the last office it has no room beside the door and covers it: a click that
      // went through would open the door again.
      top.push(div().id(`rack-${key}`).absolute().left(rackLeft).top(rackBottom - rackH).w(rackW).h(rackH)
        .on_click((_e, cx) => cx.stop_propagation())
        .bg("#7a5a3c").border_1().border_color(OUTLINE).rounded(S).p(6).flex().flex_col().gap(4).overflow_hidden()
        .children([
          div().text_size(10).font_semibold().text_color("#f6e7c8").child("KEYS TO THE FREE ROOMS"),
          div().flex().flex_wrap().gap(4).children(freeList.map((f) =>
            div().id(`key-${f.id}`).flex().items_center().gap(3).px(5).h(18).max_w(rackW / 2 - 10)
              .bg("#f2c84b").border_1().border_color(OUTLINE).rounded(9).cursor_pointer()
              .tooltip(f.machine ? `${f.name} on ${f.machine}` : `Open ${f.name}`)
              .on_click((_e, cx) => { cx.stop_propagation(); this.doorOpen = null; run("space.select", { id: f.id }); cx.notify(); })
              .children([
                div().flex_none().w(6).h(6).rounded(3).border_1().border_color(OUTLINE).bg("#fff3c4"),
                div().text_size(11).text_color("#3b2a2a").whitespace_nowrap().truncate().child(f.name),
              ]))),
        ]));
    };

    // The bin's corner, left of the rooms: fuller the more was thrown away, bags
    // beside it when it overflows.
    this.binAt = binW ? { binX: 2, doorX: lay.lobbyX + LOBBY_W / 2 } : null;
    if (binW) {
      wall(0, binW - DIVIDER, "#efe6d4", "#ddd0b6", "#a08a6a");
      divider(binW - DIVIDER);
      const n = shared(WASTE)?.n ?? 0;
      const level = n === 0 ? 0 : n < 4 ? 1 : n < 8 ? 2 : 3;
      const bin = `bin-${level}`;
      back.push(this.box(3, 48 - SIZE[bin][1], SIZE[bin][0], SIZE[bin][1]).id("bin")
        .tooltip(n ? "Waste from closed agents; the janitor comes by now and then" : "The bin, empty")
        .child(image(this.pic(bin)).size_full()));
      if (n >= 12) back.push(this.img("trash-bag", 13, 48 - SIZE["trash-bag"][1]));
      if (n >= 16) back.push(this.img("trash-bag", 15, 48 - SIZE["trash-bag"][1] - 5));
    }
    if (this.janitor) {
      const j = this.janitor;
      const [jw, jh] = SIZE["janitor-idle"];
      // On some days with a sack over the shoulder, or a drum in front.
      const { carries, wears } = deco.janitor ?? {};
      const load = (name, x, y) => image(this.pic(name)).absolute().left(x * S).top(y * S).w(SIZE[name][0] * S).h(SIZE[name][1] * S);
      walkers.push(div().id("janitor").absolute().left(this.ox + j.pos.x * S).top(this.oy + j.pos.y * S).w((jw + 6) * S).h(jh * S)
        .transition("left", { duration: j.dur, easing: "linear" }).transition("top", { duration: j.dur, easing: "linear" })
        .tooltip("The janitor, emptying the bin")
        .child(this.figure(j.walking ? "janitor-walk" : "janitor-idle"))
        .when(Boolean(wears), (el) => el.child(load(`f-hat-${wears}`, 0, 0)))
        .when(carries === "f-drum", (el) => el.child(load("f-drum", 7, 16)))
        .when(carries === "f-sack", (el) => el.child(load("f-sack", jw - 8, jh - 14)))
        .when(j.bag, (el) => el.child(load("trash-bag", jw - 6, jh - 9))));
    }

    // This office's hall, between its rooms and the waiting room: the free rooms'
    // door under a sign with how many there are. At New Year it shows the new year, and
    // how many small below it.
    wall(lay.lobbyX, LOBBY_W, "#f3ead8", "#e2d4b8", "#a08a6a");
    divider(lay.lobbyX + LOBBY_W);
    const freeRooms = free.length === 1 ? "FREE ROOM" : "FREE ROOMS";
    const newYear = deco.id === "new-year" ? this.day.year : null;
    door("local", lay.lobbyX, free,
      newYear ? board(String(newYear), div().child(`${free.length} ${freeRooms}`))
        : board(String(free.length).padStart(2, "0"), div().child(freeRooms)),
      free.length ? `Free rooms: ${free.map((f) => f.name).join(", ")}` : "Every space has agents");

    // The other machines' offices, each behind a brick wall where this one ends, in
    // a style of its own: a hall with its name over the door, then its rooms.
    const blockU = Math.ceil(H / S);
    for (const b of lay.buildings) {
      const st = b.style;
      const sceneTop = -Math.ceil(this.oy / S);
      back.push(tiles("brick", b.x, sceneTop, WALL_W, blockU + 2).border_l_1().border_r_1().border_color(OUTLINE));
      // The hall and the rooms share the style's floor.
      back.push(tiles(st.floor, b.hall, WALL_H, b.end - b.hall, ROOM_FLOOR - WALL_H));
      wall(b.hall, LOBBY_W, st.hall, mix(st.hall, "#000000", 0.08), st.trim);
      divider(b.hall + LOBBY_W);
      door(`m-${b.name}`, b.hall, b.offline ? [] : b.free,
        b.offline ? board("--", div().child("OFFLINE"))
          : board(String(b.free.length).padStart(2, "0"), div().child(b.free.length === 1 ? "FREE ROOM" : "FREE ROOMS")),
        b.offline ? `${b.name} can't be reached` : `${b.name}: ${b.free.length} free room${b.free.length === 1 ? "" : "s"}`);
      // Unreachable: the whole office in the dark, behind its brick wall.
      if (b.offline) couchFront.push(div().id(`offline-${b.name}`).absolute().left(b.hall * S).top(0).w((b.end - b.hall) * S)
        .h(this.oy + ROOM_FLOOR * S).bg("#080a18c8").tooltip(`${b.name} can't be reached`));
      // The machine's name on a wooden sign hanging on two chains at the top
      // middle of its office, like a company's: two ends and a middle as long as
      // the name.
      const midU = Math.ceil((b.name.length * (textSize + 2) * 0.62 + 4 * S) / S);
      const signW = midU + 8;
      const signMid = (b.hall + b.end) / 2;
      const signX = Math.round(signMid - signW / 2);
      const signY = -TOP_BAND + 1;
      const signU = [signX - 2, signX + signW + 2];
      const sceneTopU = -Math.ceil(this.oy / S);
      for (const cx of [signX + 3, signX + signW - 6]) over.push(tiles("chain", cx, sceneTopU, 3, signY - sceneTopU + 1));
      over.push(this.img("sign-l", signX, signY));
      over.push(tiles("sign-m", signX + 4, signY, midU, SIZE["sign-m"][1]));
      over.push(this.img("sign-r", signX + 4 + midU, signY));
      over.push(this.box(signX + 4, signY + 1, midU, SIZE["sign-m"][1] - 2).flex().items_center().justify_center()
        .text_size(textSize + 2).font_bold().text_color("#fff3d6").whitespace_nowrap()
        .tooltip(`Agents at work on ${b.name}`).child(b.name));
      if (!b.rooms.length) {
        // Nobody's at work there: the lights are off.
        const x = b.hall + LOBBY_W + DIVIDER;
        wall(x, CLOSED_W, st.wall("#8a90a0"), st.wain("#8a90a0"), st.trim);
        divider(x + CLOSED_W);
        // An empty desk, the chair pushed in, the screen off.
        const cxU = x + 6 + SLOT / 2;
        chairs.push(this.img("chair-plain", cxU - 9, 21));
        desks.push(this.img(st.desk, cxU - 17, DESK_TOP - 1));
        desks.push(st.screen === "monitor" ? this.img("monitor-off", cxU + 5, DESK_TOP - 10) : this.img("laptop-off", cxU - 7, DESK_TOP - 4));
        couchFront.push(div().absolute().left(x * S).top(0).w(CLOSED_W * S).h(this.oy + ROOM_FLOOR * S).bg(b.offline ? "#00000000" : "#0c1028a8")
          .tooltip(`Nobody at work on ${b.name}`).id(`closed-${b.name}`));
        continue;
      }
      for (const r of b.rooms) {
        wall(r.x, r.w, st.wall(r.color), st.wain(r.color), st.trim);
        divider(r.x + r.w);
        decorate(r, signU);
        const name = r.space.name;
        over.push(plate(r.x + 4, r.w - 8, name, r.color, `${name} on ${b.name}`, null, 3));
        const chairName = `chair-${MARK_KEYS.find((k) => MARK[k] === r.color) ?? "plain"}`;
        r.agents.forEach((a) => {
          const d = deskOf[a.address];
          const mess = clutter(a, d.cx, st.screen, chairs);
          chairs.push(this.img(chairName, d.cx - 9, 21));
          desks.push(wideDesk(st.desk, d.slot, (el) => el.id(`desk-${a.address}`)
            .cursor_pointer().tooltip(`${name} on ${b.name}`).on_click(() => openTab(a))));
          desks.push(...subScreens(a, d.slot));
          const on = a.status === "working";
          // A monitor stands at the side, so the face stays in view.
          desks.push(st.screen === "monitor" ? this.img(on ? "monitor-on" : "monitor-off", d.cx + 5, DESK_TOP - 10)
            : this.img(on ? "laptop-on" : "laptop-off", d.cx - 7, DESK_TOP - 4));
          desks.push(providerTag(a, d.cx));
          desks.push(...gitLampOf(a, d.slot));
          desks.push(...mess.items);
          if (!this.trip[a.address]) above(a, d.cx);
        });
        desks.push(...racks(r));
      }
    }

    // The garden: outside our brick wall, sky over a fence, grass, a stepping-stone
    // path, trees and bushes, a lamp, birds on the fence and, by day, in the air.
    // Smaller ones between the other machines' offices have only the plants and
    // the lamp (main: ours, with the sun or the moon and room for the doghouse).
    const sceneTop = -Math.ceil(this.oy / S);
    const gardenScenery = (g0, gardenW, main) => {
      const g1 = g0 + gardenW;
      const overcast = weather !== "clear";
      const skyH = this.oy + (WALL_H - 2) * S;
      back.push(div().absolute().left(g0 * S).top(0).w(gardenW * S).h(skyH)
        .bg(overcast ? mix(skyAt(dark), dark >= 0.75 ? "#20242e" : "#a8b0b8", 0.6) : skyAt(dark)));
      // Clear: the sun by day, the moon and stars at night.
      const skyTop = Math.min(-TOP_BAND + 2, -Math.floor(this.oy / S) + 3);
      if (main && !overcast && dark < 0.75) back.push(this.img("sun", g1 - 30, skyTop + (dark >= 0.3 ? 12 : 0)));
      // Behind the fence, one end to the other of the pot of gold's rainbow.
      if (main && deco.rainbow && gardenW > SIZE["f-rainbow"][0] + 10) {
        back.push(this.img("f-rainbow", g0 + (gardenW - SIZE["f-rainbow"][0]) / 2, WALL_H - 2 - SIZE["f-rainbow"][1]));
      }
      if (!overcast && dark >= 0.75) {
        // The harvest moon shines over the night's veil.
        if (main) (deco.fullMoon ? glows : back).push(this.img(deco.fullMoon ? "f-moon" : "moon", g1 - (deco.fullMoon ? 40 : 30), skyTop));
        let st = this.picFrom * 31 + 7 + g0;
        for (let k = 0; k < Math.floor(gardenW / 25); k++) {
          st = (st * 1103515245 + 12345) >>> 0;
          back.push(this.img("star", g0 + 4 + (st % (gardenW - 40)), skyTop + ((st >>> 8) % 14)));
        }
      }
      // Clouds drift across, and back.
      if (weather !== "clear" && weather !== "fog") {
        const cloud = weather === "clouds" && dark < 0.75 ? "cloud" : "cloud-dark";
        const [cw, ch] = SIZE[cloud];
        for (let k = 0; k < Math.max(1, Math.floor(gardenW / 70)); k++) {
          back.push(this.box(g0, skyTop + (k % 2) * 6, gardenW, ch).overflow_hidden().child(
            image(this.pic(cloud)).absolute().top(0).w(cw * S).h(ch * S)
              .loop("left", { from: ((k * 53) % Math.max(1, gardenW - cw)) * S, to: Math.max(0, gardenW - cw - (k * 37) % 30) * S, period: 40000 + k * 13000 })));
        }
      }
      back.push(this.box(g0, WALL_H - 2, gardenW, ROOM_FLOOR - WALL_H + 2).bg(mix(deco.grass, deco.snow ? "#9aa8c8" : "#3d5a44", dark)));
      back.push(tiles(deco.grassPic, g0, ROOM_FLOOR, gardenW, blockU - ROOM_FLOOR - sceneTop + 2));
      back.push(tiles(inSeason("fence", deco), g0, WALL_H - 11, gardenW, SIZE.fence[1]));
      // Plants along it, a tree every so often, picked by the session's seed.
      let seed = this.picFrom * 7919 + 13 + (main ? 0 : g0 * 31);
      const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) % 1000) / 1000;
      // A tree every 60 or so (a big one or a small one), bushes and flowers between;
      // in a garden big enough, a doghouse after the first tree.
      const plants = [];
      let doghouseX = null;
      for (let x = g0 + 8; x < g1 - 30; ) {
        const big = rnd() < 0.6;
        plants.push({ kind: big ? "tree-big" : "tree", x });
        x += SIZE[big ? "tree-big" : "tree"][0] + 4;
        if (main && doghouseX === null && gardenW >= 130) {
          doghouseX = x + 2;
          x += SIZE.doghouse[0] + 22; // and room for the dog in front
        }
        const stop = Math.min(g1 - 26, x + 30 + Math.floor(rnd() * 20));
        while (x + 12 < stop) {
          if (rnd() < 0.75) {
            const kind = deco.flowers[Math.floor(rnd() * deco.flowers.length)];
            plants.push({ kind, x });
            x += SIZE[kind][0] + 2 + Math.floor(rnd() * 6);
          } else x += 8;
        }
        x += 4;
      }
      for (const p of plants) {
        const pic = inSeason(p.kind, deco);
        back.push(this.img(pic, p.x, 47 - SIZE[pic][1]));
      }
      // Lit, it goes over the garden's night (see gardenWeather), or its light looks off.
      (lit ? glows : back).push(this.img(lit ? "street-lamp-on" : "street-lamp", g1 - 12, 47 - SIZE["street-lamp"][1]));
      if (lit) glows.push(this.img("glow-pool", g1 - 24, 44));
      return { plants, rnd, doghouseX };
    };
    // The day's things in a garden: on the grass in front, across the sky, along the
    // fence. What shines goes over the night (glows). The smaller gardens get no more
    // than what comes many times.
    const gardenFestive = (g0, gardenW, main) => {
      const g1 = g0 + gardenW, wet = FALLING.has(weather);
      if (deco.line) {
        const l = light(deco.line, { dark, wet });
        (l.glow ? glows : back).push(tiles(l.pic, g0, 7, gardenW, SIZE[l.pic][1]));
      }
      if (deco.fence) (lit ? glows : back).push(tiles(lit ? "f-bulbs" : "f-bulbs-off", g0, WALL_H - 13, gardenW, SIZE["f-bulbs"][1]));
      // Clear of the street lamp at the end.
      const things = row(main ? deco.once : [], deco.many, SIZE, g0 + 4, g1 - 14, { most: deco.most });
      things.forEach((t, i) => {
        const l = light(t.name, { dark, wet });
        const [w, h] = SIZE[l.pic], ground = 62 - (i % 2) * 2;
        // The glow around the flame, or the lantern on its stick.
        if (l.glow) glows.push(this.img("f-glow", t.x + w / 2 - 12, h > 16 ? ground - h - 6 : ground - h / 2 - 12));
        (l.glow ? glows : back).push(this.img(l.pic, t.x, ground - h));
      });
      if (deco.petals && !wet) back.push(div().absolute().left(g0 * S).top(0).w(gardenW * S).h(this.oy + ROOM_FLOOR * S).overflow_hidden()
        .child(tiles(deco.petals, 0, sceneTop, gardenW, ROOM_FLOOR - sceneTop)));
      if (deco.bats) for (let k = 0; k < Math.min(3, Math.floor(gardenW / 40)); k++) {
        glows.push(this.bobbing("f-bat", g0 + gardenW * (0.2 + k * 0.27), -8 + ((k * 7) % 12), 3, 1900 + k * 400));
      }
    };
    // Rain or snow falling over a garden; fog in front; outside, night is darker
    // than in the lit offices.
    const gardenWeather = (g0, gardenW) => {
      if (FALLING.has(weather)) {
        back.push(div().absolute().left(g0 * S).top(0).w(gardenW * S).h(this.oy + ROOM_FLOOR * S).overflow_hidden()
          .child(tiles(weather === "snow" ? "snow" : "rain", 0, -Math.ceil(this.oy / S), gardenW, ROOM_FLOOR + Math.ceil(this.oy / S))));
      }
      if (weather === "fog") back.push(div().absolute().left(g0 * S).top(0).w(gardenW * S).h(H).bg(dark >= 0.75 ? "#3a404c80" : "#eef0f2a0"));
      if (dark > 0) back.push(div().absolute().left(g0 * S).top(0).w(gardenW * S).h(H)
        .bg(`#0c1030${Math.round(dark * 0.35 * 255).toString(16).padStart(2, "0")}`));
    };
    // Between the other machines' offices: a brick wall closing the one before.
    for (const g of gardensBetween) {
      gardenScenery(g.x, g.w, false);
      gardenFestive(g.x, g.w, false);
      gardenWeather(g.x, g.w);
      back.push(tiles("brick", g.wall, sceneTop, WALL_W, blockU + 2).border_l_1().border_r_1().border_color(OUTLINE));
    }
    // Where fireworks may go up; the moon keeps its corner.
    this.sky = gardenW && deco.fireworks ? { kind: deco.fireworks, from: gardenX + 2, to: gardenX + gardenW - 66 } : null;
    this.garden = null; // nothing to stir without a garden
    if (gardenW) {
      const g0 = gardenX;
      const { plants, rnd, doghouseX } = gardenScenery(g0, gardenW, true);
      // Animals: a dog by its house (inside it at night or in bad weather), a cat on
      // the fence (asleep on it at night), by day a rabbit and butterflies, at night
      // a hedgehog. Rain and snow send everyone in but the dog.
      const night = dark >= 0.75, wet = FALLING.has(weather);
      const freeX = (w) => { // a spot on the grass in front, picked by the seed
        return g0 + 6 + Math.floor(rnd() * Math.max(1, gardenW - w - 30));
      };
      // A thing that walks or flies: its id stays, so it glides to where it goes.
      const mover = (id, name, xu, yu, dur, tip) => {
        const [w, h] = SIZE[name];
        return div().id(id).absolute().left(this.ox + xu * S).top(this.oy + yu * S).w(w * S).h(h * S)
          .transition("left", { duration: dur, easing: "linear" }).transition("top", { duration: dur, easing: "linear" })
          .tooltip(tip).child(this.figure(name));
      };
      // Where they may go, kept for stir(): u from the garden's start.
      const trees = plants.filter((p) => p.kind.startsWith("tree")).map((p) => ({ ...p, w: SIZE[p.kind][0] }));
      const spots = trees.flatMap((p) => {
        const top = 47 - SIZE[p.kind][1];
        return p.kind === "tree-big" ? [{ x: p.x - g0 + 6, y: top - 4 }, { x: p.x - g0 + 16, y: top - 3 }]
          : [{ x: p.x - g0 + 5, y: top - 4 }];
      });
      const catSegs = [];
      let from = 4;
      for (const t of [...trees].sort((a, b) => a.x - b.x)) {
        const end = t.x - g0 - 14;
        if (end - from >= 12) catSegs.push([from, end]);
        from = Math.max(from, t.x - g0 + t.w + 2);
      }
      if (gardenW - 30 - from >= 12) catSegs.push([from, gardenW - 30]);
      const dogHome = doghouseX !== null ? doghouseX - g0 + SIZE.doghouse[0] + 2 : Math.round(gardenW * 0.3);
      this.garden = {
        spots, catSegs, dogHome, dogMin: 4, dogMax: Math.max(5, gardenW - 34),
        night, wet, dogInside: doghouseX !== null && (night || wet),
      };
      if (!this.pets) {
        const seg = catSegs.reduce((m, s) => (!m || s[1] - s[0] > m[1] - m[0] ? s : m), null);
        this.pets = { dog: { x: dogHome, dir: 1 }, cat: { x: seg ? Math.round((seg[0] + seg[1]) / 2) : 4, dir: -1 }, birds: [] };
      }
      const pets = this.pets;
      pets.dog.x = Math.min(Math.max(pets.dog.x, 4), Math.max(5, gardenW - 34));
      if (!catSegs.some(([a, b]) => pets.cat.x >= a && pets.cat.x <= b) && catSegs.length) pets.cat.x = catSegs[0][0];

      if (doghouseX !== null) {
        back.push(this.img(inSeason(this.garden.dogInside ? "doghouse-dog" : "doghouse", deco), doghouseX, 47 - SIZE.doghouse[1]));
        if (deco.fence) (lit ? glows : back).push(tiles(lit ? "f-bulbs" : "f-bulbs-off", doghouseX, 48 - SIZE.doghouse[1], SIZE.doghouse[0], SIZE["f-bulbs"][1]));
      }
      if (!this.garden.dogInside && !(wet && doghouseX === null)) {
        const d = pets.dog, side = d.dir > 0 ? "r" : "l";
        const name = night ? "dog-sleep" : d.moving ? `dog-walk-${side}` : `dog-${side}`;
        back.push(mover("dog", name, g0 + d.x, 49 - SIZE[name][1], d.moving ? d.dur : 1, "The office dog"));
      }
      if (!wet && catSegs.length) {
        const c = pets.cat, side = c.dir > 0 ? "r" : "l";
        const name = (deco.blackCat ? "black-" : "") + (night ? "cat-sleep" : c.moving ? `cat-walk-${side}` : `cat-${side}`);
        back.push(mover("cat", name, g0 + c.x, WALL_H - 11 - SIZE[name][1] + 2, c.moving ? c.dur : 1, "The cat"));
      }
      if (!wet && !night && gardenW >= 150 && !deco.rabbit) { // on some days another one is here
        // Not where the dog sits.
        let rx = freeX(SIZE.rabbit[0]);
        for (let k = 0; k < 6 && Math.abs(rx - (g0 + dogHome)) < 24; k++) rx = freeX(SIZE.rabbit[0]);
        back.push(this.img("rabbit", rx, 49 - SIZE.rabbit[1]));
      }
      if (!wet && night && gardenW >= 100) back.push(this.img("hedgehog", freeX(SIZE.hedgehog[0]), 49 - SIZE.hedgehog[1]));
      if (!wet && !night && weather !== "fog") {
        for (let k = 0; k < (gardenW >= 120 ? 2 : 1); k++) {
          const name = k ? "butterfly-b" : "butterfly-a";
          const [bw, bh] = SIZE[name];
          const from = freeX(30), span = 24 + Math.floor(rnd() * 30);
          back.push(this.box(from, 26, span + bw, 18).child(
            div().absolute().top(0).left(0).w(bw * S).h(18 * S).loop("left", { from: 0, to: span * S, period: 5200 + k * 1900 })
              .child(div().absolute().left(0).w(bw * S).h(bh * S).child(this.figure(name))
                .loop("top", { from: 2 * S, to: (14 - k * 4) * S, period: 2300 + k * 700 }))));
        }
      }
      // Birds in the trees: still, a look down now and then, asleep at night; now
      // and then one flies to another tree (see stir).
      const birdCount = Math.min(3, Math.floor(gardenW / 50), spots.length);
      while (pets.birds.length > birdCount) pets.birds.pop();
      const takenSpots = new Set();
      for (const b of pets.birds) {
        if (b.spot >= spots.length || takenSpots.has(b.spot)) b.spot = -1;
        else takenSpots.add(b.spot);
      }
      for (const b of pets.birds) if (b.spot < 0) { b.spot = spots.findIndex((_, i) => !takenSpots.has(i)); takenSpots.add(b.spot); }
      while (pets.birds.length < birdCount) {
        let i = Math.floor(rnd() * spots.length);
        while (takenSpots.has(i)) i = (i + 1) % spots.length;
        takenSpots.add(i);
        pets.birds.push({ spot: i, dir: 1 });
      }
      pets.birds.forEach((b, k) => {
        const at = spots[b.spot];
        const name = b.moving && !night ? "bird-fly" : night ? "bird-sleep" : "bird-sit";
        back.push(mover(`bird-${k}`, name, g0 + at.x, at.y + (b.moving ? 0 : 7 - SIZE[name][1]), b.moving ? b.dur : 1, "A bird"));
      });
      gardenFestive(g0, gardenW, true);
      gardenWeather(g0, gardenW);
      if (deco.fireworks) for (const b of this.bursts) glows.push(this.img(`f-burst-${b.color}-${b.step}`, b.x, b.y - TOP_BAND));
      // Our brick wall, where the office ends.
      back.push(tiles("brick", lay.waitX + waitW, sceneTop, WALL_W, blockU + 2).border_l_1().border_r_1().border_color(OUTLINE));
    }

    // The waiting room.
    wall(lay.waitX, waitW, "#e4efdc", "#d2e2c6", "#8a9a7a");
    // After dark its lights are off while nobody's in it or walking in: a walk counts
    // by where it's headed, so the last one out turns them off on the way.
    const inWaiting = (pos) => pos.x + PERSON[0] / 2 >= lay.waitX && pos.x < lay.waitX + waitW;
    const waitingUsed = list.some((a) => {
      if (deskOf[a.address]?.room.remote) return false;
      const trip = this.trip[a.address];
      return trip ? inWaiting(trip.target) : this.spot[a.address] === "couch";
    }) || Object.values(this.ghosts).some((g) => inWaiting(g.target));
    const waitOff = lit && !waitingUsed;
    if (waitOff) veils.push(div().absolute().left(lay.waitX * S).top(0).w(waitW * S).h(this.oy + ROOM_FLOOR * S).bg("#0c1028a8"));
    // A ceiling lamp every 80 or so along it.
    for (let x = lay.waitX + Math.min(waitW / 2, 60); x < lay.waitX + waitW - 24; x += 80) lamps.push({ x, off: waitOff });
    // Its plate at the far end, by the plant, clear of the stations and the Zs.
    const waitPlateU = Math.ceil(("waiting room".length * textSize * 0.6 + 5 * S + 4) / S);
    const waitPlateX = Math.max(lay.waitX + 4, lay.waitX + waitW - 6 - waitPlateU);
    const waitPicX = lay.waitX + Math.min(waitW / 2, 60) + 18;
    // The day's garland, or what else hangs here; then the usual pictures are down.
    // With the lights off, what has lights of its own shines over the dark.
    const aglow = (name) => waitOff && shines(name);
    if (deco.garland) (aglow(deco.garland) ? glows : back).push(tiles(deco.garland, lay.waitX, -TOP_BAND + 1, waitW, SIZE[deco.garland][1]));
    if (deco.webs) back.push(this.img("f-web-l", lay.waitX, -TOP_BAND), this.img("f-web-r", lay.waitX + waitW - SIZE["f-web-r"][0], -TOP_BAND));
    const hung = Boolean(deco.garland || deco.webs || deco.pictures || deco.wall.some(([, y]) => y === null)); // a y of its own: lower down
    let hangX = waitPicX;
    for (const [name, y] of deco.wall) {
      const [w] = SIZE[name];
      if (hangX + w + 2 > waitPlateX) break;
      const top = y ?? (deco.garland ? 1 : -TOP_BAND + 1);
      (aglow(name) ? glows : back).push(this.img(name, hangX, top));
      if (name === "f-advent-calendar") { // a door open for each day so far
        for (let k = 0; k < this.day.doors; k++) {
          back.push(this.box(hangX + 2 + (k % 6) * 3, top + 2 + Math.floor(k / 6) * 3 + (k >= 12 ? 1 : 0), 2, 2).bg("#5a3a26"));
        }
      }
      hangX += w + 5;
    }
    if (!hung && waitPicX + 24 < waitPlateX) back.push(this.img(PICTURES[picN++ % PICTURES.length], waitPicX, -TOP_BAND + 1));
    // A few windows along it, short of the plate, and on the wall above, now a
    // picture, now something else.
    const lampX = lay.waitX + Math.min(waitW / 2, 60);
    for (let x = lay.waitX + 30, k = 0; x + 22 < lay.waitX + waitW - 80; x += 160, k++) {
      if (k > 0) back.push(this.img(windowPic, x, 6));
      const above = x + 80;
      if (!hung && Math.abs(above - lampX) > 40 && above + 24 < lay.waitX + waitW - 80) {
        const name = k % 2 ? PICTURES[picN++ % PICTURES.length] : DECOS[decoN++ % DECOS.length];
        back.push(this.img(name, above, -TOP_BAND + 1));
      }
    }
    over.push(plate(waitPlateX, 40, "waiting room", "#8fb39a"));
    for (const st of lay.stations) {
      if (st.kind === "sofa") {
        couchBack.push(this.img("couch", st.x, COUCH_TOP));
        couchFront.push(this.img("couch-arms", st.x, COUCH_TOP));
      } else if (st.kind === "coffee") {
        back.push(this.img("coffee-machine", st.x + 23, 47 - SIZE["coffee-machine"][1]));
      } else if (st.kind === "snack") {
        back.push(this.img("vending-machine", st.x + 24, 47 - SIZE["vending-machine"][1]));
      } else if (st.kind === "pod") {
        couchBack.push(this.img("pod", st.x + 3, POD_TOP));
        couchFront.push(this.img("pod-glass", st.x + 3, POD_TOP));
      } else if (st.kind === "games") {
        // The TV is on while someone plays.
        const playing = Object.entries(this.seat).some(([addr, i]) => this.spot[addr] === "couch" && !this.trip[addr]
          && i >= st.first && i < st.first + st.count);
        back.push(this.img(playing ? "tv-on" : "tv-off", st.x + 25, 47 - SIZE["tv-on"][1]));
        couchBack.push(this.img("beanbag-a", st.x + 1, 47 - SIZE["beanbag-a"][1] + 1));
        couchBack.push(this.img("beanbag-b", st.x + 59, 47 - SIZE["beanbag-b"][1] + 1));
      }
    }
    // Who's on the sofa: together they chat, alone they doze.
    const onSofa = {};
    for (const [addr, i] of Object.entries(this.seat)) {
      if (this.spot[addr] !== "couch" || this.trip[addr]) continue;
      const st = slotOf(i).st;
      if (st.kind === "sofa") onSofa[st.x] = (onSofa[st.x] ?? 0) + 1;
    }
    // A speech bubble over a chatting sofa, its words changing by themselves.
    for (const st of lay.stations) {
      if (st.kind !== "sofa" || (onSofa[st.x] ?? 0) < 2) continue;
      over.push(this.box(st.x + 25, 9, 30, 8).flex().items_center().justify_center().child(
        div().px(1.5 * S).h(7 * S).flex().items_center().bg("#ffffff").border_1().border_color(OUTLINE).rounded(3 * S)
          .text_size(Math.max(9, textSize - 2)).text_color("#4a3a30").whitespace_nowrap()
          .frames(["…", "haha", "…", "no way!", "…", "same", "…", "did you see the diff?", "…", "lol"], 1400)));
    }
    // At the far end, a pot or two, and a lamp to read by.
    const plants = POTS.filter((p) => p !== "floor-lamp");
    const endPot = plants[(this.picFrom + 1) % plants.length];
    back.push(this.img(endPot, lay.waitX + waitW - 6 - SIZE[endPot][0], 48 - SIZE[endPot][1]));
    // Between the last station and the pot, what the day puts there: a tree, a table.
    const lastStation = lay.stations.at(-1);
    const cornerX = lastStation.x + STATIONS[lastStation.kind].w + 3;
    const corner = fit(deco.corner, SIZE, cornerX, lay.waitX + waitW - 8 - SIZE[endPot][0]);
    for (const c of corner) {
      const l = light(c.name, { dark, wet: false }); // it's dry in here
      const glow = l.glow || aglow(c.name);
      if (glow) glows.push(this.img("f-glow", c.x + SIZE[l.pic][0] / 2 - 12, 47 - SIZE[l.pic][1] / 2 - 12));
      (glow ? glows : back).push(this.img(l.pic, c.x, 48 - SIZE[l.pic][1]));
    }
    if (!corner.length && waitW - (cornerX - 3 - lay.waitX) > 40) {
      back.push(this.img("floor-lamp", lay.waitX + waitW - 30, 48 - SIZE["floor-lamp"][1]));
    }

    // Ceiling lamps: a cord from the top of the block, then the shade.
    for (const l of lamps) {
      back.push(div().absolute().left(Math.round(l.x * S)).top(0).w(Math.max(1, S / 2)).h(this.oy - 3 * S).bg("#6a5a4a"));
      const on = lit && !l.off;
      back.push(this.img(on ? "pendant-on" : "pendant", l.x - 6, -4));
      if (on) glows.push(this.img("glow-cone", l.x - 20, 2));
    }

    // People.
    // rel: pos is inside a box of its own (the pod's window), not the scene.
    const reports = new Map(terminals().map((t) => [t.address, t.report]));
    const ocShells = shared(SHELLS) ?? {};
    const waiting = (a) => a.status === "working"
      && Boolean(a.waiting || ocShells[a.address] || SHELL_MSG.test(reports.get(a.address)?.msg ?? ""));
    // A festive hat over whoever's picture `who` is, when one fits: heads hardly move, so
    // it lies still on them. The pod's window shows no more than a face, so none there.
    // `down`: how far their head is lowered.
    const hatted = (el, who, addr, down = 0) => {
      const [, outfit, n] = /^c-(.+)-(\d+)$/.exec(who) ?? [];
      const hat = hatOf(deco.hats, HATS_FIT[outfit]?.[n] ?? 0, hashOf(addr) >>> 4);
      if (!hat) return el;
      const [w, h] = SIZE[`f-hat-${hat}`];
      return el.child(image(this.pic(`f-hat-${hat}`)).absolute().left(0).top(down * S).w(w * S).h(h * S));
    };
    // The rain cloud over whoever's model gave an error, away from their desk.
    const clouded = (el) => {
      const [w, h] = SIZE["rain-cloud"];
      return el.child(image(this.pic("rain-cloud")).absolute().left(4 * S).top(-15 * S).w(w * S).h(h * S));
    };
    const person = (a, name, pos, dur, rel = false) => {
      const [w, h] = SIZE[name];
      const [ox, oy] = rel ? [0, 0] : [this.ox, this.oy];
      // In the pod the position is the window's, not the scene's: another id, so
      // nobody glides between the two kinds of position.
      const el = div().id(`${rel ? "pod" : "p"}-${a.address}`).absolute().left(ox + pos.x * S).top(oy + pos.y * S).w(w * S).h(h * S)
        .transition("left", { duration: dur, easing: "linear" }).transition("top", { duration: dur, easing: "linear" })
        .cursor_pointer().tooltip(`${a.space_name} · ${a.title || a.app || "agent"} · ${troubles.error(a) ? troubles.error(a).message : a.task ? `waiting on: ${a.task}` : waiting(a) ? "waiting on a shell" : a.status}`)
        .on_click(() => openTab(a))
        .child(this.figure(name));
      if (rel) return el;
      const trip = this.trip[a.address];
      const away = trip ? trip.to === "couch" : this.spot[a.address] === "couch";
      if (away && troubles.error(a)) clouded(el);
      return hatted(el, look[a.address], a.address, name.endsWith("-slump") ? 9 : name.endsWith("-trudge") ? 1 : 0);
    };
    const preload = new Set(["laptop-on", "laptop-off", "monitor-on", "monitor-off", "bubble-alert", "bubble-done", "zzz", "janitor-walk", "janitor-idle", "trash-bag",
      "rack", "rack-busy", "git-gray", "git-green", "git-amber", "git-blue", "git-red-blink",
      ...(binW ? ["bin-0", "bin-1", "bin-2", "bin-3"] : []),
      ...(deco.janitor?.carries ? [deco.janitor.carries] : []), ...(deco.janitor?.wears ? [`f-hat-${deco.janitor.wears}`] : []),
      ...(this.sky ? Array.from({ length: BURST_COLORS * 4 }, (_, k) => `f-burst-${1 + (k >> 2)}-${k % 4}`) : [])]);
    for (const a of list) {
      const who = look[a.address];
      if (!who || !deskOf[a.address]) continue;
      // Only the poses they can switch to next (each loaded picture costs memory):
      // at a desk, any desk pose and the way out; on the couch, the way back.
      const remote = deskOf[a.address].room.remote;
      const headed = this.trip[a.address]?.to === "couch" ? ["chat", "sleep", "sip", "munch", "play"] : [];
      // On a break they may go to another station any time: all its poses too.
      const next = remote ? ["idle", "wave", "cheer", "wait", "walk", "run"] : this.spot[a.address] === "couch" && !this.trip[a.address]
        ? ["walk", "run", "idle", "chat", "sleep", "sip", "munch", "play"]
        : ["idle", "wave", "cheer", "wait", "walk", "run", ...headed];
      for (const anim of next) preload.add(`${who}-${anim}`);
      // Only OpenCode tells of errors (and the demo).
      const wet = Boolean(troubles.error(a));
      if (wet || (a.app === "opencode" && this.spot[a.address] !== "couch")) {
        for (const anim of ["slump", "shock", "scratch", "trudge"]) preload.add(`${who}-${anim}`);
        for (const name of ["battery-empty", "smoke", "sparks", "bubble-puzzled", "rain-cloud"]) preload.add(name);
      }
      const trip = this.trip[a.address];
      const tip = `${a.space_name} · ${a.title || a.app || "agent"}`;
      const machine = deskOf[a.address].room.space.machine ?? null;
      this.lastSeen[a.address] = { who, tip, machine, wet, door: doorOf(machine), pos: trip ? trip.target
        : this.spot[a.address] === "couch" ? seatAt(this.seat[a.address] ?? 0) : deskAt(a.address) };
      if (trip) {
        walkers.push(person(a, `${who}-${wet && trip.to === "couch" ? "trudge" : trip.run ? "run" : "walk"}`, trip.target, trip.dur));
      } else if (this.spot[a.address] === "couch") {
        const slot = slotOf(this.seat[a.address] ?? 0);
        const at = { x: slot.x, y: slot.y };
        const kind = slot.st.kind;
        const doing = kind === "coffee" ? "sip" : kind === "snack" ? "munch" : kind === "games" ? "play"
          : kind === "sofa" && onSofa[slot.st.x] > 1 ? "chat" : "sleep";
        if (kind === "pod") {
          // In the pod only the face shows, through its window.
          const [wx, wy, ww, wh] = POD_WINDOW;
          const px = slot.st.x + 3 + wx, py = POD_TOP + wy;
          onCouch.push(this.box(px, py, ww, wh).overflow_hidden().child(
            person(a, `${who}-sleep`, { x: at.x - px, y: at.y - py }, 1, true)));
          couchFront.push(wet ? this.img("rain-cloud", px - 2, POD_TOP - 14) : this.bobbing("zzz", slot.st.x + 34, POD_TOP - 15, 3, 2400));
        } else {
          onCouch.push(person(a, `${who}-${doing}`, at, 1));
          if (doing === "sleep" && !wet) couchFront.push(this.bobbing("zzz", at.x + 14, 0, 3, 2400));
        }
        const room = deskOf[a.address].room;
        over.push(this.box(at.x + 1, 48, SEAT_W - 1, 5).flex().items_center().child(
          div().max_w((SEAT_W - 1) * S).px(1.5 * S).rounded(2 * S).bg(room.color).border_1().border_color(OUTLINE)
            .text_size(Math.max(9, textSize - 2)).text_color("#ffffff").whitespace_nowrap().truncate()
            .tooltip(room.space.name).child(room.space.name)));
      } else {
        const pose = a.status === "blocked" ? "wave" : troubles.pose(a, now) ?? (a.status === "done" ? "cheer" : waiting(a) ? "wait" : "idle");
        // The head on the desk is in front of it, everyone else behind.
        (pose === "slump" ? desks : seated).push(person(a, `${who}-${pose}`, deskAt(a.address), 1));
      }
    }

    // Those walking out, fading at the door.
    for (const [k, g] of Object.entries(this.ghosts)) {
      const name = `${g.who}-${g.wet ? "trudge" : g.run ? "run" : "walk"}`;
      if (!SIZE[name]) continue;
      preload.add(name);
      const [w, h] = SIZE[name];
      walkers.push((g.wet ? clouded : (el) => el)(hatted(div().id(`p-${k}`).absolute().left(this.ox + g.target.x * S).top(this.oy + g.target.y * S).w(w * S).h(h * S)
        .opacity(g.fade ? 0 : 1)
        .transition("left", { duration: g.dur, easing: "linear" }).transition("top", { duration: g.dur, easing: "linear" })
        .transition("opacity", { duration: 400 }).tooltip(`${g.tip} · left`).child(this.figure(name)), g.who, k, g.wet ? 1 : 0)));
    }

    // Pictures are read the first time they're drawn: keep everyone's poses drawn,
    // tiny and nearly invisible, so nobody blinks out when they change pose.
    const warm = div().absolute().left(0).top(0).w(1).h(1).overflow_hidden().opacity(0.01)
      .children([...preload].filter((n) => SIZE[n]).map((n) => image(this.pic(n)).w(1).h(1)));

    // Evening: the lamps are on, so only a faint blue veil, under the lamplight and the labels.
    const shade = dark > 0 ? [div().absolute().left(0).top(0).size_full()
      .bg(`#141838${Math.round(dark * 0.1 * 255).toString(16).padStart(2, "0")}`)] : [];

    this.started = true;
    return div().id("office-rooms").size_full().relative().overflow_hidden().bg("#ece6da")
      .on_size_change((size, cx) => { this.size = size; cx.notify(); })
      .children([warm, ...back, ...chairs, ...seated, ...desks, ...couchBack, ...onCouch, ...couchFront, ...veils, ...shade, ...glows, ...over, ...walkers, ...top]);
  }
}
