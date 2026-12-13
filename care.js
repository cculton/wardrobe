/* Laundry & care rules. Plain script shared by the site (window.WardrobeCare) and by
   scripts/care_profile.mjs (globalThis.WardrobeCare). No dependencies.

   Two layers, never mixed:
   - Label rules come from item.care (what the garment label or the maker says). Only these decide loads.
   - Where the label is silent, care comes from the fabric (fromFabric / effective). */
(function (root) {
"use strict";

const ENUM = {
  source:   ["label", "manufacturer", "unverified"],
  wash:     ["machine", "hand", "dry-clean", "no-wash"],
  temp:     ["cold", "warm", "hot"],
  cycle:    ["normal", "permanent-press", "gentle"],
  dry:      ["tumble", "line", "flat", "none"],
  heat:     ["low", "medium", "high", "none"],
  bleach:   ["any", "non-chlorine", "none"],
  iron:     ["low", "medium", "high", "none"],
  dryClean: ["ok", "no"],
};
const FLAGS = {
  "wash-separately": "Wash separately",
  "like-colors":     "Wash with like colors",
  "inside-out":      "Wash inside out",
  "close-zips":      "Close zips & fasteners",
  "no-softener":     "No fabric softener",
  "garment-bag":     "Use a mesh bag",
  "reshape":         "Reshape while damp",
  "remove-promptly": "Remove promptly",
};
const CARE_KEYS = ["source", "url", "text", "wash", "temp", "cycle", "dry", "heat", "bleach", "iron", "dryClean", "flags", "note"];
const SOURCE_LABEL = {label: "Label", manufacturer: "Maker", unverified: "Not verified", fabric: "Fabric", typical: "Typical"};
const WORDS = {
  wash: {machine: "Machine wash", hand: "Hand wash", "dry-clean": "Dry clean only", "no-wash": "Do not wash"},
  temp: {cold: "cold", warm: "warm", hot: "hot"},
  cycle: {normal: "normal cycle", "permanent-press": "permanent press", gentle: "gentle cycle"},
  dry: {tumble: "Tumble dry", line: "Hang / line dry", flat: "Lay flat to dry", none: "Do not tumble dry"},
  heat: {low: "low", medium: "medium", high: "high", none: "no heat"},
  bleach: {any: "Any bleach", "non-chlorine": "Non-chlorine bleach only", none: "Do not bleach"},
  iron: {low: "Iron low", medium: "Iron medium", high: "Iron high", none: "Do not iron"},
  dryClean: {ok: "Dry cleanable", no: "Do not dry clean"},
};
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;

// Which inventory items belong on the laundry page (not shoes, belts, watches, sunglasses or care tools).
const LAUNDRY_GROUPS = ["Shirts", "Pants", "Shorts", "Sweaters", "Outerwear", "Tailoring", "Ties", "Socks"];
const isLaundry = it => !it.removed && (LAUNDRY_GROUPS.includes(it.group) || (it.slot === "extra" && it.square));

/* ---------- validation (used by scripts/validate.mjs) ---------- */
function validate(care, where, err) {
  if (care === null || typeof care !== "object" || Array.isArray(care)) return err(`${where}: care must be an object`);
  for (const k of Object.keys(care)) if (!CARE_KEYS.includes(k)) err(`${where}: care.${k} isn't a care field (${CARE_KEYS.join(", ")})`);
  if (!care.source) err(`${where}: care.source is required (label, manufacturer or unverified)`);
  for (const [k, vals] of Object.entries(ENUM)) if (care[k] !== undefined && !vals.includes(care[k])) err(`${where}: care.${k} "${care[k]}" must be one of ${vals.join(", ")}`);
  if (care.flags !== undefined) {
    if (!Array.isArray(care.flags) || !care.flags.length) err(`${where}: care.flags must be a non-empty array (omit it if none)`);
    else care.flags.forEach(f => FLAGS[f] || err(`${where}: care.flag "${f}" must be one of ${Object.keys(FLAGS).join(", ")}`));
  }
  for (const k of ["text", "note", "url"]) if (care[k] !== undefined && (typeof care[k] !== "string" || !care[k].trim())) err(`${where}: care.${k} must be non-empty text (omit it if none)`);
  if (care.url !== undefined && !/^https?:\/\//.test(care.url)) err(`${where}: care.url must be a URL`);
  if (care.source === "manufacturer" && !care.url) err(`${where}: care from the maker needs care.url (the listing it came from)`);
  if (care.heat !== undefined && care.dry !== "tumble") err(`${where}: care.heat only applies when care.dry is "tumble"`);
  if (["dry-clean", "no-wash"].includes(care.wash) && (care.temp || care.cycle)) err(`${where}: dry-clean / no-wash items don't take care.temp or care.cycle`);
}

/* ---------- classification ---------- */
// One-line plain-English summary of what the label says.
function summary(c) {
  if (!c || !c.wash) return "";
  if (c.wash === "dry-clean" || c.wash === "no-wash") return WORDS.wash[c.wash];
  const w = `${WORDS.wash[c.wash]}${c.temp ? " " + WORDS.temp[c.temp] : ""}${c.cycle && c.cycle !== "normal" ? ", " + WORDS.cycle[c.cycle] : ""}`;
  const d = c.dry ? (c.dry === "tumble" ? `tumble dry${c.heat ? " " + WORDS.heat[c.heat] : ""}` : WORDS.dry[c.dry].toLowerCase()) : "";
  return [w, d].filter(Boolean).join(" · ");
}
function details(c) {
  if (!c) return [];
  const out = [];
  if (c.bleach) out.push(WORDS.bleach[c.bleach]);
  if (c.iron) out.push(WORDS.iron[c.iron]);
  if (c.dryClean) out.push(WORDS.dryClean[c.dryClean]);
  (c.flags || []).forEach(f => out.push(FLAGS[f]));
  return out;
}

// What's missing before an item can join a load. Empty = complete.
function missing(c) {
  if (!c) return ["care info"];
  if (!c.wash) return ["wash method"];
  if (c.wash === "dry-clean" || c.wash === "no-wash") return [];
  const m = [];
  if (c.wash === "machine" && !c.temp) m.push("water temperature");
  if (!c.dry) m.push("drying method");
  return m;
}

// Section an item lands in. Only the label decides this.
function sectionOf(c) {
  if (missing(c).length) return "unknown";
  if (c.wash === "dry-clean" || c.wash === "no-wash") return "pro";
  if (c.wash === "hand" || c.cycle === "gentle") return "delicate";
  const t = c.temp || "cold";
  return `${t}-${c.dry === "tumble" ? "tumble" : "hang"}`;
}
const SECTION_TITLE = s => s === "unknown" ? "Care unknown"
  : s === "pro" ? "Professional / specialty care"
  : s === "delicate" ? "Delicate / hand wash"
  : `${cap(s.split("-")[0])} wash + ${s.endsWith("tumble") ? "tumble dry" : "hang dry"}`;
const SECTION_ORDER = ["cold-tumble", "cold-hang", "warm-tumble", "warm-hang", "hot-tumble", "hot-hang", "delicate", "pro", "unknown"];

/* ---------- best-practice lanes ---------- */
// Color lanes: whites, lights, darks. Dye from darks and mid tones can grey whites.
const COLOR_LANE = {white: "whites", lightblue: "lights", tan: "lights", silver: "lights", gray: "lights", salmon: "lights", coral: "lights", gold: "lights"};
const colorLane = it => COLOR_LANE[it.colorFamily] || "darks";
const LANE_TITLE = {whites: "Whites", lights: "Lights", darks: "Darks"};

// Lint: fleece, terry and sweatshirts shed; synthetics and stretch fabrics grab lint. Keep them apart.
const SYNTH = /^(\d+%\s*)?(recycled\s+)?(polyester|nylon|elastomultiester|polyamide|spandex|elastane|lycra|acrylic)/i;
function lintLane(it) {
  const f = (it.fabric || "").toLowerCase();
  if (/terry|fleece|sweatshirt/.test(f) || /hoodie|sweatshirt|fleece|jogger/i.test(`${it.name} ${it.sub}`) || it.kind === "hoodie") return "shedder";
  if (SYNTH.test(f.replace(/^shell\s*/, ""))) return "magnet";
  return "neutral";
}
const stretchy = it => /elastane|spandex|lycra|elastomultiester/i.test(it.fabric || "");
const isWoolish = it => /wool|merino|cashmere/i.test(it.fabric || "");


/* ---------- care from fabric ---------- */
// When the label or maker gives nothing (or only part), care is worked out from the fabric using standard
// laundering practice. Conservative on purpose: when fibers disagree, the most delicate one sets the rule.
// Uses item.fabric first, then fabric words in the item's name ("linen", "corduroy", "cotton hoodie"…).
// Returns {wash, temp, cycle, dry, heat, flags, basis} or null when there's no fabric signal.
function fromFabric(it) {
  const f = (it.fabric || "").toLowerCase(), nm = `${it.name} ${it.sub}`.toLowerCase().replace(/button-down/g, "bd"), all = `${f} ${nm}`;
  const r = (basis, c) => ({...c, basis});
  const machine = (basis, temp, cycle, dry, heat, flags) => r(basis, {wash: "machine", temp, cycle, dry, ...(dry === "tumble" ? {heat} : {}), ...(flags && flags.length ? {flags} : {})});
  const fiber = /silk/.test(all) ? "silk" : /cashmere/.test(all) ? "wool-cashmere" : /merino/.test(all) ? "merino" : /wool/.test(all) ? "wool" : /linen/.test(all) ? "linen" : /cotton/.test(all) ? "cotton" : "";
  if (it.group === "Tailoring") return r(`Tailored ${fiber ? fiber + " " : ""}jacket: canvas, lining and shoulders don't survive a washer`, {wash: "dry-clean"});
  if (it.group === "Ties") return fiber ? r(`${cap(fiber)} tie: interlining and shape need a cleaner`, {wash: "dry-clean"}) : null;
  if (/silk/.test(all)) return r("Silk", {wash: "dry-clean"});
  if (/cashmere|wool|merino/.test(all)) {
    if (it.slot === "outer" || it.kind === "trouser" || /flannel|overcoat|coat/.test(all)) return r(`${cap(fiber)} ${it.slot === "outer" ? "coat" : "trousers"}: dry clean to keep shape and finish`, {wash: "dry-clean"});
    return r(`${cap(fiber)} knit: cold hand wash (or wool cycle), never tumble`, {wash: "hand", temp: "cold", dry: "flat", flags: ["reshape"]});
  }
  if (/\bdown\b/.test(all)) return machine("Down fill: tumble low so it lofts back", "cold", "gentle", "tumble", "low", ["close-zips"]);
  if (/primaloft|insulat|puffer|quilted/.test(all)) return machine("Synthetic insulation", "cold", "gentle", "tumble", "low", ["close-zips"]);
  if (it.sub === "Swim" || /swim|two-in-one/.test(nm)) return machine("Quick-dry polyester/elastane: heat breaks down elastane", "cold", "normal", "line", null, []);
  if (/linen/.test(all)) return it.square ? r("Linen pocket square", {wash: "hand", temp: "cold", dry: "line"}) : machine("Linen: cold, gentle, air dry to avoid shrinking and creasing", "cold", "gentle", "line", null, []);
  if (/rayon|bamboo|viscose|modal/.test(all)) return machine("Rayon/bamboo: weak when wet, shrinks with heat", "cold", "gentle", "line", null, []);
  if (SYNTH.test(f.replace(/^shell\s*/, ""))) return machine("Synthetic performance blend: cold, low heat, no softener", "cold", "normal", "tumble", "low", ["like-colors", "no-softener"]);
  if (/lyocell|tencel/.test(all)) return machine("Lyocell blend: cold and gentle", "cold", "gentle", "line", null, []);
  if (/terry|fleece|sweatshirt|hoodie|doubleweave/.test(all) && /cotton|terry|fleece|doubleweave/.test(all)) return machine("Cotton fleece / terry: cold, inside out, low heat", "cold", "normal", "tumble", "low", ["inside-out", "like-colors"]);
  if (/canvas|duck/.test(all) || (it.slot === "outer" && /cotton|twill|corduroy|field jacket|harrington/.test(all))) return machine("Cotton jacket: cold, hang dry so shell and lining don't shrink unevenly", "cold", "normal", "line", null, ["close-zips", "inside-out"]);
  if (/cotton|supima|oxford|chambray|corduroy|twill|piqu|poplin|denim|stratusoft/.test(all)) {
    const stretch = /elastane|spandex/.test(f), cord = /corduroy/.test(all);
    return machine(`${stretch ? "Stretch cotton" : cord ? "Cotton corduroy" : "Cotton"}: cold, tumble low to limit shrinking${stretch ? " and protect the stretch" : ""}`, "cold", "normal", "tumble", "low", [...(cord || stretch ? ["inside-out"] : []), "like-colors"]);
  }
  return null;
}


// Last resort when there's no label and no fabric: typical care for that kind of item.
function typical(it) {
  const nm = `${it.name} ${it.sub}`.toLowerCase(), m = (basis, temp, cycle, dry, heat, flags) => ({wash: "machine", temp, cycle, dry, ...(dry === "tumble" ? {heat} : {}), ...(flags ? {flags} : {}), basis});
  if (it.group === "Ties" || it.group === "Tailoring") return {wash: "dry-clean", basis: "Typical for ties and tailoring"};
  if (it.square) return {wash: "hand", temp: "cold", dry: "line", basis: "Typical for pocket squares"};
  if (it.slot === "outer") return m("Typical for jackets", "cold", "gentle", "line", null, ["close-zips"]);
  if (it.kind === "hoodie" || /jogger|sweat/.test(nm)) return m("Typical for sweats", "cold", "normal", "tumble", "low", ["inside-out"]);
  if (it.slot === "mid") return m("Typical for knits", "cold", "gentle", "flat", null);
  return m(`Typical for ${it.group.toLowerCase()}`, "cold", "normal", "tumble", "low");
}

// Care the page actually uses: label/maker fields win; fabric fills only what they leave out.
// If the label names a different wash method, nothing is borrowed from fabric.
function effective(it, label) {
  let inf = fromFabric(it), kind = "fabric";
  if (!inf) { inf = typical(it); kind = "typical"; }
  if (label && !missing(label).length) return {...label, inferred: []};
  if (!inf) return label ? {...label, inferred: []} : null;
  if (!label || !label.wash) {
    const base = {...inf, source: label ? label.source : kind, inferred: Object.keys(inf).filter(k => k !== "basis")};
    if (label) for (const k of Object.keys(label)) if (label[k] !== undefined) base[k] = label[k];
    if (!label) base.source = kind;
    return base;
  }
  const sameWash = label.wash === inf.wash;
  const out = {...label, inferred: [], basis: inf.basis};
  for (const k of (sameWash ? ["temp", "cycle", "dry", "heat"] : ["dry", "heat"])) if (out[k] === undefined && inf[k] !== undefined && !(k === "heat" && (out.dry || inf.dry) !== "tumble")) { out[k] = inf[k]; out.inferred.push(k); }
  if (out.dry !== "tumble") delete out.heat;
  if (sameWash && inf.flags) { const add = inf.flags.filter(x => !(out.flags || []).includes(x)); if (add.length) { out.flags = [...(out.flags || []), ...add]; out.inferred.push("flags"); } }
  return out;
}

/* ---------- loads ---------- */
// careOf(it) returns the item's label care (with any local edits already applied by the caller).
function plan(items, labelOf) {
  const careOf = it => effective(it, labelOf(it));
  const sections = {}, exceptions = {alone: [], pull: [], check: []};
  const add = (sec, load, it) => {
    sections[sec] = sections[sec] || new Map();
    if (!sections[sec].has(load.key)) sections[sec].set(load.key, {...load, items: []});
    sections[sec].get(load.key).items.push(it);
  };
  for (const it of items) {
    const c = careOf(it), sec = sectionOf(c);
    if (sec === "unknown" || sec === "pro") {
      add(sec, {key: sec, title: SECTION_TITLE(sec)}, it);
      if (c && c.source === "unverified") exceptions.check.push(it);
      continue;
    }
    const color = colorLane(it), lint = lintLane(it);
    const alone = (c.flags || []).includes("wash-separately");
    const cycle = c.cycle || "normal", temp = c.wash === "hand" ? "hand" : (c.temp || "cold");
    // Wash key: everything that must match to share a drum. Lint only splits shedders from the rest.
    const washKey = [c.wash, temp, cycle, color, lint === "shedder" ? "shedder" : "any"].join("|");
    const heat = c.dry === "tumble" ? (c.heat || "medium") : c.dry;
    const key = alone ? `alone:${it.id}` : `${washKey}|${heat}`;
    const bits = [LANE_TITLE[color], c.wash === "hand" ? "hand wash" : cycle !== "normal" ? WORDS.cycle[cycle] : null,
      lint === "shedder" ? "sweats & fleece" : null,
      c.dry === "tumble" ? `tumble ${WORDS.heat[heat]}` : c.dry === "flat" ? "lay flat" : c.dry === "line" ? "hang dry" : "no tumble"].filter(Boolean);
    add(sec, {key, washKey: alone ? null : washKey, title: alone ? `Wash alone · ${LANE_TITLE[color]}` : bits.join(" · "), alone, dry: c.dry, heat}, it);
    if (alone) exceptions.alone.push(it);
    if (c.source === "unverified") exceptions.check.push(it);
  }
  // Cross-links: loads that share a wash but dry differently. Hang/flat items are "pull before drying".
  const loads = [];
  for (const [sec, m] of Object.entries(sections)) for (const l of m.values()) { l.section = sec; loads.push(l); }
  for (const l of loads) {
    l.shareWith = l.washKey ? loads.filter(o => o !== l && o.washKey === l.washKey) : [];
    if (l.dry !== "tumble" && l.shareWith.some(o => o.dry === "tumble")) l.items.forEach(it => exceptions.pull.push(it));
  }
  for (const l of loads) l.tips = tips(l.items, careOf, l);
  for (const l of loads) l.fromFabric = l.items.filter(i => (careOf(i) || {}).inferred?.length).length;
  const ordered = SECTION_ORDER.filter(s => sections[s]).map(s => ({id: s, title: SECTION_TITLE(s), loads: [...sections[s].values()]}));
  return {sections: ordered, exceptions, loads};
}

// Tips for a load: label flags first (marked label), then best practice (marked tip). Never relaxes a label.
function tips(items, careOf, load) {
  if (!load.washKey && !load.alone) return [];
  const label = new Set(), bp = new Set();
  items.forEach(it => (careOf(it).flags || []).forEach(f => f !== "wash-separately" && label.add(FLAGS[f])));
  if (items.some(stretchy) || items.some(i => lintLane(i) === "magnet")) bp.add("Skip fabric softener: it coats stretch and performance fibers");
  if (load.dry === "tumble" && items.some(stretchy)) bp.add("Don't over-dry: high heat wears out stretch");
  if (colorLane(items[0]) === "darks") bp.add("Turn darks inside out to slow fading");
  if (colorLane(items[0]) === "whites") bp.add("Keep whites with whites; one dark piece can grey the load");
  if (items.some(i => i.slot === "outer" || /zip/i.test(i.name))) bp.add("Close zips and fasten hooks first");
  if (items.some(isWoolish)) bp.add("Wool: cold, wool or gentle cycle, lay flat, never wring");
  if (items.some(i => i.slot === "top" && i.collared) && load.dry !== "flat") bp.add("Hang shirts right away to cut ironing");
  if (lintLane(items[0]) === "shedder") bp.add("Lint shedders: keep away from performance and dark synthetic pieces");
  return [...[...label].map(t => ({t, from: "label"})), ...[...bp].map(t => ({t, from: "tip"}))];
}

/* ---------- best-practice guess for items with no label data ---------- */
// Clearly marked as a guess; never used to place an item in a load.
function guess(it) {
  const f = (it.fabric || "").toLowerCase(), n = `${it.name} ${it.sub}`.toLowerCase();
  if (it.group === "Tailoring") return "Spot clean or dry clean; don't machine wash tailoring";
  if (it.group === "Ties") return "Spot clean or dry clean; don't wash";
  if (/down/.test(f + n)) return "Usually: gentle cold wash, tumble low with dryer balls; check label";
  if (/cashmere|wool|merino/.test(f)) return "Usually: cold wool or gentle cycle (or hand wash), lay flat";
  if (/linen/.test(f)) return "Usually: cold gentle wash, hang dry";
  if (it.group === "Outerwear" && it.slot === "outer") return "Check the label; coats and shells vary a lot";
  if (SYNTH.test(f) || /performance|tech|everywear|warpstreme|utilitech/.test(n)) return "Usually: cold, like colors, no softener, hang or tumble low";
  if (/hoodie|sweatshirt|jogger|crewneck/.test(n)) return "Usually: cold, inside out, with other sweats; tumble low";
  if (it.group === "Socks") return "Usually: cold or warm, tumble low";
  return "Usually: cold, like colors, tumble low or hang";
}

/* ---------- routine profile (for shopping agents) ---------- */
function profile(items, careOf) {
  const p = plan(items, careOf), count = {};
  for (const s of p.sections) count[s.id] = s.loads.reduce((a, l) => a + l.items.length, 0);
  return {count, sections: p.sections.map(s => ({id: s.id, title: s.title, loads: s.loads.map(l => ({title: l.title, n: l.items.length}))}))};
}
// Compare a candidate purchase with the routine. Returns plain sentences.
function compare(candidate, items, careOf) {
  const label = candidate.care, c = effective(candidate, label), before = profile(items, careOf).count;
  if (!c || missing(c).length) return {verdict: "unknown", lines: ["No care instructions in the listing and no fabric to go on; check the label before treating it as easy care."]};
  const sec = sectionOf(c), title = SECTION_TITLE(sec), lines = [];
  const n = before[sec] || 0;
  if (sec === "cold-tumble") lines.push(`Fits your main routine: cold wash + tumble dry (${n} items already).`);
  else if (sec === "pro") lines.push(`Adds a dry-clean / specialty item (${n} now). That's a cost and errand per wear cycle.`);
  else if (sec.endsWith("hang")) lines.push(`Would add a hang-dry item (${n} now${before["cold-tumble"] ? `; it can share a cold wash but must be pulled before drying` : ""}).`);
  else if (sec === "delicate") lines.push(`Would add a delicate / hand-wash item (${n} now).`);
  else lines.push(`Lands in "${title}" (${n} items now).`);
  if ((c.flags || []).includes("wash-separately")) lines.push("Label says wash separately: one more solo load until it stops bleeding.");
  if (!label || missing(label).length) lines.push(`No verified care instructions in the listing; this is based on its fabric (${c.basis}).`);
  else if (c.source === "unverified") lines.push("Care wasn't verified from a label or the maker.");
  return {verdict: sec, title, lines};
}

root.WardrobeCare = {ENUM, FLAGS, CARE_KEYS, SOURCE_LABEL, WORDS, LAUNDRY_GROUPS, isLaundry, validate, summary, details, missing,
  sectionOf, SECTION_TITLE, plan, guess, fromFabric, typical, effective, profile, compare, colorLane, lintLane};
})(typeof window !== "undefined" ? window : globalThis);
