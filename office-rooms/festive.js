// What each season and festive day puts where, by the names of its pictures (drawn in
// tools/festive.py), and how it fits in the room there is. main.js draws it. No imports
// from "herdr" here: test/ runs this file with node.
//
// garland   a tile along the rooms' walls, which take their pictures down for it
// pictures  instead of the rooms' own; webs: in their corners
// door      on the halls' doors
// wall      on the waiting room's wall, a name or [name, y]
// corner    on the waiting room's floor, the most important first
// desk      where a desk's flowers go (null: as always)
// floor     a tile over the corridor; diyas and rangoli: lamps and a picture on it
// hats      who can wear a hat gets one of these
// once/many in the garden, each once, or again and again as far as there's room
// line      a tile across the garden, above the fence; fence: lights along it
// janitor   what the janitor carries, and wears
const HANG = {
  "new-year": { garland: "f-bunting-new-year", floor: "f-confetti", corner: ["f-balloons-gold"], hats: ["party"], fireworks: "few" },
  carnival: { garland: "f-streamers", floor: "f-confetti-sweets", corner: ["f-table-berliner"], hats: ["jester", "party"] },
  "lunar-new-year": {
    pictures: ["f-lantern-red"], door: "f-knot", desk: ["f-desk-envelope"], line: "f-lanterns", fireworks: "one",
  },
  ramadan: { pictures: ["f-lantern-night"], wall: ["f-lantern-night", ["f-lantern-night", -4], "f-lantern-night"], corner: ["f-table-pide"], janitor: { carries: "f-drum" } },
  "valentines-day": { garland: "f-hearts", door: "f-heart", corner: ["f-balloons-love"], desk: ["f-desk-rose", "f-desk-letter"] },
  "sugar-feast": { garland: "f-bunting-sweet", corner: ["f-table-sweets"], desk: ["f-desk-tea"] },
  "st-patricks-day": { garland: "f-bunting-ireland", door: "f-clover", hats: ["clover"], once: ["f-gold-pot"], many: ["f-clover"], rainbow: true },
  nowruz: { corner: ["f-table-nowruz"], once: ["f-fire"] },
  holi: { pictures: ["f-splash-1", "f-splash-2", "f-splash-3"], wall: ["f-splash-3", ["f-splash-1", 4]], corner: ["f-powders"], floor: "f-floor-powder" },
  easter: { corner: ["f-egg-tree"], once: ["f-rabbit-basket"], many: ["f-egg-1", "f-egg-2", "f-egg-3", "f-egg-4", "f-egg-5"], rabbit: true },
  "cherry-blossom": { desk: ["vase-pink"], once: ["f-picnic"], line: "f-lanterns-orange", petals: "f-petals-many" },
  "1-may": { corner: ["f-table-may-punch"], desk: ["f-desk-carnation"], once: ["f-maibaum"] },
  hidrellez: { door: "f-eye-beads", desk: ["vase-pink"], once: ["f-wish-bush", "f-fire"] },
  "feast-of-sacrifice": { door: "f-eye-beads", corner: ["f-table-baklava"], desk: ["f-desk-tea"], once: ["f-ram"] },
  pride: { garland: "f-bunting-rainbow", door: "f-heart", desk: ["f-desk-rainbow"], once: ["f-pole-rainbow"] },
  midsummer: { garland: "f-greens", hats: ["crown"], once: ["f-maypole"], many: ["daisies"] },
  "mid-autumn-festival": { corner: ["f-table-mooncakes"], once: ["rabbit"], line: "f-lanterns", fullMoon: true, rabbit: true },
  oktoberfest: { garland: "f-bunting-bavaria", door: "f-ginger-heart", wall: ["f-pretzel", ["f-pretzel", 5]], corner: ["f-table-stein"], hats: ["tyrol"] },
  "german-unity": { garland: "f-bunting-germany", wall: ["f-gate"], desk: ["f-desk-germany"], once: ["f-pole-germany"] },
  halloween: { webs: true, wall: ["f-ghost"], corner: ["f-pumpkin"], hats: ["witch"], many: ["f-pumpkin"], bats: true, blackCat: true },
  "turkish-republic-day": { garland: "f-bulbs-tr", door: "f-flag-tr", once: ["f-pole-tr"], many: ["f-stick-6", "f-stick-7"], fireworks: "one" },
  diwali: { garland: "f-marigolds", diyas: true, rangoli: true, many: ["f-diya"], fireworks: "one" },
  "dia-de-muertos": { garland: "f-papel", corner: ["f-ofrenda"], hats: ["marigold"] },
  "st-martins-day": { corner: ["f-table-weckmann"], many: ["f-stick-1", "f-stick-2", "f-stick-3", "f-stick-4", "f-stick-5"] },
  thanksgiving: { corner: ["f-table-pies", "f-pumpkin-whole"], once: ["f-turkey"], many: ["f-leaf-pile-1", "f-leaf-pile-2"] },
  advent: { wall: ["f-advent-calendar"], corner: ["f-table-wreath"] },
  hanukkah: { garland: "f-bunting-hanukkah", corner: ["f-table-hanukkah"], desk: ["f-desk-dreidel"] },
  christmas: { garland: "f-bulbs", door: "f-wreath", corner: ["f-tree"], fence: true },
  birthday: { garland: "f-bunting-sweet", corner: ["f-table-cake", "f-balloons-party"], hats: ["party"] },
};

