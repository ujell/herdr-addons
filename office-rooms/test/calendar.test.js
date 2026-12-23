// The calculated dates against published ones, and against Node's own calendars.
import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { EXTRAS, OCCASIONS, chinese, day, decorations, easter, hanukkah, hijri, lookAt, occasions } from "../calendar.js";

const iso = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
const begins = (id, y) => occasions(y).filter((o) => o[0] === id).map((o) => iso(o[1])).join();

const KNOWN = {
  ramadan: ["2020-04-24", "2021-04-13", "2022-04-02", "2023-03-23", "2024-03-11", "2025-03-01", "2026-02-19", "2027-02-08"],
  "sugar-feast": ["2020-05-24", "2021-05-13", "2022-05-02", "2023-04-21", "2024-04-10", "2025-03-30", "2026-03-20", "2027-03-09"],
  "feast-of-sacrifice": ["2020-07-31", "2021-07-20", "2022-07-09", "2023-06-28", "2024-06-16", "2025-06-06", "2026-05-27", "2027-05-16"],
  "lunar-new-year": ["2020-01-25", "2021-02-12", "2022-02-01", "2023-01-22", "2024-02-10", "2025-01-29", "2026-02-17", "2027-02-06",
    "2028-01-26", "2029-02-13", "2030-02-03", "2031-01-23", "2032-02-11", "2033-01-31", "2034-02-19", "2035-02-08"],
  "mid-autumn-festival": ["2020-10-01", "2021-09-21", "2022-09-10", "2023-09-29", "2024-09-17", "2025-10-06", "2026-09-25", "2027-09-15",
    "2028-10-03", "2029-09-22", "2030-09-12"],
  diwali: ["2020-11-14", "2021-11-04", "2022-10-24", "2023-11-12", "2024-10-31", "2025-10-20", "2026-11-08", "2027-10-29", "2028-10-17",
    "2029-11-05", "2030-10-26"],
  holi: ["2020-03-10", "2021-03-29", "2022-03-18", "2023-03-08", "2024-03-25", "2025-03-14", "2026-03-04", "2027-03-22", "2028-03-11",
    "2029-03-01", "2030-03-20"],
  advent: ["2026-11-29", "2028-12-03", "2033-11-27"],
};

for (const [id, dates] of Object.entries(KNOWN)) {
  test(`${id} falls on its published dates`, () => {
    for (const want of dates) assert.equal(begins(id, Number(want.slice(0, 4))), want);
  });
}

test("Easter", () => {
  for (const want of ["2024-03-31", "2025-04-20", "2026-04-05", "2027-03-28", "2038-04-25"]) assert.equal(iso(easter(+want.slice(0, 4))), want);
});

const calendar = (name, month) => {
  const f = new Intl.DateTimeFormat(`en-u-ca-${name}`, { day: "numeric", month, timeZone: "UTC" });
  return (n) => Object.fromEntries(f.formatToParts(n * 864e5).map((p) => [p.type, p.value]));
};

test("Hanukkah agrees with the Hebrew calendar for fifty years", () => {
  const hebrew = calendar("hebrew", "long");
  for (let y = 2026; y <= 2075; y++) {
    const { month, day: d } = hebrew(hanukkah(y));
    assert.deepEqual([month, d], ["Kislev", "25"], String(y));
  }
});

test("far Islamic dates are within a day of Umm al-Qura's", () => {
  const umm = calendar("islamic-umalqura", "numeric");
  for (let y = 2026; y <= 2075; y++) {
    for (const n of hijri(y, 9)) assert.ok([-1, 0, 1].some((k) => umm(n + k).month === "9" && umm(n + k).day === "1"), iso(n));
  }
});

test("every year for a century has each occasion, of a sane length", () => {
  const ids = OCCASIONS.map(([id]) => id).sort();
  for (let y = 2026; y <= 2125; y++) {
    const list = occasions(y);
    // One of the Islamic ones may fall out of a year, or come twice, once in a generation.
    for (const [id, a, b] of list) assert.ok(b >= a && b - a <= 30, `${y} ${id}`);
    for (const id of ids) assert.ok(list.some((o) => o[0] === id), `${y} ${id}`);
    assert.ok(list.every(([id]) => ids.includes(id)));
    assert.ok(chinese(y, 1) >= day(y, 1, 20) && chinese(y, 1) <= day(y, 2, 21), String(y));
  }
});

const on = (y, m, d, opts) => decorations(day(y, m, d), opts);

test("Christmas goes away in steps and doesn't come back after New Year", () => {
  const see = ({ id, gifts, hats, candles, doors }) => [id, gifts, hats, candles, doors];
  assert.deepEqual(see(on(2026, 12, 14)), ["christmas", true, true, 3, 14]);
  assert.deepEqual(see(on(2026, 12, 24)), ["christmas", true, true, 4, 24]);
  assert.deepEqual(see(on(2026, 12, 25)), ["christmas", false, true, 0, 0]);
  assert.deepEqual(see(on(2026, 12, 26)), ["christmas", false, true, 0, 0]);
  assert.deepEqual(see(on(2026, 12, 27)), ["christmas", false, false, 0, 0]);
  assert.deepEqual([on(2026, 12, 31).id, on(2026, 12, 31).year], ["new-year", 2027]);
  assert.deepEqual([on(2027, 1, 1).id, on(2027, 1, 1).year], ["new-year", 2027]);
  for (let d = 2; d < 15; d++) assert.equal(on(2027, 1, d).id, null);
});

