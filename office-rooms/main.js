// Office rooms: every space with agents is a room with a desk per agent, in the
// space's color. Working agents sit at their desk; blocked ones wave with a "!";
// done ones show a check. Idle agents get up, walk along the corridor at the
// front and doze in the waiting room on the right, until they have work again.
// Spaces without agents are listed on the waiting room's whiteboard. Spaces on
// other machines follow in an annex. An agent's clothes say which model it runs.
// Hover anyone to see what they're on; click them to go to their terminal.
import { View, div, image } from "gpui-kit";
import { agents, spaces, shared, run, props } from "herdr";
import { SIZE, PEOPLE_PER_OUTFIT } from "./assets.js";

// The scene, in art pixels (u). It is drawn at S px per u, 2 or 3.
const WALL_H = 34;        // the wall, rows 0..33
const ROOM_FLOOR = 50;    // rooms' floor rows 34..49, the corridor below
const SCENE_H = 66;
const DESK_TOP = 35;
const SEAT_Y = 11;        // a person's top at a desk
const SIT_Y = 16;         // on the couch
const CORRIDOR_Y = 37;    // walking in the corridor
const COUCH_TOP = 28;
const SLOT = 38;          // one desk
const ROOM_PAD = 12;
const DIVIDER = 3;
const ANNEX = 6;          // the thicker wall before another machine's rooms
const SEAT_W = 22;
const BOARD_W = 54;
const SPEED = 5 / 120;    // walking, u per ms
const TRIP_MS = 3000;     // no trip takes longer: farther ones go faster,
const RUN_FROM = 1.6;     // and from this many times walking speed, they run
const PERSON = [26, 28];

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
  run("pane.focus", { pane: a.pane });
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

function outfitOf(a) {
  const model = a.app === "claude-code" ? "claude" : String((shared(MODELS) ?? {})[a.address] ?? "");
  const own = props()?.outfits;
  if (own && typeof own === "object") {
    for (const [part, outfit] of Object.entries(own)) {
      if (part && model.toLowerCase().includes(part.toLowerCase()) && SIZE[`c-${outfit}-0-idle`]) return outfit;
    }
  }
  for (const [re, outfit] of MODEL_OUTFITS) if (re.test(model)) return outfit;
  return "plain";
}

function spaceColor(s) {
  const stored = shared("space.colors") ?? {};
  const key = stored[s.id] ?? (s.machine ? stored[`${s.machine}/${s.id}`] : undefined);
  return MARK[key] ?? MARK[MARK_KEYS[hashOf(s.id) % MARK_KEYS.length]];
}

export default class OfficeRooms extends View {
  init(_props, cx) {
    this.size = { width: 1200, height: 220 };
    this.spot = {};   // address -> "desk" | "couch", where they settled
    this.trip = {};   // address -> { to, pts, i, from, target, dur }
    this.seat = {};   // address -> couch seat index
    this.started = false;
  }

  // Pictures are 4x or 6x: one art pixel is S logical px, 2S physical on a 2x display.
  pic(name) {
    const live = name.startsWith("c-") || name === "laptop-on";
    return `mods/office-rooms/assets/${name}@${this.S * 2}x.${live ? "webp" : "png"}`;
  }

  img(name, xu, yu) {
    const [w, h] = SIZE[name];
    return image(this.pic(name)).absolute().left(this.ox + xu * this.S).top(this.oy + yu * this.S).w(w * this.S).h(h * this.S);
  }

  // A rectangle in art pixels.
  box(xu, yu, wu, hu) {
    const S = this.S;
    return div().absolute().left(this.ox + xu * S).top(this.oy + yu * S).w(wu * S).h(hu * S);
  }

  // Rooms for spaces with agents (this machine first, then each other machine),
  // the waiting room, and the spaces without agents for the whiteboard.
  plan() {
    const list = agents();
    const bySpace = new Map();
    for (const a of list) {
      if (!bySpace.has(a.space)) bySpace.set(a.space, []);
      bySpace.get(a.space).push(a);
    }
    const all = spaces();
    const ordered = [...all.filter((s) => !s.machine), ...all.filter((s) => s.machine)];
    const rooms = [], free = [];
    for (const s of ordered) {
      const here = bySpace.get(s.id);
      if (here?.length) rooms.push({ space: s, agents: here, color: spaceColor(s) });
      else free.push(s);
    }
    return { list, rooms, free };
  }