// Indoors a season shows only while no festive day does; its garden always.
const SEASON = {
  spring: { desk: ["vase-pink", "vase-yellow", "vase-blue"], petals: "f-petals" },
  summer: { desk: ["f-desk-fan", null], once: ["f-pool"] },
  autumn: { corner: ["f-umbrellas", "f-pumpkin-whole"], once: ["f-squirrel"], many: ["f-leaf-pile-1", "f-mushroom", "f-leaf-pile-2"], petals: "f-leaves" },
  winter: { desk: ["f-desk-mug", null], wall: [["f-radiator", 19]], once: ["f-feeder"] },
};
const FLOWERS = ["bush", "bush-pink", "bush-yellow", "pot-flowers", "tulips-red", "tulips-yellow", "tulips-purple", "tulips-pink", "sunflower", "daisies"];
const GROWS = {
  spring: ["bush", "bush-pink", "tulips-red", "tulips-yellow", "tulips-purple", "tulips-pink", "daisies"],
  summer: ["bush", "bush-pink", "bush-yellow", "pot-flowers", "sunflower", "daisies"],
  autumn: ["bush-autumn", "bush", "bush-autumn"],
  winter: ["bush-winter"],
};
const GRASS = { spring: "#9bd07e", summer: "#8fc47a", autumn: "#b0b268", winter: "#a3b890", snow: "#f4f8fc" };

// Everything to draw for a day (from calendar.js's decorations) in this light and weather.
// dark: 0 to 1. Snow lies only while it snows; without a location there's none.
export function dress(today, { dark = 0, weather = "clear" } = {}) {
  const { id, season } = today;
  const own = HANG[id] ?? {}, time = SEASON[season] ?? {};
  const inside = id ? own : time;
  const snow = Boolean(season) && weather === "snow";
  const out = {
    ...own, id, season, snow,
    garland: own.garland ?? null, pictures: own.pictures ?? null, door: own.door ?? null, hats: own.hats ?? [],
    desk: inside.desk ?? null, wall: (inside.wall ?? []).map((w) => (Array.isArray(w) ? w : [w, null])), corner: [...(inside.corner ?? [])],
    once: [...(own.once ?? []), ...(snow ? [] : time.once ?? [])],
    many: own.many ?? (snow ? [] : time.many ?? []), most: own.many ? 12 : 3,
    petals: own.petals ?? time.petals ?? null,
    grass: GRASS[snow ? "snow" : season] ?? GRASS.summer,
    grassPic: snow ? "grass-path-snow" : season && season !== "summer" ? `grass-path-${season}` : "grass-path",
    flowers: GROWS[season] ?? FLOWERS,
    fireworks: dark >= 0.75 ? own.fireworks ?? null : null,
    rainbow: Boolean(own.rainbow) && dark < 0.3,
    bats: Boolean(own.bats) && dark >= 0.4,
  };
  if (id === "christmas") {
    if (today.gifts) out.corner = ["f-tree-gifts"];
    if (today.hats) {
      out.hats = ["santa"];
      out.janitor = { carries: today.gifts ? "f-sack" : null, wears: "santa" };
    }
    if (today.candles) {
      out.corner.push("f-table-wreath");
      out.wall.push(["f-advent-calendar", null]);
    }
    if (snow) out.once.unshift("f-snowman");
  }
  // The pictures that count: candles lit, the year's animal.
  out.corner = out.corner.map((c) => (c === "f-table-wreath" || c === "f-table-hanukkah" ? `${c}-${today.candles}` : c));
  if (id === "lunar-new-year") out.wall.push([`f-scroll-${today.animal}`, null]);
  // Pizza next to whatever comes first.
  if (today.pizza) out.corner.splice(1, 0, "f-table-pizza", "f-pizza-boxes");
  return out;
}

