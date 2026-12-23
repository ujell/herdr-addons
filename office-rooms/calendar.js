// Which decorations a day gets. Pure calculation, for any year: nothing is asked
// online and no list of dates runs out. Days are whole numbers: days since 1970-01-01.
const DAY = 864e5;
export const day = (y, m, d) => Date.UTC(y, m - 1, d) / DAY;
export const parts = (n) => { const t = new Date(n * DAY); return [t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()]; };
const weekday = (n) => (((n + 4) % 7) + 7) % 7; // 0: Sunday
const onOrAfter = (n, wd) => n + ((wd - weekday(n) + 7) % 7);

// ---------------------------------------------------------------- sun and moon
// After Meeus, Astronomical Algorithms, chapters 25 and 49. Moments are days since
// 1970 in universal time, with their fraction.
const sin = (deg) => Math.sin((deg * Math.PI) / 180);
const UNIX = 2440587.5, DELTA_T = 72 / 86400;

// The k-th new moon since January 2000; k + 0.5 is the full moon after it.
function moon(k) {
  const full = k % 1 !== 0, T = k / 1236.85;
  const E = 1 - 0.002516 * T - 0.0000074 * T * T;
  const M = 2.5534 + 29.1053567 * k - 0.0000014 * T * T;
  const A = 201.5643 + 385.81693528 * k + 0.0107582 * T * T;
  const F = 160.7108 + 390.67050284 * k - 0.0016118 * T * T;
  const O = 124.7746 - 1.56375588 * k + 0.0020672 * T * T;
  const c = full ? [0.40614, 0.17302, 0.01614, 0.01043, 0.00734, 0.00515, 0.00209] : [0.4072, 0.17241, 0.01608, 0.01039, 0.00739, 0.00514, 0.00208];
  let t = 2451550.09766 + 29.530588861 * k + 0.00015437 * T * T;
  t += -c[0] * sin(A) + c[1] * E * sin(M) + c[2] * sin(2 * A) + c[3] * sin(2 * F) + c[4] * E * sin(A - M) - c[5] * E * sin(A + M) + c[6] * E * E * sin(2 * M);
  t += -0.00111 * sin(A - 2 * F) - 0.00057 * sin(A + 2 * F) + 0.00056 * E * sin(2 * A + M) - 0.00042 * sin(3 * A) + 0.00042 * E * sin(M + 2 * F)
    + 0.00038 * E * sin(M - 2 * F) - 0.00024 * E * sin(2 * A - M) - 0.00017 * sin(O);
  t += 0.000325 * sin(299.77 + 0.107408 * k) + 0.000165 * sin(251.88 + 0.016321 * k) + 0.000164 * sin(251.83 + 26.651886 * k)
    + 0.000126 * sin(349.42 + 36.412478 * k) + 0.00011 * sin(84.66 + 18.206239 * k);
  return t - UNIX - DELTA_T;
}
const moonNear = (t) => Math.round((t + UNIX - 2451550.1) / 29.530588861); // k of the new moon closest to t

// Where the sun stands, in degrees from the spring equinox.
function sun(t) {
  const T = (t + DELTA_T + UNIX - 2451545) / 36525;
  const M = 357.52911 + 35999.05029 * T;
  const C = (1.914602 - 0.004817 * T) * sin(M) + (0.019993 - 0.000101 * T) * sin(2 * M) + 0.000289 * sin(3 * M);
  const lon = 280.46646 + 36000.76983 * T + C - 0.00569 - 0.00478 * sin(125.04 - 1934.136 * T);
  return ((lon % 360) + 360) % 360;
}

// ---------------------------------------------------------------- calendars

export function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = b >> 2, e = b % 4;
  const g = Math.floor((8 * b + 13) / 25), h = (19 * a + b - d - g + 15) % 30, i = c >> 2, k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 19 * l) / 433);
  const mo = Math.floor((h + l - 7 * m + 90) / 25);
  return day(y, mo, (h + l - 7 * m + 33 * mo + 19) % 32);
}