  // Where everything goes, in u, for a given number of couch seats.
  layout(rooms, seats) {
    let x = 0;
    let machine = null;
    const placed = [];
    for (const r of rooms) {
      if ((r.space.machine ?? null) !== machine) {
        if (placed.length) x += ANNEX - DIVIDER; // a thicker wall before another machine
        machine = r.space.machine ?? null;
      }
      const w = ROOM_PAD + r.agents.length * SLOT;
      placed.push({ ...r, x, w, annex: Boolean(r.space.machine) && placed.every((p) => p.space.machine !== r.space.machine) });
      x += w + DIVIDER;
    }
    const couches = Math.max(1, Math.ceil(seats / 2));
    const couchW = SIZE.couch[0];
    const waitX = x;
    // Room for the couches and the whiteboard (at least 170 px, so 85 u at 2 px).
    const waitMin = 6 + couches * (couchW + 4) + 85 + 12;
    return { placed, waitX, waitMin, couches, couchW };
  }

  // Lowest free couch seat for everyone headed there; freed once they're back at a desk.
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
    return Math.max(2, ...Object.values(this.seat).map((i) => i + 1));
  }

  // A walk from where they are to where they should be, along the corridor.
  startTrip(addr, to, deskAt, couchAt, cx) {
    const pts = to === "couch"
      ? [{ x: deskAt.x, y: CORRIDOR_Y }, { x: couchAt.x, y: CORRIDOR_Y }, { x: couchAt.x, y: SIT_Y + 4 }, couchAt]
      : [{ x: couchAt.x, y: CORRIDOR_Y }, { x: deskAt.x, y: CORRIDOR_Y }, deskAt];
    const from = to === "couch" ? deskAt : couchAt;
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

  render(cx) {
    const { width: W, height: H } = this.size;
    const { list, rooms, free } = this.plan();
    const seatCount = this.seats(list);
    const lay = this.layout(rooms, seatCount);
    const needU = lay.waitX + lay.waitMin;
    this.S = needU * 3 <= W && SCENE_H * 3 <= H ? 3 : 2;
    const S = this.S;
    this.ox = 0;
    this.oy = Math.max(0, H - SCENE_H * S);
    const widthU = Math.max(needU, Math.ceil(W / S));
    const waitW = widthU - lay.waitX;
    const textSize = S === 3 ? 12 : 10;

    // Desks and couch seats, in u.
    const deskOf = {};
    for (const r of lay.placed) {
      r.agents.forEach((a, i) => { deskOf[a.address] = { cx: r.x + 6 + i * SLOT + SLOT / 2, room: r, index: i }; });
    }
    const couchX = (k) => lay.waitX + 6 + k * (lay.couchW + 4);
    const seatAt = (i) => ({ x: couchX(Math.floor(i / 2)) + 3 + (i % 2) * SEAT_W, y: SIT_Y });
    const deskAt = (addr) => ({ x: deskOf[addr].cx - PERSON[0] / 2, y: SEAT_Y });

    // Who goes where: idle to the couch, everyone else to their desk.
    for (const a of list) {
      const want = a.status === "idle" ? "couch" : "desk";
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
    const live = new Set(list.map((a) => a.address));
    for (const k of Object.keys(this.spot)) if (!live.has(k)) { delete this.spot[k]; delete this.trip[k]; }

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

    const back = [], chairs = [], seated = [], desks = [], couchBack = [], onCouch = [], couchFront = [], over = [], walkers = [];

    // The floor: wood in the rooms, tiles in the corridor, across the whole strip.
    for (let x = 0; x < widthU; x += SIZE["floor-wood"][0]) back.push(this.img("floor-wood", x, WALL_H));
    for (let x = 0; x < widthU; x += SIZE["floor-corridor"][0]) back.push(this.img("floor-corridor", x, ROOM_FLOOR));
    back.push(this.box(0, ROOM_FLOOR, widthU, 0.34).bg("#b8a888"));

    const wall = (xu, wu, wallC, wainC, boardC) => {
      // The wall reaches the top of the block when it's taller than the scene.
      back.push(div().absolute().left(xu * S).top(0).w(wu * S).h(this.oy + (WALL_H - 8) * S).bg(wallC));
      back.push(this.box(xu, WALL_H - 8, wu, 6).bg(wainC));
      back.push(this.box(xu, WALL_H - 2, wu, 2).bg(boardC));
    };
    const plate = (xu, maxU, text, color, tip, onClick) => div().id(`plate-${xu}`).absolute().left(this.ox + xu * S).top(this.oy + 3 * S)
      .h(8 * S).max_w(maxU * S).flex().items_center().overflow_hidden().bg("#fff8ec").border_1().border_color(OUTLINE)
      .when(Boolean(tip), (el) => el.tooltip(tip))
      .when(Boolean(onClick), (el) => el.cursor_pointer().on_click(onClick))
      .children([
        div().flex_none().w(2 * S).h_full().bg(color),
        div().px(1.5 * S).text_size(textSize).font_semibold().text_color("#4a3a30").whitespace_nowrap().truncate().child(text),
      ]);

    for (const r of lay.placed) {
      wall(r.x, r.w, tint(r.color, 0.84), tint(r.color, 0.72), tint(r.color, 0.45));
      const name = r.space.name;
      over.push(plate(r.x + 4, r.w - 8, name, r.color, r.space.machine ? `${name} on ${r.space.machine}` : name,
        () => run("space.select", { id: r.space.id })));
      if (r.w >= 70) back.push(this.img("window", r.x + r.w - 30, 6));
      // The wall to the next room, down to the corridor; thicker before another machine.
      const thick = r.annex && r.x > 0;
      if (thick) back.push(this.box(r.x - ANNEX, 0, ANNEX, ROOM_FLOOR).bg("#8d7a62").border_1().border_color(OUTLINE));
      back.push(this.box(r.x + r.w, 0, DIVIDER, ROOM_FLOOR).bg("#d9c6a4").border_1().border_color(OUTLINE));
      if (this.oy > 0) back.push(div().absolute().left((r.x + r.w) * S).top(0).w(DIVIDER * S).h(this.oy).bg("#d9c6a4"));

      const chairName = `chair-${MARK_KEYS.find((k) => MARK[k] === r.color) ?? "plain"}`;
      r.agents.forEach((a) => {
        const d = deskOf[a.address];
        chairs.push(this.img(chairName, d.cx - 9, 21));
        // Clicking the desk opens the agent's tab (Herdr only clicks elements with an id).
        desks.push(this.box(d.cx - 17, DESK_TOP - 1, SIZE.desk[0], SIZE.desk[1]).id(`desk-${a.address}`)
          .cursor_pointer().tooltip(`${a.space_name} · ${a.tab_name || `tab ${a.tab_index}`}`)
          .on_click(() => openTab(a)).child(image(this.pic("desk")).size_full()));
        const here = this.spot[a.address] === "desk" && !this.trip[a.address];
        if (here) {
          desks.push(this.img(a.status === "working" ? "laptop-on" : "laptop-off", d.cx - 7, DESK_TOP - 4));
          if (a.status === "blocked") over.push(this.img("bubble-alert", d.cx + 6, 2).loop("top", { from: this.oy + 2 * S, to: this.oy + 1 * S, period: 700 }));
          if (a.status === "done") over.push(this.img("bubble-done", d.cx + 6, 2));
        }
      });
    }

    // The waiting room.
    wall(lay.waitX, waitW, "#e4efdc", "#d2e2c6", "#8a9a7a");
    over.push(plate(lay.waitX + 4, 40, "waiting room", "#8fb39a"));
    // The whiteboard: sized in screen px so its text stays readable at either scale,
    // as many lines as fit above the wainscot.
    const boardW = Math.max(BOARD_W * S, 170);
    const boardRight = (lay.waitX + waitW - 6) * S;
    // It hangs above the wainscot and grows upward, into the wall above the scene when
    // the block is taller, up to six names.
    const boardBottom = this.oy + (WALL_H - 9) * S;
    const boardTop = Math.max(4, boardBottom - (26 + Math.min(free.length || 1, 6) * 15));
    const boardH = boardBottom - boardTop;
    const lines = Math.max(1, Math.floor((boardH - 24) / 15));
    const shown = free.length > lines ? free.slice(0, lines - 1) : free;
    over.push(div().absolute().left(boardRight - boardW).top(boardTop).w(boardW).h(boardH)
      .bg("#fbfcfe").border_1().border_color("#9a9eaa").rounded(S)
      .flex().flex_col().px(8).py(4).overflow_hidden()
      .children([
        div().text_size(10).font_semibold().text_color("#7a7e8a").child("FREE SPACES"),
        ...shown.map((s) => div().id(`free-${s.id}`).text_size(11).text_color("#2c4688").whitespace_nowrap().truncate()
          .cursor_pointer().on_click(() => run("space.select", { id: s.id }))
          .tooltip(s.machine ? `${s.name} on ${s.machine}` : s.name).child(`– ${s.name}`)),
        ...(free.length > shown.length ? [div().text_size(10).text_color("#7a7e8a").child(`+${free.length - shown.length} more`)] : []),
        ...(free.length ? [] : [div().text_size(10).text_color("#9a9eaa").child("every space is busy")]),
      ]));
    for (let k = 0; k < lay.couches; k++) {
      couchBack.push(this.img("couch", couchX(k), COUCH_TOP));
      couchFront.push(this.img("couch-arms", couchX(k), COUCH_TOP));
    }
    back.push(this.img("plant", lay.waitX + waitW - 14, 37));

    // People.
    const person = (a, name, pos, dur) => {
      const [w, h] = SIZE[name];
      return div().id(`p-${a.address}`).absolute().left(this.ox + pos.x * S).top(this.oy + pos.y * S).w(w * S).h(h * S)
        .transition("left", { duration: dur, easing: "linear" }).transition("top", { duration: dur, easing: "linear" })
        .cursor_pointer().tooltip(`${a.space_name} · ${a.title || a.app || "agent"} · ${a.status}`)
        .on_click(() => openTab(a))
        .child(image(this.pic(name)).size_full());
    };
    const preload = new Set(["laptop-on", "laptop-off", "bubble-alert", "bubble-done", "zzz"]);
    for (const a of list) {
      const who = look[a.address];
      if (!who || !deskOf[a.address]) continue;
      for (const anim of ["idle", "wave", "cheer", "walk", "run", "sleep"]) preload.add(`${who}-${anim}`);
      const trip = this.trip[a.address];
      if (trip) {
        walkers.push(person(a, `${who}-${trip.run ? "run" : "walk"}`, trip.target, trip.dur));
      } else if (this.spot[a.address] === "couch") {
        const at = seatAt(this.seat[a.address] ?? 0);
        onCouch.push(person(a, `${who}-sleep`, at, 1));
        over.push(this.img("zzz", at.x + 19, 13).loop("top", { from: this.oy + 13 * S, to: this.oy + 10 * S, period: 1600 }));
        const room = deskOf[a.address].room;
        over.push(this.box(at.x + 1, 48, SEAT_W - 1, 5).flex().items_center().child(
          div().max_w((SEAT_W - 1) * S).px(1.5 * S).rounded(2 * S).bg(room.color).border_1().border_color(OUTLINE)
            .text_size(Math.max(9, textSize - 2)).text_color("#ffffff").whitespace_nowrap().truncate()
            .tooltip(room.space.name).child(room.space.name)));
      } else {
        seated.push(person(a, `${who}-${a.status === "blocked" ? "wave" : a.status === "done" ? "cheer" : "idle"}`, deskAt(a.address), 1));
      }
    }

    // Pictures are read the first time they're drawn: keep everyone's poses drawn,
    // tiny and nearly invisible, so nobody blinks out when they change pose.
    const warm = div().absolute().left(0).top(0).w(1).h(1).overflow_hidden().opacity(0.01)
      .children([...preload].filter((n) => SIZE[n]).map((n) => image(this.pic(n)).w(1).h(1)));

    this.started = true;
    return div().id("office-rooms").size_full().relative().overflow_hidden().bg("#ece6da")
      .on_size_change((size, cx) => { this.size = size; cx.notify(); })
      .children([warm, ...back, ...chairs, ...seated, ...desks, ...couchBack, ...onCouch, ...couchFront, ...over, ...walkers]);
  }
}