// How a garden thing looks in this season: trees change, and snow lies on everything.
export function inSeason(kind, { season, snow }) {
  if (kind.startsWith("tree")) return season && season !== "summer" ? `${kind}-${snow && season === "winter" ? "snow" : season}` : kind;
  if (snow) return ["fence", "doghouse", "doghouse-dog"].includes(kind) ? `${kind}-snow` : "bush-snow";
  return kind;
}

// Lamps and paper lanterns are lit after dark, but not in rain or snow; open fires always
// burn. Returns { pic, glow }: glow, it shines over the night.
const LAMPS = /^f-(pumpkin|diya|stick-\d|lanterns|lanterns-orange)$/;
export function light(name, { dark, wet }) {
  if (name === "f-fire") return { pic: name, glow: dark >= 0.4 };
  if (!LAMPS.test(name)) return { pic: name, glow: false };
  const lit = dark >= 0.4 && !wet;
  return { pic: lit ? name : `${name}-off`, glow: lit };
}

// Indoor decorations with lights or candles of their own: they stay on when the waiting
// room's lights are off.
const SHINES = /^f-(bulbs|bulbs-tr|tree|tree-gifts|lantern-night|table-wreath-[1-4]|table-hanukkah-\d|table-cake|ofrenda)$/;
export const shines = (name) => SHINES.test(name);

// The hat someone wears, of the day's: `fits` is their entry in HATS_FIT (1: whole hats, 2:
// small ones, 3: both), `n` any number of theirs, so they keep it.
const SMALL = ["party", "crown", "marigold"];
export function hatOf(hats, fits, n) {
  const mine = hats.filter((h) => fits & (SMALL.includes(h) ? 2 : 1));
  return mine.length ? mine[n % mine.length] : null;
}

// Things side by side from x0 to x1, spread evenly: as many of the names, the first ones
// first, as fit with `gap` between. Returns [{ name, x }].
export function fit(names, size, x0, x1, gap = 3) {
  const kept = [];
  let used = 0;
  for (const name of names) {
    const w = size[name][0] + (kept.length ? gap : 0);
    if (used + w > x1 - x0) continue;
    kept.push(name);
    used += w;
  }
  const spare = Math.min(12, (x1 - x0 - used) / (kept.length + 1));
  let x = x0 + spare;
  return kept.map((name) => {
    const at = { name, x: Math.round(x) };
    x += size[name][0] + gap + spare;
    return at;
  });
}

// The garden's front, from x0 to x1: each of `once` that fits, spread among as many of
// `many` as there's room for, at most `most`. Returns [{ name, x }].
export function row(once, many, size, x0, x1, { gap = 12, most = 12 } = {}) {
  const width = x1 - x0;
  let used = 0;
  const take = (name) => {
    const w = size[name][0] + gap;
    if (used + w > width) return false;
    used += w;
    return true;
  };
  const first = once.filter(take);
  const rest = [];
  for (let k = 0; many.length && k < most && take(many[k % many.length]); k++) rest.push(many[k % many.length]);
  const all = [...rest];
  first.forEach((name, i) => all.splice(Math.round(((i + 0.5) * rest.length) / first.length) + i, 0, name));
  const spare = (width - used) / Math.max(1, all.length);
  let x = x0 + (spare + gap) / 2;
  return all.map((name) => {
    const at = { name, x: Math.round(x) };
    x += size[name][0] + gap + spare;
    return at;
  });
}
