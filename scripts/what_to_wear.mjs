#!/usr/bin/env node
// What to wear for a run (or ride, class, game, ski day), from the owner's activewear and the hourly forecast.
// Usage: node scripts/what_to_wear.mjs "8 mile run tomorrow at 6:30am" [--location "Raleigh, NC"] [--today YYYY-MM-DD]
//        --forecast file.json   use a saved Open-Meteo response instead of fetching (when the network is blocked)
// Prints the plan, the weather and the kit as JSON. "item": null means nothing owned fits that slot yet.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import "../active.js";
const A = globalThis.WardrobeActive, ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2), text = argv[0];
if (!text || text.startsWith("--")) { console.error('Say what you\'re doing, e.g. "8 mile run tomorrow at 6:30am"'); process.exit(1); }
const opt = k => { const i = argv.indexOf(`--${k}`); return i < 0 ? null : argv[i + 1]; };
const read = p => JSON.parse(readFileSync(p, "utf8"));
const main = Object.fromEntries(read(join(ROOT, "data/wardrobe.json")).items.map(i => [i.id, i]));
const data = read(join(ROOT, "data/activewear.json"));
const today = opt("today") || new Intl.DateTimeFormat("en-CA", {timeZone: "America/New_York"}).format(new Date());
const plan = {activity: "run", effort: "easy", date: today, time: "06:30", ...A.parse(text, today)};
let forecast = null;
if (opt("forecast")) forecast = read(opt("forecast"));
else if (plan.activity !== "gym") {
  const [city, region] = (opt("location") || "Raleigh, NC").split(",").map(s => s.trim());
  const g = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=10&language=en&format=json`).then(r => r.json());
  const places = g.results || [], states = {NC: "North Carolina", VA: "Virginia", SC: "South Carolina", WV: "West Virginia", CO: "Colorado", UT: "Utah"};
  const p = places.find(x => region && x.admin1 === (states[region.toUpperCase()] || region)) || places[0];
  if (!p) { console.error("Couldn't find that location"); process.exit(1); }
  forecast = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}&hourly=temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,wind_speed_10m,cloud_cover&daily=sunrise,sunset&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timezone=auto&forecast_days=8`).then(r => r.json());
}
const r = A.recommend({plan, forecast, items: A.gear(data, main), prefs: data.prefs});
if (!r) { console.error("That time is outside the 8-day forecast"); process.exit(1); }
const name = i => i && `#${i.id} ${[i.color, i.brand, i.name].filter(Boolean).join(" ")}`;
const c = r.conditions, n = Math.round;
console.log(JSON.stringify({plan: {...plan, minutes: A.duration(plan)},
  weather: c && {start: n(c.temp0), finish: n(c.temp1), feelsLike: n(c.feels), dressFor: n(r.dress), windMph: n(c.wind), rainChance: n(c.chance), snow: c.snow, darkMinutes: c.dark},
  kit: r.slots.map(s => ({slot: s.slot, item: name(s.item), lookFor: s.types.map(A.label), why: s.why || undefined, optional: s.optional || undefined}))}, null, 1));