// The Chinese calendar: months begin on the day of the new moon in China, the one
// with the winter solstice is the 11th, and one without a "major term" (the sun at
// a multiple of 30 degrees) is a leap month in years of thirteen.
const CHINA = 8 / 24;
const chinaMoon = (k) => Math.floor(moon(k) + CHINA);
const term = (d) => Math.floor(sun(d - CHINA) / 30); // at the day's midnight in China
function month11(y) {
  let k = moonNear(day(y, 12, 21)) + 1;
  let solstice = day(y, 12, 19);
  while (sun(solstice + 1 - CHINA) < 270) solstice++;
  while (chinaMoon(k) > solstice) k--;
  return k;
}
// The first day of a Chinese month in the year that begins in y.
export function chinese(y, month, d = 1) {
  const from = month11(y - 1), to = month11(y), long = to - from === 13;
  let n = 11, leap = false;
  for (let k = from; ; k++) {
    if (k > from) {
      if (long && !leap && term(chinaMoon(k)) === term(chinaMoon(k + 1))) leap = true;
      else n++;
    }
    if (n === month + 12 || (month > 10 && n === month)) return chinaMoon(k) + d - 1;
  }
}

// The Islamic calendar, calculated for the whole earth: a month begins the day after
// the new crescent can first be seen anywhere on earth, which takes it some hours
// after the new moon: fewer while the moon is near and fast. The hours are fitted to
// the published dates of 2020 to 2027 (see the test); far years may be off by a day.
const hijriMonth = (n) => { // months since Muharram 1, 1 AH
  const k = n - 17037;
  const near = Math.cos(((201.5643 + 385.81693528 * k) * Math.PI) / 180); // 1: closest to earth
  return Math.floor(moon(k) + (11.75 - 2.2 * near) / 24) + 1;
};
// Every beginning of an Islamic month (9: Ramadan, 10: Shawwal, 12: Dhu al-Hijja) in y.
export function hijri(y, month, d = 1) {
  const out = [], first = Math.floor((y - 622) * 1.0307) - 1;
  for (let h = first; h < first + 5; h++) {
    const at = hijriMonth((h - 1) * 12 + month - 1) + d - 1;
    if (parts(at)[0] === y) out.push(at);
  }
  return out;
}

// The Hebrew calendar: its new year, then the 25th of the third month.
function hebrewNewYear(h) {
  const months = Math.floor((235 * h - 234) / 19), chalakim = 12084 + 13753 * months;
  let d = 29 * months + Math.floor(chalakim / 25920);
  if ((3 * (d + 1)) % 7 < 3) d++;
  return d;
}
function hebrewStart(h) {
  const a = hebrewNewYear(h - 1), b = hebrewNewYear(h), c = hebrewNewYear(h + 1);
  return b + (c - b === 356 ? 2 : b - a === 382 ? 1 : 0) - 2092590;
}
export function hanukkah(y) { // its first full day; the first candle is lit the evening before
  const h = y + 3761, start = hebrewStart(h), len = hebrewStart(h + 1) - start;
  const heshvan = len % 10 === 5 ? 30 : 29;
  return start + 30 + heshvan + 24;
}

// Hindu festivals follow the moon and the sun among the stars, on Indian time, by
// what the moon is around sunset. The hour that decides is fitted to the published
// dates; where regions in India differ, so may these, by a day.
const INDIA = 5.5 / 24;
const starSun = (t) => (sun(t) - 23.853 - (0.01397 * (t - 10957)) / 365.25 + 360) % 360;
const evening = (end, hour) => { // the day whose evening falls in the lunar day that ends then
  const d = Math.floor(end + INDIA);
  return end + INDIA - d > hour / 24 ? d : d - 1;
};
export function diwali(y) { // the new moon with the sun in Libra
  let k = moonNear(day(y, 10, 10));
  while (starSun(moon(k)) < 180) k++;
  return evening(moon(k), 18.5);
}
export function holi(y) { // the day after the full moon of the month begun with the sun in Aquarius
  let k = moonNear(day(y, 2, 1)) - 1;
  while (starSun(moon(k)) < 300 || starSun(moon(k)) >= 330) k++;
  if (starSun(moon(k + 1)) < 330) k++; // the first of two is a leap month
  return evening(moon(k + 0.5), 16.75) + 1;
}

