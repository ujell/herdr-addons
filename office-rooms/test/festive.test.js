// What hangs where: that every picture exists, and that it follows the light, the weather
// and the room there is.
import { test } from "node:test";
import { strict as assert } from "node:assert";
import { existsSync } from "node:fs";
import { FESTIVE_LIVE, HATS_FIT, OUTFITS, PEOPLE_PER_OUTFIT, SCALES, SIZE, STRIPS } from "../assets.js";
import { OCCASIONS, day, decorations, lookAt } from "../calendar.js";
import { dress, fit, hatOf, inSeason, light, row, shines } from "../festive.js";

const today = day(2026, 12, 23);
const at = (y, m, d, opts) => decorations(day(y, m, d), opts);
const show = (id, how) => { const l = lookAt(id, today); return dress(decorations(l.n, { only: l.only }), how); };

test("every picture of every day exists, in any light and weather", () => {
  const seen = new Set();
  const days = [...OCCASIONS.map(([id]) => id), "birthday", "friday", "spring", "summer", "autumn", "winter"]
    .map((id) => { const l = lookAt(id, today); return decorations(l.n, { only: l.only }); });
  for (let n = day(2026, 11, 20); n < day(2027, 1, 5); n++) days.push(decorations(n), decorations(n, { off: ["christmas", "hanukkah"] }));
  for (let y = 2027; y < 2039; y++) days.push(decorations(lookAt("lunar-new-year", day(y, 6, 1)).n, { only: "lunar-new-year" }));
  for (const d of days) for (const dark of [0, 0.5, 1]) for (const weather of ["clear", "rain", "snow"]) {
    const o = dress(d, { dark, weather }), wet = weather !== "clear";
    const names = [o.garland, ...(o.pictures ?? []), o.door, ...o.wall.map(([w]) => w), ...o.corner, ...(o.desk ?? []), o.floor, o.petals, o.grassPic,
      o.janitor?.carries, ...o.hats.map((h) => `f-hat-${h}`), ...[...o.once, ...o.many, o.line].filter(Boolean).map((n) => light(n, { dark, wet }).pic),
      ...["tree", "tree-big", "fence", "doghouse", "doghouse-dog", ...o.flowers].map((k) => inSeason(k, o))].filter(Boolean);
    for (const n of names) { assert.ok(SIZE[n], `${d.id} ${n}`); seen.add(n); }
  }
  for (const n of seen) for (const k of SCALES) {
    const file = new URL(`../assets/${n}@${k}x.${FESTIVE_LIVE.includes(n) || n === "rabbit" ? "webp" : "png"}`, import.meta.url);
    assert.ok(existsSync(file), file.pathname);
  }
  // And none is drawn for nothing (the rest are named in main.js).
  const elsewhere = /^f-(bulbs-off|burst-|moon|rainbow|rangoli|bat|glow|web-|diya|table-wreath-0)/;
  for (const n of Object.keys(SIZE)) if (n.startsWith("f-") && !elsewhere.test(n)) assert.ok(seen.has(n), `${n} is never used`);
});

test("a desk thing has the room the flowers have", () => {
  for (const [id] of OCCASIONS) for (const n of show(id).desk ?? []) assert.ok(n === null || SIZE[n][0] <= 9, n);
});

test("Christmas: gifts and the sack until the 24th, hats until the 26th, no snow without snow", () => {
  const eve = dress(at(2026, 12, 24)), day2 = dress(at(2026, 12, 26)), late = dress(at(2026, 12, 28));
  assert.deepEqual(eve.corner, ["f-tree-gifts", "f-table-wreath-4"]);
  assert.equal(eve.janitor.carries, "f-sack");
  assert.deepEqual([day2.corner, day2.hats, day2.janitor], [["f-tree"], ["santa"], { carries: null, wears: "santa" }]);
  assert.deepEqual([late.corner, late.hats, late.garland, late.janitor], [["f-tree"], [], "f-bulbs", undefined]);
  assert.ok(!eve.once.includes("f-snowman") && !eve.snow && eve.grassPic === "grass-path-winter");
  const white = dress(at(2026, 12, 24), { weather: "snow" });
  assert.ok(white.once.includes("f-snowman") && white.grassPic === "grass-path-snow");
  const after = dress(at(2027, 1, 3));
  assert.deepEqual([after.garland, after.corner, after.hats], [null, [], []]);
});

test("Ramadan stays indoors", () => {
  const plain = dress({ ...at(2027, 2, 20, { only: "ramadan" }), id: null }), o = show("ramadan");
  assert.deepEqual([o.once, o.many, o.line, o.fence], [plain.once, plain.many, undefined, undefined]);
});

