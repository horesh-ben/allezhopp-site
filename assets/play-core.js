/* AllezHopp Play – EventQuest: the game's rules, with no page code, so they can be tested on their own
   (tests/js/play_core_test.mjs in the app repository) and reused by later games.
   - Swiss coordinates: the map (assets/play/switzerland.svg, operations/game/make_map.py) is drawn in LV95,
     1 unit = 1 km, x = E − 2'480'000 m, y = 1'302'000 m − N. toMap / fromMap convert to and from latitude/longitude
     with swisstopo's approximate formulas (about 1 m).
   - Distance: great-circle (haversine) in km. Score per round: round(5000 × e^(−(km / 95)⁴)), from 0 to 5000:
     almost full points up to about 40 km (4999 at 10 km, 4990 at 20 km, 4845 at 40 km), then a fast drop
     (3024 at 80 km, 392 at 120 km). The daily files name the rule ("plateau95-v2"); an unknown name uses it too.
   - Tiles: 🟩 up to 40 km, 🟨 up to 80 km, 🟧 up to 120 km, 🟥 beyond, read from the points.
   - Round message: six levels by distance, up to 5, 20, 40, 80 and 120 km, then beyond.
   - Day: the Swiss calendar date (Europe/Zurich), the key of the daily game. */
const PLAY = (function () {
  const MAP = { x0: 2480000, y0: 1302000, w: 358, h: 232 };
  const SCORING = { "plateau95-v2": { max: 5000, scaleKm: 95, power: 4 } };
  const DEFAULT_SCORING = "plateau95-v2";
  const ROUNDS = 5;

  function toMap(lat, lon) {
    const p = (lat * 3600 - 169028.66) / 10000, l = (lon * 3600 - 26782.5) / 10000;
    const e = 2600072.37 + 211455.93 * l - 10938.51 * l * p - 0.36 * l * p * p - 44.54 * l ** 3;
    const n = 1200147.07 + 308807.95 * p + 3745.25 * l * l + 76.63 * p * p - 194.56 * l * l * p + 119.79 * p ** 3;
    return { x: (e - MAP.x0) / 1000, y: (MAP.y0 - n) / 1000 };
  }
  function fromMap(x, y) {
    const yy = (x * 1000 + MAP.x0 - 2600000) / 1e6, xx = (MAP.y0 - y * 1000 - 1200000) / 1e6;
    const l = 2.6779094 + 4.728982 * yy + 0.791484 * yy * xx + 0.1306 * yy * xx * xx - 0.0436 * yy ** 3;
    const p = 16.9023892 + 3.238272 * xx - 0.270978 * yy * yy - 0.002528 * xx * xx - 0.0447 * yy * yy * xx - 0.014 * xx ** 3;
    return { lat: p * 100 / 36, lon: l * 100 / 36 };
  }

  const isCoord = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

  /* Great-circle distance in km; NaN for invalid coordinates. */
  function distanceKm(lat1, lon1, lat2, lon2) {
    if (!isCoord(lat1, lon1) || !isCoord(lat2, lon2)) return NaN;
    const r = Math.PI / 180, R = 6371.0088;
    const a = Math.sin((lat2 - lat1) * r / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin((lon2 - lon1) * r / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
  }

  /* Points for one round, from the unrounded distance. 0 for an invalid distance. */
  function roundScore(km, rule) {
    const s = SCORING[rule || DEFAULT_SCORING] || SCORING[DEFAULT_SCORING];
    if (!Number.isFinite(km) || km < 0) return 0;
    return Math.max(0, Math.min(s.max, Math.round(s.max * Math.exp(-Math.pow(km / s.scaleKm, s.power)))));
  }

  /* Share tile per round (spoiler-free): the points at 40, 80 and 120 km are the limits. */
  const CUTS = [40, 80, 120].map(km => roundScore(km));
  function tile(points) {
    return points >= CUTS[0] ? "🟩" : points >= CUTS[1] ? "🟨" : points >= CUTS[2] ? "🟧" : "🟥";
  }
  /* Analytics band per round: the tile's distance range. */
  function band(points) {
    return points >= CUTS[0] ? "0-40km" : points >= CUTS[1] ? "40-80km" : points >= CUTS[2] ? "80-120km" : "120km+";
  }
  /* Round level by distance, 0 (best) to 5: it picks the message and emoji shown after a guess. */
  const ROUND_KM = [5, 20, 40, 80, 120];
  function roundLevel(km) {
    const i = ROUND_KM.findIndex(k => km <= k);
    return i < 0 || !Number.isFinite(km) ? ROUND_KM.length : i;
  }
  /* Game level from the total, 0 (best) to 4: it picks the end title, its emoji and the analytics band. */
  const TOTALS = [24000, 22000, 18000, 12000];
  function totalLevel(total) {
    const i = TOTALS.findIndex(t => total >= t);
    return i < 0 ? TOTALS.length : i;
  }
  function totalBand(total) {
    return ["24000+", "22000-23999", "18000-21999", "12000-17999", "0-11999"][totalLevel(total)];
  }

  /* The Swiss date (YYYY-MM-DD) at instant d. */
  function swissDate(d) {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit" }).format(d || new Date());
  }
  function addDays(iso, n) {
    const t = new Date(iso + "T12:00:00Z");
    t.setUTCDate(t.getUTCDate() + n);
    return t.toISOString().slice(0, 10);
  }

  /* Small seeded random generator (practice draws stay random; tests use a fixed seed). */
  function rng(seed) {
    let a = seed >>> 0 || 1;
    return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  /* n events for a practice game: avoids `seen` ids while it can, at most two per category, different cantons when possible. */
  function practicePick(pool, seen, n, rand) {
    rand = rand || Math.random;
    const order = pool.map(e => [rand(), e]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    const seenSet = new Set(seen || []);
    for (const strict of [true, false]) {
      const out = [], cats = {}, cantons = new Set();
      for (const avoidSeen of [true, false]) {
        for (const e of order) {
          if (out.length === n) break;
          if (out.includes(e) || (avoidSeen && seenSet.has(e.id))) continue;
          if (strict && ((cats[e.category] || 0) >= 2 || cantons.has(e.canton))) continue;
          out.push(e); cats[e.category] = (cats[e.category] || 0) + 1; cantons.add(e.canton);
        }
      }
      if (out.length === n) return out;
    }
    return order.slice(0, n);
  }

  /* Updates the statistics after a finished daily game (streak = consecutive days played). */
  function addDaily(stats, date, total) {
    const s = Object.assign({ played: 0, best: 0, streak: 0, maxStreak: 0, last: null, practice: 0, practiceBest: 0 }, stats || {});
    if (s.last === date) return s;
    s.played += 1;
    s.best = Math.max(s.best, total);
    s.streak = s.last === addDays(date, -1) ? s.streak + 1 : 1;
    s.maxStreak = Math.max(s.maxStreak, s.streak);
    s.last = date;
    return s;
  }
  /* The streak as shown today: it is lost once a whole day passed without playing. */
  function currentStreak(stats, today) {
    if (!stats || !stats.last) return 0;
    return stats.last === today || stats.last === addDays(today, -1) ? stats.streak : 0;
  }

  /* Nearest reference city and compass direction, for screen readers ("12 km north of Bern"). */
  function nearest(lat, lon, cities) {
    let best = null;
    for (const c of cities) {
      const km = distanceKm(lat, lon, c.lat, c.lon);
      if (!best || km < best.km) best = { city: c, km };
    }
    if (!best) return null;
    const a = toMap(best.city.lat, best.city.lon), b = toMap(lat, lon);
    const ang = (Math.atan2(a.y - b.y, b.x - a.x) * 180 / Math.PI + 360) % 360;   // 0 = east, 90 = north
    const dir = ["e", "ne", "n", "nw", "w", "sw", "s", "se"][Math.round(ang / 45) % 8];
    return { city: best.city, km: best.km, dir };
  }

  return { MAP, ROUNDS, DEFAULT_SCORING, toMap, fromMap, distanceKm, roundScore, tile, band, roundLevel, totalLevel, totalBand, swissDate, addDays, rng,
           practicePick, addDaily, currentStreak, nearest };
})();

if (typeof module !== "undefined") module.exports = PLAY;