// ---------------------------------------------------------------- the occasions

// Everything that begins in a year: [id, first day, last day].
export function occasions(y) {
  const e = easter(y), xmas = day(y, 12, 25);
  const fest = onOrAfter(day(y, 9, 16), 6); // the Saturday after 15 September
  const last = onOrAfter(day(y, 10, 1), 0);
  const list = [
    ["valentines-day", day(y, 2, 14), day(y, 2, 14)],
    ["carnival", e - 52, e - 47],
    ["lunar-new-year", chinese(y, 1), chinese(y, 1) + 14],
    ["st-patricks-day", day(y, 3, 17), day(y, 3, 17)],
    ["nowruz", day(y, 3, 20), day(y, 3, 21)],
    ["holi", holi(y), holi(y)],
    ["easter", e - 2, e + 1],
    ["cherry-blossom", day(y, 3, 30), day(y, 4, 8)],
    ["1-may", day(y, 4, 30), day(y, 5, 1)],
    ["hidrellez", day(y, 5, 5), day(y, 5, 6)],
    ["pride", day(y, 6, 1), day(y, 6, 30)],
    ["midsummer", day(y, 6, 20), day(y, 6, 24)],
    ["mid-autumn-festival", chinese(y, 8, 15), chinese(y, 8, 15)],
    ["oktoberfest", fest, Math.max(last, day(y, 10, 3))],
    ["german-unity", day(y, 10, 3), day(y, 10, 3)],
    ["halloween", day(y, 10, 24), day(y, 10, 31)],
    ["turkish-republic-day", day(y, 10, 28), day(y, 10, 29)],
    ["diwali", diwali(y), diwali(y)],
    ["dia-de-muertos", day(y, 11, 1), day(y, 11, 2)],
    ["st-martins-day", day(y, 11, 11), day(y, 11, 11)],
    ["thanksgiving", onOrAfter(day(y, 11, 1), 4) + 21, onOrAfter(day(y, 11, 1), 4) + 21],
    ["advent", onOrAfter(xmas - 7, 0) - 21, day(y, 12, 24)],
    ["christmas", day(y, 12, 1), day(y, 12, 30)],
    ["hanukkah", hanukkah(y) - 1, hanukkah(y) + 7],
    ["new-year", day(y, 12, 31), day(y + 1, 1, 1)],
  ];
  // Every 32 or 33 years one of these comes twice in a year.
  for (const at of hijri(y, 9)) list.push(["ramadan", at, hijri(y, 10).concat(hijri(y + 1, 10)).find((x) => x > at) - 1]);
  for (const at of hijri(y, 10)) list.push(["sugar-feast", at, at + 2]);
  for (const at of hijri(y, 12, 10)) list.push(["feast-of-sacrifice", at, at + 3]);
  return list.sort((a, b) => a[1] - b[1]);
}

// What the settings panel lists, in the order of the year: [id, name]. It reads these two
// lists out of this file as JSON, so they stay plain.
export const OCCASIONS = [
  ["carnival", "Carnival"], ["lunar-new-year", "Lunar New Year"], ["ramadan", "Ramadan"], ["valentines-day", "Valentine's Day"],
  ["sugar-feast", "Sugar Feast (Eid al-Fitr)"], ["st-patricks-day", "St Patrick's Day"], ["nowruz", "Nowruz"], ["holi", "Holi"],
  ["easter", "Easter"], ["cherry-blossom", "Cherry blossom"], ["1-may", "1 May"], ["hidrellez", "Hidrellez"],
  ["feast-of-sacrifice", "Feast of Sacrifice (Eid al-Adha)"], ["pride", "Pride"], ["midsummer", "Midsummer"],
  ["mid-autumn-festival", "Mid-Autumn Festival"], ["oktoberfest", "Oktoberfest"], ["german-unity", "Day of German Unity"],
  ["halloween", "Halloween"], ["turkish-republic-day", "Turkish Republic Day"], ["diwali", "Diwali"],
  ["dia-de-muertos", "Día de Muertos"], ["st-martins-day", "St Martin's Day"], ["thanksgiving", "Thanksgiving"],
  ["advent", "Advent"], ["hanukkah", "Hanukkah"], ["christmas", "Christmas"], ["new-year", "New Year"]
];
export const EXTRAS = [
  ["seasons", "Seasons"], ["birthday", "The office's birthday"], ["friday", "Pizza on Fridays from 3 pm"]
];