test("Advent joins Christmas, and stands alone without it", () => {
  assert.deepEqual([on(2026, 11, 29).id, on(2026, 11, 29).candles, on(2026, 11, 29).doors], ["advent", 1, 0]);
  assert.equal(on(2026, 12, 20, { off: ["advent"] }).candles, 0);
  assert.deepEqual([on(2026, 12, 20, { off: ["christmas"] }).id, on(2026, 12, 20, { off: ["christmas"] }).candles], ["advent", 4]);
});

test("the shortest of several wins, but nothing takes Christmas's own days", () => {
  assert.equal(on(2027, 10, 3).id, "german-unity"); // during Oktoberfest
  assert.equal(on(2027, 10, 3, { off: ["german-unity"] }).id, "oktoberfest");
  assert.equal(on(2026, 6, 21).id, "midsummer"); // during Pride
  assert.equal(on(2027, 12, 25).id, "christmas"); // during Hanukkah
  assert.equal(on(2026, 12, 6).id, "hanukkah"); // during Christmas's
});

test("a tie takes turns", () => {
  const born = day(2024, 2, 14);
  const ids = [0, 1].map((turn) => on(2026, 2, 14, { born, turn }).id);
  assert.deepEqual(ids.sort(), ["birthday", "valentines-day"]);
});

test("the office's birthday comes every year from the first", () => {
  const born = day(2026, 7, 9);
  assert.equal(on(2026, 7, 9, { born }).id, null);
  assert.equal(on(2027, 7, 9, { born }).id, "birthday");
  assert.equal(on(2027, 7, 9, { born, off: ["birthday"] }).id, null);
  assert.equal(on(2027, 7, 10, { born }).id, null);
  assert.equal(on(2027, 7, 9).id, null);
  assert.equal(on(2029, 3, 1, { born: day(2028, 2, 29), off: ["holi"] }).id, "birthday"); // Holi is that day too
});

test("pizza is for Friday afternoons", () => {
  assert.equal(on(2027, 1, 8, { hour: 15 }).pizza, true);
  assert.equal(on(2027, 1, 8, { hour: 14 }).pizza, false);
  assert.equal(on(2027, 1, 7, { hour: 16 }).pizza, false);
  assert.equal(on(2027, 1, 8, { hour: 16, off: ["friday"] }).pizza, false);
});

test("seasons turn around in the south, and can be off", () => {
  assert.deepEqual([1, 4, 7, 10].map((m) => on(2027, m, 20).season), ["winter", "spring", "summer", "autumn"]);
  assert.deepEqual([1, 4, 7, 10].map((m) => on(2027, m, 20, { south: true }).season), ["summer", "autumn", "winter", "spring"]);
  assert.equal(on(2027, 1, 20, { off: ["seasons"] }).season, null);
});

test("Hanukkah lights one more each evening, and the year's animal follows", () => {
  const first = hanukkah(2026) - 1;
  assert.deepEqual(Array.from({ length: 9 }, (_, k) => decorations(first + k).candles), [1, 2, 3, 4, 5, 6, 7, 8, 8]);
  assert.equal(on(2027, 2, 10, { off: ["ramadan", "carnival"] }).animal, 7); // the goat
  assert.equal(on(2032, 2, 12, { off: ["carnival", "ramadan"] }).animal, 0); // the rat
});

test("anything can be looked at out of its time, even when it's off", () => {
  const today = day(2026, 12, 23);
  for (const [id] of OCCASIONS) {
    const at = lookAt(id, today);
    assert.equal(decorations(at.n, { only: at.only, off: OCCASIONS.map(([x]) => x) }).id, id);
  }
  for (const id of ["birthday", "friday"]) {
    const d = decorations(lookAt(id, today).n, { only: id });
    assert.ok(id === "friday" ? d.pizza : d.id === "birthday");
  }
  for (const s of ["winter", "spring", "summer", "autumn"]) {
    const at = lookAt(s, today);
    assert.equal(decorations(at.n, { only: at.only }).id, null);
    assert.equal(decorations(at.n, { only: at.only }).season, s);
  }
  assert.equal(lookAt("2027-02-06", today).n, day(2027, 2, 6));
  for (const bad of ["2027-02-31", "whitsun", "", null, undefined]) assert.equal(lookAt(bad, today), null);
});

test("the settings panel can read the lists out of the file", () => {
  const text = readFileSync(new URL("../calendar.js", import.meta.url), "utf8");
  for (const [name, list] of [["OCCASIONS", OCCASIONS], ["EXTRAS", EXTRAS]]) {
    assert.deepEqual(JSON.parse(new RegExp(`${name} = (\\[[^;]*\\]);`).exec(text)[1]), list);
  }
});