test("fireworks only after dark, and only a few days have them", () => {
  assert.equal(show("new-year", { dark: 0.5 }).fireworks, null);
  assert.equal(show("new-year", { dark: 1, weather: "storm" }).fireworks, "few");
  assert.deepEqual(OCCASIONS.map(([id]) => id).filter((id) => show(id, { dark: 1 }).fireworks === "one"),
    ["lunar-new-year", "turkish-republic-day", "diwali"]);
});

test("lamps go out in the wet, fires don't", () => {
  assert.deepEqual(light("f-diya", { dark: 1, wet: false }), { pic: "f-diya", glow: true });
  assert.deepEqual(light("f-diya", { dark: 1, wet: true }), { pic: "f-diya-off", glow: false });
  assert.deepEqual(light("f-pumpkin", { dark: 0, wet: false }), { pic: "f-pumpkin-off", glow: false });
  assert.deepEqual(light("f-fire", { dark: 1, wet: true }), { pic: "f-fire", glow: true });
  assert.deepEqual(light("f-pumpkin-whole", { dark: 1, wet: false }), { pic: "f-pumpkin-whole", glow: false });
});

test("only what has lights of its own shines in a dark waiting room", () => {
  for (const n of ["f-tree", "f-tree-gifts", "f-bulbs", "f-table-wreath-4", "f-table-hanukkah-8", "f-table-cake"]) assert.ok(SIZE[n] && shines(n), n);
  for (const n of ["f-table-wreath-0", "f-bunting-sweet", "f-advent-calendar", "f-egg-tree"]) assert.ok(SIZE[n] && !shines(n), n);
});

test("without seasons and festive days the office is as it always was", () => {
  const o = dress(at(2027, 1, 20, { off: ["seasons"] }), { weather: "snow" });
  assert.deepEqual([o.grassPic, o.garland, o.desk, o.once, o.many, o.petals, o.snow], ["grass-path", null, null, [], [], null, false]);
  assert.equal(o.flowers.length, 10);
  assert.deepEqual(["tree", "fence", "bush-pink"].map((k) => inSeason(k, o)), ["tree", "fence", "bush-pink"]);
});

test("trees keep their size through the year, so birds keep their places", () => {
  for (const t of ["tree", "tree-big"]) for (const s of ["spring", "autumn", "winter", "snow"]) assert.deepEqual(SIZE[`${t}-${s}`], SIZE[t], `${t}-${s}`);
  for (const k of ["doghouse", "doghouse-dog", "fence"]) assert.deepEqual(SIZE[`${k}-snow`], SIZE[k]);
});

test("things stand side by side, and the least important stay away when there's no room", () => {
  const size = { a: [27, 1], b: [18, 1], c: [29, 1] };
  const all = fit(["a", "b", "c"], size, 100, 200);
  assert.deepEqual(all.map((o) => o.name), ["a", "b", "c"]);
  assert.deepEqual(fit(["a", "b", "c"], size, 100, 150).map((o) => o.name), ["a", "b"]);
  assert.deepEqual(fit(["a", "b"], size, 100, 110), []);
  assert.deepEqual(fit([], size, 0, 100), []);
  all.forEach((o, i) => assert.ok(o.x >= 100 && o.x + size[o.name][0] <= (all[i + 1]?.x ?? 200)));
});

test("the garden's front fills up without overlaps", () => {
  const size = { big: [34, 60], egg: [6, 8], pot: [11, 9] };
  for (let w = 20; w < 700; w += 13) {
    const out = row(["big", "pot"], ["egg"], size, 10, 10 + w);
    out.forEach((o, i) => assert.ok(o.x >= 10 && o.x + size[o.name][0] <= (out[i + 1]?.x ?? 10 + w), `${w}`));
    if (w >= 80) assert.deepEqual(out.filter((o) => o.name !== "egg").map((o) => o.name), ["big", "pot"]);
    assert.ok(out.filter((o) => o.name === "egg").length <= 12);
  }
  assert.deepEqual(row([], [], size, 0, 100), []);
});

test("hats go to those they fit, and in each outfit to someone", () => {
  for (const o of OUTFITS) {
    assert.equal(HATS_FIT[o].length, PEOPLE_PER_OUTFIT);
    assert.ok(HATS_FIT[o].some((f) => hatOf(["santa"], f, 0)), o);
  }
  assert.deepEqual([0, 1, 2, 3].map((f) => hatOf(["santa"], f, 5)), [null, "santa", null, "santa"]);
  assert.deepEqual([0, 1, 2, 3].map((f) => hatOf(["jester", "party"], f, 1)), [null, "jester", "party", "party"]);
  assert.equal(hatOf([], 3, 1), null);
});

test("what moves on its own is a strip", () => assert.ok(STRIPS["black-cat-walk-r"] && STRIPS["black-cat-walk-l"]));