const SEASONS = ["winter", "spring", "summer", "autumn"];
export function season(n, south = false) {
  const m = parts(n)[1];
  return SEASONS[(Math.floor((m % 12) / 3) + (south ? 2 : 0)) % 4];
}

// What a day shows: { day, season, id, ... }. Of the occasions that share a day the
// shortest wins, as a long one still has its other days; on a tie they take turns (by
// `turn`, any whole number). off: ids of occasions and extras not wanted; born: the day
// the office was first installed; hour: for Friday's pizza; only: show just this
// occasion, for a look at it.
export function decorations(n, { off = [], south = false, born = null, hour = 0, turn = 0, only = null } = {}) {
  const [y, m, d] = parts(n);
  const wanted = (id) => (only ? id === only || (only === "christmas" && id === "advent") : !off.includes(id));
  let best = Infinity, ids = [];
  const offer = (id, len) => { if (len < best) { best = len; ids = [id]; } else if (len === best) ids.push(id); };
  for (const [id, a, b] of [...occasions(y - 1), ...occasions(y)]) {
    if (!wanted(id) || n < a || n > b) continue;
    // Christmas itself gives way to nothing; Advent's wreath joins the Christmas tree.
    offer(id, id === "christmas" && m === 12 && d >= 24 && d <= 26 ? -1 : id === "advent" ? 99 : b - a);
  }
  if (only === "birthday" || (wanted("birthday") && birthday(n, born))) offer("birthday", 0);
  const id = ids.length ? ids[turn % ids.length] : null;
  const out = {
    day: n, season: off.includes("seasons") ? null : season(n, south), id,
    pizza: only === "friday" || (wanted("friday") && weekday(n) === 5 && hour >= 15),
  };
  if (id === "christmas" || id === "advent") {
    const start = occasions(y).find((o) => o[0] === "advent")[1];
    out.gifts = d <= 24; // gone once they're opened
    out.hats = d <= 26;
    out.candles = !wanted("advent") || (m === 12 && d > 24) || n < start ? 0 : Math.min(4, Math.floor((n - start) / 7) + 1);
    out.doors = out.candles && m === 12 ? d : 0; // the calendar's, open so far
  }
  if (id === "hanukkah") out.candles = Math.min(8, n - (hanukkah(y) - 1) + 1); // one more each evening
  if (id === "new-year") out.year = m === 12 ? y + 1 : y;
  if (id === "lunar-new-year") out.animal = (((y - 4) % 12) + 12) % 12; // 0: the rat
  return out;
}

// Once a year from the first on; someone who began on 29 February waits until 1 March.
function birthday(n, born) {
  if (!Number.isInteger(born) || n <= born) return false;
  const [, m, d] = parts(born);
  return day(parts(n)[0], m, d) === n;
}

// For a look at something out of its time: `show` is a date ("2027-02-06"), an occasion or
// extra ("christmas"), or a season. Returns { n, only, season }: the day to pretend it is,
// what to show on it, or null when it names nothing.
const BEST_DAY = { christmas: 22, advent: 14, hanukkah: 4, easter: 2 }; // days into it, when its first says little
export function lookAt(show, n) {
  const date = /^(\d{4})-(\d\d)-(\d\d)$/.exec(show ?? "");
  if (date) {
    const at = day(+date[1], +date[2], +date[3]);
    return parts(at)[2] === +date[3] ? { n: at } : null;
  }
  const [y] = parts(n);
  if (SEASONS.includes(show)) return { n: day(y, SEASONS.indexOf(show) * 3 + 1, 15), only: "none", season: show };
  if (show === "birthday" || show === "friday") return { n, only: show };
  const found = occasions(y).find(([id]) => id === show);
  return found ? { n: found[1] + (BEST_DAY[show] ?? 0), only: show } : null;
}
