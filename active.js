/* Activewear — gear types, validation and the "what should I wear?" logic.
   Shared by the site (loaded before app.js), scripts/validate.mjs and scripts/what_to_wear.mjs.
   Activewear lives in data/activewear.json and never enters the main closet, builder, Insights or style checks. */
(root => {

const ACTIVITIES = {run: "Run", gym: "Orangetheory / gym", bike: "Bike", kickball: "Kickball", ski: "Ski"};
const EFFORTS = {easy: "Easy", workout: "Workout", race: "Race"};
const CATEGORIES = ["Headwear", "Eyewear", "Tops", "Layers", "Bottoms", "Gloves", "Socks", "Shoes", "Carry & tech", "Equipment"];
// type: [label, category]
const TYPES = {
  cap: ["Cap", "Headwear"], visor: ["Visor", "Headwear"], beanie: ["Beanie", "Headwear"], earband: ["Ear-warmer headband", "Headwear"],
  sweatband: ["Sweat headband", "Headwear"], gaiter: ["Neck gaiter", "Headwear"], balaclava: ["Balaclava", "Headwear"],
  "bike-helmet": ["Bike helmet", "Headwear"], "ski-helmet": ["Ski helmet", "Headwear"],
  sunglasses: ["Sunglasses", "Eyewear"], "ski-goggles": ["Ski goggles", "Eyewear"],
  singlet: ["Singlet / tank", "Tops"], tee: ["Short-sleeve shirt", "Tops"], longsleeve: ["Long-sleeve shirt", "Tops"],
  "compression-top": ["Compression top", "Tops"], "base-top": ["Thermal base layer", "Tops"],
  "arm-sleeves": ["Arm sleeves", "Layers"], midlayer: ["Quarter-zip / midlayer", "Layers"], "wind-vest": ["Wind or insulated vest", "Layers"],
  windbreaker: ["Running jacket / windbreaker", "Layers"], "rain-jacket": ["Rain jacket", "Layers"], "ski-jacket": ["Ski jacket", "Layers"],
  shorts: ["Shorts", "Bottoms"], "half-tights": ["Half tights", "Bottoms"], tights: ["Full tights", "Bottoms"],
  "compression-shorts": ["Compression shorts", "Bottoms"], "base-bottom": ["Thermal bottoms", "Bottoms"], joggers: ["Joggers / track pants", "Bottoms"],
  "bike-shorts": ["Padded bike shorts", "Bottoms"], "ski-pants": ["Ski pants", "Bottoms"],
  "light-gloves": ["Light gloves", "Gloves"], "heavy-gloves": ["Heavy gloves / mittens", "Gloves"], "bike-gloves": ["Cycling gloves", "Gloves"], "ski-gloves": ["Ski gloves", "Gloves"],
  socks: ["Workout socks", "Socks"], "compression-socks": ["Compression socks", "Socks"], "ski-socks": ["Ski socks", "Socks"],
  "run-shoes": ["Running shoes", "Shoes"], "trail-shoes": ["Trail shoes", "Shoes"], "gym-shoes": ["Training shoes", "Shoes"],
  cleats: ["Cleats / turf shoes", "Shoes"], slides: ["Recovery slides", "Shoes"], "ski-boots": ["Ski boots", "Shoes"],
  "run-vest": ["Running vest", "Carry & tech"], flask: ["Flask / bladder", "Carry & tech"], "run-belt": ["Running belt", "Carry & tech"],
  handheld: ["Handheld bottle", "Carry & tech"], "race-belt": ["Race belt", "Carry & tech"], headlamp: ["Headlamp", "Carry & tech"],
  reflective: ["Reflective vest / bands", "Carry & tech"], lights: ["Clip-on lights", "Carry & tech"], "bike-lights": ["Bike lights", "Carry & tech"],
  watch: ["GPS watch", "Carry & tech"], hr: ["Heart rate monitor", "Carry & tech"], headphones: ["Headphones", "Carry & tech"], bag: ["Gym bag", "Carry & tech"],
  skis: ["Skis / poles", "Equipment"], other: ["Other gear", "Equipment"],
};
const SHOE_USES = {easy: "Easy miles", long: "Long runs", speed: "Speed work", race: "Race day"};
const label = t => TYPES[t] ? TYPES[t][0] : t;
const category = t => TYPES[t] ? TYPES[t][1] : "Equipment";

/* ---------- validation ---------- */
const COLORS = ["brown","tan","white","black","navy","gray","charcoal","olive","green","burgundy","salmon","coral","gold","lightblue","blue","silver","red","orange","yellow","pink","purple","multi"];
const REQ = {id: "string", type: "string", brand: "string", name: "string", color: "string", colorFamily: "string", size: "string", activities: "array"};
const OPT = {short: "string", qty: "number", use: "array", temp: "array", rain: "true", reflective: "true", favorite: "true", fabric: "string", note: "string", source: "string", hex: "string", added: "string", removed: "true"};
const typeOf = v => v === null ? "null" : Array.isArray(v) ? "array" : typeof v;
const isTemp = t => Array.isArray(t) && t.length === 2 && t.every(Number.isFinite) && t[0] < t[1];
// opts: {mainById, photoExists(path)}
function validate(d, {mainById = {}, photoExists = () => true} = {}) {
  const errors = [], warnings = [], F = "activewear.json", err = m => errors.push(`${F}: ${m}`);
  if (typeOf(d) !== "object") { err("must be an object"); return {errors, warnings}; }
  for (const k of Object.keys(d)) if (!["updated", "prefs", "shared", "items"].includes(k)) err(`unexpected top-level key "${k}"`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.updated || "")) err(`"updated" must be YYYY-MM-DD`);
  const p = d.prefs || {};
  if (![-10, -5, 0, 5, 10].includes(p.runsWarm)) err("prefs.runsWarm must be -10, -5, 0, 5 or 10");
  if (!(p.vestMiles > 0)) err("prefs.vestMiles must be a positive number");
  for (const k of Object.keys(p)) if (!["runsWarm", "vestMiles"].includes(k)) err(`prefs.${k} isn't a known setting`);
  const seen = new Set();
  const common = (it, w) => {
    if (seen.has(it.id)) err(`${w}: duplicate id`); seen.add(it.id);
    if (!TYPES[it.type]) err(`${w}: type "${it.type}" must be one of ${Object.keys(TYPES).join(", ")}`);
    if (Array.isArray(it.activities)) {
      if (!it.activities.length) err(`${w}: activities is empty`);
      it.activities.forEach(a => ACTIVITIES[a] || err(`${w}: activity "${a}" must be one of ${Object.keys(ACTIVITIES).join(", ")}`));
    }
    if (it.temp !== undefined && !isTemp(it.temp)) err(`${w}: temp must be [low, high] in °F`);
    if (it.use !== undefined) {
      if (category(it.type) !== "Shoes") err(`${w}: "use" is only for shoes`);
      (Array.isArray(it.use) ? it.use : []).forEach(u => SHOE_USES[u] || err(`${w}: use "${u}" must be one of ${Object.keys(SHOE_USES).join(", ")}`));
    }
  };
  if (!Array.isArray(d.shared)) err(`"shared" must be an array`);
  (Array.isArray(d.shared) ? d.shared : []).forEach(s => {
    const w = `shared ${s && s.id}`;
    if (typeOf(s) !== "object") return err(`${w}: not an object`);
    if (!mainById[s.id]) err(`${w}: no item with that id in wardrobe.json`);
    for (const k of Object.keys(s)) if (!["id", "type", "short", "activities", "temp", "use", "favorite"].includes(k)) err(`${w}: "${k}" isn't allowed here; edit the piece in wardrobe.json`);
    if (!Array.isArray(s.activities)) err(`${w}: activities must be an array`);
    common(s, w);
  });
  if (!Array.isArray(d.items)) err(`"items" must be an array`);
  (Array.isArray(d.items) ? d.items : []).forEach((it, n) => {
    const w = `item #${n} (${it && it.id} ${it && it.name})`;
    if (typeOf(it) !== "object") return err(`${w}: not an object`);
    for (const [k, t] of Object.entries(REQ)) if (typeOf(it[k]) !== t) err(`${w}: "${k}" is missing or not ${t}`);
    for (const k of Object.keys(it)) {
      if (k in REQ || k === "photo") continue;
      if (!(k in OPT)) err(`${w}: unknown field "${k}"`);
      else if (OPT[k] === "true" ? it[k] !== true : typeOf(it[k]) !== OPT[k]) err(`${w}: "${k}" must be ${OPT[k] === "true" ? "true, or left out" : OPT[k]}`);
    }
    if (!/^a\d{3,}$/.test(it.id || "")) err(`${w}: id must be "a" + 3 digits, e.g. "a001"`);
    if (it.name === "") err(`${w}: name is empty`);
    if (!COLORS.includes(it.colorFamily)) err(`${w}: colorFamily "${it.colorFamily}" must be one of ${COLORS.join(", ")}`);
    if (it.qty !== undefined && !(Number.isInteger(it.qty) && it.qty > 1)) err(`${w}: qty must be a whole number above 1, or left out`);
    if (it.hex !== undefined && !/^#[0-9a-f]{6}$/.test(it.hex)) err(`${w}: hex must look like "#3e2921"`);
    if (it.added !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(it.added)) err(`${w}: added must be YYYY-MM-DD`);
    if (it.source !== undefined && !/^https?:\/\//.test(it.source)) err(`${w}: source must be a URL`);
    if (it.photo === null) { if (!it.removed) warnings.push(`${F}: ${w}: no photo`); }
    else if (typeof it.photo !== "string" || !new RegExp(`^images/${it.id}\\.(webp|jpg|png)$`).test(it.photo)) err(`${w}: photo must be "images/${it.id}.webp" or null`);
    else if (!photoExists(it.photo)) err(`${w}: photo file ${it.photo} doesn't exist`);
    common(it, w);
  });
  return {errors, warnings};
}

/* ---------- gear list ---------- */
// Shared pieces keep their one entry in wardrobe.json; activewear.json only adds type and activities.
function gear(d, mainById) {
  const shared = (d.shared || []).map(s => mainById[s.id] && !mainById[s.id].removed ? {...mainById[s.id], ...s, shared: true} : null).filter(Boolean);
  return [...shared, ...(d.items || []).filter(i => !i.removed)];
}

/* ---------- reading a sentence: "8 mile run tomorrow at 6:30am" ---------- */
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const pad = n => String(n).padStart(2, "0");
function addDays(iso, n) { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
// today: "YYYY-MM-DD". Returns only what the text says.
function parse(text, today) {
  const t = ` ${text.toLowerCase().replace(/[’']/g, "")} `, o = {};
  if (/orange ?theory|\botf\b|\bgym\b|tread 50|strength 50|\b2g\b|\blift/.test(t)) o.activity = "gym";
  else if (/kickball/.test(t)) o.activity = "kickball";
  else if (/\bski(ing)?\b|snowboard/.test(t)) o.activity = "ski";
  else if (/\b(bike|biking|cycl\w*|ride)\b/.test(t)) o.activity = "bike";
  else if (/\b(run|running|jog|race|marathon|half|5k|10k|tempo|intervals?|long run)\b/.test(t)) o.activity = "run";
  let m;
  if ((m = t.match(/(\d+(?:\.\d+)?)[ -]*(?:miles?|mi|miler)\b/))) o.miles = +m[1];
  else if ((m = t.match(/(\d+(?:\.\d+)?) ?k\b/))) o.miles = Math.round(+m[1] * 6.2137) / 10;
  else if (/half[ -]marathon|\bhalf\b(?! (an? )?hour)/.test(t)) o.miles = 13.1;
  else if (/\bmarathon\b/.test(t)) o.miles = 26.2;
  if ((m = t.match(/(\d+(?:\.\d+)?)[ -]*(hours?|hrs?)\b/))) o.minutes = Math.round(+m[1] * 60);
  else if ((m = t.match(/(\d+)[ -]*(minutes?|mins?)\b/))) o.minutes = +m[1];
  if (/\b(race|racing)\b/.test(t)) o.effort = "race";
  else if (/\b(tempo|intervals?|speed|track|workout|threshold|fartlek|hard)\b/.test(t)) o.effort = "workout";
  else if (/\b(easy|recovery|long run|slow)\b/.test(t)) o.effort = "easy";
  if (/day after tomorrow/.test(t)) o.date = addDays(today, 2);
  else if (/\b(tomorrow|tmrw|tmw)\b/.test(t)) o.date = addDays(today, 1);
  else if (/\b(today|tonight|this (morning|afternoon|evening))\b/.test(t)) o.date = today;
  else if ((m = t.match(/\b(sun|mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?)(?:day)?\b/))) {
    const want = DAYS.findIndex(d => d.startsWith(m[1].slice(0, 3))), now = new Date(`${today}T12:00:00Z`).getUTCDay();
    o.date = addDays(today, (want - now + 7) % 7 || 7);
  }
  if ((m = t.match(/\b(\d{1,2})(?::(\d{2}))? ?(am|pm|a\.m\.|p\.m\.)/)) || (m = t.match(/\b(\d{1,2}):(\d{2})\b/)) || (m = t.match(/\bat (\d{1,2})\b(?! ?(?:miles?|mi|k)\b)/))) {
    let h = +m[1]; const ap = (m[3] || "")[0];
    if (h <= 23) {
      if (ap === "p" && h < 12) h += 12;
      else if (ap === "a" && h === 12) h = 0;
      else if (!ap && h < 12 && /\b(tonight|evening|afternoon|night)\b/.test(t)) h += 12;
      o.time = `${pad(h)}:${m[2] || "00"}`;
    }
  }
  if (!o.time) {
    if (/\bmorning\b/.test(t)) o.time = "06:30";
    else if (/\b(noon|lunch|midday)\b/.test(t)) o.time = "12:00";
    else if (/\bafternoon\b/.test(t)) o.time = "15:00";
    else if (/\b(evening|tonight|night)\b/.test(t)) o.time = "18:00";
  }
  return o;
}

/* ---------- conditions ---------- */
// Minutes out, from distance. Rough paces, only used to pick the forecast window.
function duration(plan) {
  if (plan.minutes) return plan.minutes;
  if (plan.miles && plan.activity === "run") return Math.round(plan.miles * ({easy: 9, workout: 8.25, race: 7.75}[plan.effort] || 9));
  if (plan.miles && plan.activity === "bike") return Math.round(plan.miles / 13 * 60);
  return {run: 45, bike: 60, gym: 60, kickball: 60, ski: 300}[plan.activity] || 60;
}
// All times are local "YYYY-MM-DDTHH:MM" strings from the forecast; compare them as UTC so the viewer's own time zone never matters.
const ms = s => Date.parse(`${s.slice(0, 16)}:00Z`);
// f = Open-Meteo response (hourly + daily). Returns null when the window isn't covered.
function conditions(f, plan) {
  const H = f.hourly, T = H.time.map(ms), start = ms(`${plan.date}T${plan.time}`), end = start + duration(plan) * 60000;
  if (start < T[0] || end > T[T.length - 1]) return null;
  const at = (key, t) => { const i = Math.min(T.length - 2, Math.max(0, T.findIndex((x, n) => x <= t && t < (T[n + 1] ?? Infinity)))); const a = H[key][i], b = H[key][i + 1] ?? a; return a + (b - a) * Math.min(1, (t - T[i]) / 3600000); };
  const pts = []; for (let t = start; t < end; t += 900000) pts.push(t); pts.push(end);
  const series = k => pts.map(t => at(k, t)), avg = a => a.reduce((x, y) => x + y, 0) / a.length;
  const hrs = T.map((x, i) => i).filter(i => T[i] < end && T[i] + 3600000 > start);   // hourly buckets that overlap
  const temp = series("temperature_2m"), feels = series("apparent_temperature"), wind = series("wind_speed_10m");
  const d = f.daily.time.indexOf(plan.date), rise = ms(f.daily.sunrise[d]), set = ms(f.daily.sunset[d]);
  // Precipitation is the total for the PRECEDING hour, so bucket i is described by entry i + 1.
  const pr = k => hrs.map(i => H[k][Math.min(i + 1, T.length - 1)] ?? 0);
  const chance = Math.max(...pr("precipitation_probability")), amount = Math.max(...pr("precipitation"));
  const codes = hrs.map(i => H.weather_code[i]), snow = codes.some(c => (c >= 71 && c <= 77) || c === 85 || c === 86);
  const darkStart = Math.max(0, Math.min(end, rise) - start), darkEnd = Math.max(0, end - Math.max(start, set));
  const dark = Math.min(end - start, darkStart + darkEnd) / 60000;
  const cloud = avg(series("cloud_cover"));
  const wet = chance >= 50 || amount >= .02;
  return {start, end, minutes: (end - start) / 60000, temp0: temp[0], temp1: temp[temp.length - 1], feels: avg(feels), feelsLow: Math.min(...feels), feelsHigh: Math.max(...feels),
    wind: Math.max(...wind), chance, amount, wet, snow, dark: Math.round(dark), darkFirst: darkStart >= darkEnd, sunny: !wet && (end - start) / 60000 - dark >= 20 && cloud < 65, rise, set};
}

/* ---------- recommendation ---------- */
// "Dress for" temperature = how it feels outside + heat you make + how warm you run.
const BONUS = {run: {easy: 10, workout: 15, race: 20}, bike: {easy: 0, workout: 5, race: 8}, kickball: {easy: 5, workout: 5, race: 5}, ski: {easy: 5, workout: 5, race: 5}};
function dressTemp(c, plan, prefs = {}) { return c.feels + ((BONUS[plan.activity] || {})[plan.effort || "easy"] || 0) + (prefs.runsWarm || 0); }

// Each slot: {slot, types (best first), why, optional}. No gear is named here; pick() matches what's owned.
function wants(c, plan, D, prefs) {
  const out = [], add = (slot, types, why = "", optional = false) => out.push({slot, types, why, optional});
  const a = plan.activity;
  if (a === "gym") {
    add("Top", ["tee", "singlet", "compression-top"], "Indoors, so weather doesn't matter");
    add("Bottoms", ["shorts", "half-tights"]); add("Head", ["sweatband"], "", true);
    add("Socks", ["socks"]); add("Shoes", ["gym-shoes", "run-shoes"]);
    add("Heart rate", ["hr"]); add("Watch", ["watch"]); add("Bag", ["bag"], "", true);
    return out;
  }
  if (a === "ski") {
    add("Head", ["ski-helmet", "beanie"]); add("Eyes", ["ski-goggles", "sunglasses"]); add("Base layer", ["base-top", "longsleeve", "compression-top"]);
    if (c.feels < 35) add("Midlayer", ["midlayer"], "Under 35°"); add("Jacket", ["ski-jacket"]);
    add("Base bottoms", ["base-bottom", "tights"]); add("Pants", ["ski-pants"]); add("Hands", ["ski-gloves", "heavy-gloves"]);
    add("Neck", ["gaiter", "balaclava"], "", c.feels >= 30); add("Socks", ["ski-socks"]); add("Boots", ["ski-boots"]); add("Skis", ["skis"], "", true);
    return out;
  }
  const bike = a === "bike", field = a === "kickball", windy = c.wind >= 15, cool = D < 60;
  // head
  if (bike) add("Helmet", ["bike-helmet"]);
  if (D < 40) add(bike ? "Under helmet" : "Head", ["beanie", "earband"], "Cold enough to cover your head");
  else if (D < 52) add(bike ? "Under helmet" : "Ears", ["earband", "beanie"], "Keeps your ears warm");
  else if (!bike && c.wet) add("Head", ["cap", "visor"], "A brim keeps rain off your face");
  else if (!bike && (c.sunny || D >= 75)) add("Head", ["cap", "visor", "sweatband"], c.sunny ? "Sun" : "Sweat", true);
  if (D < 32) add("Neck", ["gaiter", "balaclava"], "Very cold");
  if (c.sunny) add("Eyes", ["sunglasses"], "Sunny");
  // top
  const race = plan.effort === "race";
  if (D >= 72 || (race && D >= 65)) add("Top", field ? ["tee", "singlet"] : ["singlet", "tee"], D >= 72 ? "Warm" : "Race effort");
  else if (D >= 58) add("Top", ["tee", "singlet"]);
  else if (D >= 40) add("Top", ["longsleeve", "base-top", "compression-top"]);
  else add("Top", ["base-top", "longsleeve", "compression-top"], "Base layer");
  // layers
  const shell = c.wet && D < 70;
  if (D < 30) add("Midlayer", ["midlayer", "longsleeve"], "Second layer");
  if (shell) add("Jacket", ["rain-jacket", "windbreaker"], c.snow ? "Snow likely" : "Rain likely");
  else if (D < 40) add("Layer", ["windbreaker", "midlayer", "wind-vest"], windy ? "Blocks the wind" : "Cold");
  else if (D < 48 || (windy && cool)) add("Layer", ["wind-vest", "windbreaker", "midlayer"], windy ? "Windy; easy to take off" : "Easy to take off once you're warm", !windy && D >= 45);
  else if (D >= 58 && D < 64 && !field) add("Arms", ["arm-sleeves"], "Push down when you warm up", true);
  // bottoms
  if (bike) { add("Bottoms", ["bike-shorts", "shorts", "half-tights"]); if (D < 50) add("Over shorts", ["tights", "joggers"], "Cold legs"); }
  else if (D >= 52) add("Bottoms", ["shorts", "half-tights"]);
  else if (D >= 46 && !field) add("Bottoms", ["half-tights", "shorts", "tights"]);
  else add("Bottoms", field ? ["joggers", "tights", "base-bottom"] : ["tights", "base-bottom", "joggers"], "Cold legs");
  // hands
  if (bike) add("Hands", D < 45 ? ["heavy-gloves", "light-gloves"] : D < 55 ? ["light-gloves", "bike-gloves"] : ["bike-gloves"], D < 55 ? "Wind hits your hands first" : "", D >= 55);
  else if (D < 38) add("Hands", ["heavy-gloves", "light-gloves"], "Cold");
  else if (D < 52) add("Hands", ["light-gloves", "heavy-gloves"], "Stash them if you warm up");
  // feet
  add("Socks", ["socks", "compression-socks"]);
  add("Shoes", field ? ["cleats", "trail-shoes", "gym-shoes", "run-shoes"] : plan.trail ? ["trail-shoes", "run-shoes"] : bike ? ["gym-shoes", "run-shoes"] : ["run-shoes", "trail-shoes"]);
  // visibility
  if (c.dark >= 10 && !field) {
    const when = c.dark >= c.minutes - 1 ? "Dark the whole time" : `Dark for the ${c.darkFirst ? "first" : "last"} ${c.dark} minutes`;
    if (bike) add("Lights", ["bike-lights", "lights"], when); else add("Light", ["headlamp", "lights"], when);
    add("Visibility", ["reflective"], "So drivers see you");
  }
  // carry
  if (a === "run") {
    const long = plan.miles ? plan.miles >= prefs.vestMiles : c.minutes >= prefs.vestMiles * 9, hot = D >= 78 && c.minutes >= 60;
    if (race) add("Carry", ["race-belt", "run-belt"], "", true);
    else if (long || hot) { add("Carry", ["run-vest", "handheld", "run-belt"], long ? "Long run" : "Warm enough to need water"); add("Water", ["flask"], "For the vest"); }
    else add("Carry", ["run-belt"], "Phone and keys");
  }
  add("Watch", ["watch"]);
  return out;
}

const runUse = plan => plan.effort === "race" ? "race" : plan.effort === "workout" ? "speed" : plan.miles >= 10 ? "long" : "easy";
// Owned gear that could fill a want, best first.
function options(want, items, c, plan) {
  const use = runUse(plan), score = it => {
    let s = -want.types.indexOf(it.type) * 10;
    if (it.favorite) s += 3;
    if (isTemp(it.temp) && c) s += c.feels >= it.temp[0] && c.feels <= it.temp[1] ? 6 : -Math.min(25, Math.min(Math.abs(c.feels - it.temp[0]), Math.abs(c.feels - it.temp[1])) + 5);
    if (c && c.wet && it.rain) s += 5;
    if (c && c.dark >= 10 && it.reflective) s += 4;
    if (plan.activity === "run" && category(it.type) === "Shoes" && it.use) s += it.use.includes(use) ? 8 : it.use.includes("race") ? -8 : -4;   // right use, then no stated use, then wrong use
    return s;
  };
  return items.filter(i => want.types.includes(i.type) && i.activities.includes(plan.activity)).map(i => [score(i), i]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
}
// Returns {conditions, dress, slots: [{slot, types, why, optional, item|null}]}
function recommend({plan, forecast, items, prefs}) {
  const P = {runsWarm: 0, vestMiles: 10, ...prefs}, indoor = plan.activity === "gym";
  const c = indoor ? null : conditions(forecast, plan);
  if (!indoor && !c) return null;
  const D = c ? dressTemp(c, plan, P) : null, taken = new Set();
  const slots = wants(c, plan, D, P).map(w => {
    const it = options(w, items, c, plan).find(i => !taken.has(i.id) ) || null;
    if (it) taken.add(it.id);
    return {...w, item: it};
  });
  return {conditions: c, dress: D, slots};
}

root.WardrobeActive = {ACTIVITIES, EFFORTS, CATEGORIES, TYPES, SHOE_USES, COLORS, label, category, validate, gear, parse, addDays, duration, conditions, dressTemp, options, recommend};
})(typeof window !== "undefined" ? window : globalThis);
