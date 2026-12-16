#!/usr/bin/env node
// Validates data/wardrobe.json, outfits.json, measurements.json and activewear.json against the rules in AGENTS.md.
// Usage: node scripts/validate.mjs          -> report problems, exit 1 on errors
//        node scripts/validate.mjs --fix    -> also rewrite the files in canonical format
import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import "../care.js";   // defines globalThis.WardrobeCare (shared with the site)
import "../active.js"; // defines globalThis.WardrobeActive (activewear types and rules, shared with the site)
const CARE = globalThis.WardrobeCare, ACTIVE = globalThis.WardrobeActive;

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const FIX = process.argv.includes("--fix");
const errors = [], warnings = [];
const err = (m) => errors.push(m), warn = (m) => warnings.push(m);

// Keep these in sync with app.js (GROUPS, SWATCH, SLOTS) — see AGENTS.md.
const GROUPS = ["Footwear","Shirts","Pants","Shorts","Sweaters","Outerwear","Tailoring","Belts","Ties","Accessories","Socks","Care"];
const COLOR_FAMILIES = ["brown","tan","white","black","navy","gray","charcoal","olive","green","burgundy","salmon","coral","gold","lightblue","blue","silver"];
const FORMALITY = ["casual","work","dressy"];
const SEASONS = ["spring","summer","fall","winter"];
const SLOT_GROUPS = {
  top: ["Shirts"], bottom: ["Pants","Shorts"], shoes: ["Footwear"], belt: ["Belts"],
  mid: ["Sweaters","Outerwear"], outer: ["Outerwear"], jacket: ["Tailoring"], suit: ["Tailoring"],
  tie: ["Ties"], watch: ["Accessories"], extra: ["Accessories"], socks: ["Socks"], care: ["Care"],
};
const KINDS = { top: ["tee","polo","dress","ocbd","casual-ls","ss"], bottom: ["chino","trouser","jogger","shorts"], shoes: ["dress","sneaker","boot"], mid: ["hoodie"] };
const KIND_REQUIRED = ["top","bottom","shoes"];
const ZERO_WARMTH = ["belt","tie","watch","extra","socks"];
const REQUIRED = { id:"string", group:"string", sub:"string", brand:"string", name:"string", color:"string", colorFamily:"string", size:"string", slot:"string", formality:"array", seasons:"array", warmth:"number" };
// Care items (lint rollers, polish, brushes) aren't worn, so they skip the outfit fields.
const CARE_REQUIRED = { id:"string", group:"string", sub:"string", brand:"string", name:"string", slot:"string" };
const CARE_OPTIONAL = { color:"string", colorFamily:"string", size:"string" };
const NOT_FOR_CARE = ["formality","seasons","warmth","kind","collared","pattern","accent","logo","leather","tone","suede","braided","leatherSole","severeOnly","metal","square","weatherproof","care","separates","activeOnly"];
const OPTIONAL = { kind:"string", photo:"string|null", source:"string", note:"string", fabric:"string", care:"object", separates:"true", collared:"true", pattern:"true", accent:"true", logo:"true",
  leather:"string", tone:"number", suede:"true", braided:"true", leatherSole:"true", severeOnly:"true", metal:"true", square:"true",
  weatherproof:"array", removed:"true", activeOnly:"true", added:"string", hex:"string" };
const typeOf = (v) => v === null ? "null" : Array.isArray(v) ? "array" : typeof v;
const okType = (v, spec) => spec === "true" ? v === true : spec.split("|").includes(typeOf(v));

function load(rel) {
  const p = join(ROOT, rel);
  const raw = readFileSync(p, "utf8");
  try { return { raw, data: JSON.parse(raw), path: p }; }
  catch (e) { err(`${rel}: not valid JSON (${e.message})`); return { raw, data: null, path: p }; }
}
const canonical = (d) => JSON.stringify(d, null, 1) + "\n";

// ---------- wardrobe.json ----------
const W = load("data/wardrobe.json");
const AW = load("data/activewear.json");
const ids = new Map();
if (W.data) {
  const d = W.data;
  if (typeof d.updated !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d.updated)) err(`wardrobe.json: "updated" must be YYYY-MM-DD`);
  if (!Array.isArray(d.items)) err(`wardrobe.json: "items" must be an array`);
  for (const k of Object.keys(d)) if (!["updated","items"].includes(k)) warn(`wardrobe.json: unexpected top-level key "${k}"`);
  (d.items || []).forEach((it, n) => {
    const where = `item #${n} (${it?.id ?? "no id"} ${it?.brand ?? ""} ${it?.name ?? ""})`.replace(/\s+/g, " ");
    if (typeOf(it) !== "object") return err(`${where}: not an object`);
    const care = it.slot === "care";
    const req = care ? CARE_REQUIRED : REQUIRED;
    for (const [k, t] of Object.entries(req)) {
      if (!(k in it)) err(`${where}: missing "${k}"`);
      else if (typeOf(it[k]) !== t) err(`${where}: "${k}" must be ${t}`);
    }
    for (const k of Object.keys(it)) {
      if (k in req) continue;
      if (care && NOT_FOR_CARE.includes(k)) { err(`${where}: care items don't use "${k}"; remove it`); continue; }
      if (care && k in CARE_OPTIONAL) { if (typeOf(it[k]) !== CARE_OPTIONAL[k]) err(`${where}: "${k}" must be ${CARE_OPTIONAL[k]}`); continue; }
      if (!(k in OPTIONAL)) err(`${where}: unknown field "${k}" (add it to AGENTS.md + validate.mjs + app.js first, or remove it)`);
      else if (!okType(it[k], OPTIONAL[k])) err(`${where}: "${k}" has the wrong type (${OPTIONAL[k] === "true" ? "only `true` or omit it" : OPTIONAL[k]})`);
    }
    if (typeof it.id === "string") {
      if (!/^(\d{3,}|c[a-z0-9]{4,})$/.test(it.id)) err(`${where}: id must be 3+ digits (e.g. "103") or "c" + base36 (site-added)`);
      if (ids.has(it.id)) err(`${where}: duplicate id (also item #${ids.get(it.id)})`);
      ids.set(it.id, n);
    }
    if (it.hex !== undefined && !/^#[0-9a-f]{6}$/.test(it.hex)) err(`${where}: hex must look like "#3e2921" (lowercase)`);
    if (it.name === "") err(`${where}: name is empty`);
    if (it.group && !GROUPS.includes(it.group)) err(`${where}: group "${it.group}" not one of ${GROUPS.join(", ")}`);
    if (it.colorFamily && !COLOR_FAMILIES.includes(it.colorFamily)) err(`${where}: colorFamily "${it.colorFamily}" not one of ${COLOR_FAMILIES.join(", ")}`);
    if (it.slot && !SLOT_GROUPS[it.slot]) err(`${where}: slot "${it.slot}" not one of ${Object.keys(SLOT_GROUPS).join(", ")}`);
    else if (it.slot && it.group && !SLOT_GROUPS[it.slot].includes(it.group)) err(`${where}: slot "${it.slot}" doesn't belong in group "${it.group}" (expected ${SLOT_GROUPS[it.slot].join(" or ")})`);
    if (Array.isArray(it.formality)) {
      if (!it.formality.length) err(`${where}: formality is empty`);
      it.formality.forEach(f => FORMALITY.includes(f) || err(`${where}: formality "${f}" invalid`));
      if (new Set(it.formality).size !== it.formality.length) err(`${where}: formality has duplicates`);
      if (it.formality.join() !== FORMALITY.filter(f => it.formality.includes(f)).join()) warn(`${where}: formality not in canonical order (casual, work, dressy)`);
    }
    if (Array.isArray(it.seasons)) {
      if (!it.seasons.length) err(`${where}: seasons is empty`);
      it.seasons.forEach(s => SEASONS.includes(s) || err(`${where}: season "${s}" invalid`));
      if (it.seasons.join() !== SEASONS.filter(s => it.seasons.includes(s)).join()) warn(`${where}: seasons not in canonical order (spring, summer, fall, winter)`);
    }
    if (typeof it.warmth === "number") {
      if (it.warmth < 0 || it.warmth > 12) err(`${where}: warmth ${it.warmth} out of range 0–12`);
      if (ZERO_WARMTH.includes(it.slot) && it.warmth !== 0) err(`${where}: ${it.slot} must have warmth 0`);
    }
    if (KIND_REQUIRED.includes(it.slot) && !it.kind) err(`${where}: ${it.slot} needs a "kind" (${KINDS[it.slot].join(", ")})`);
    if (it.kind) {
      if (!KINDS[it.slot]) err(`${where}: "kind" isn't used for slot ${it.slot}; remove it`);
      else if (!KINDS[it.slot].includes(it.kind)) err(`${where}: kind "${it.kind}" invalid for ${it.slot} (${KINDS[it.slot].join(", ")})`);
    }
    if (it.slot === "top") {
      const shouldCollar = ["dress","ocbd","casual-ls"].includes(it.kind);
      if (shouldCollar && !it.collared) err(`${where}: kind ${it.kind} must have "collared": true`);
      if (!shouldCollar && it.collared) err(`${where}: kind ${it.kind} shouldn't be collared (ties check depends on it)`);
    }
    if (it.slot === "bottom" && it.group === "Shorts" && it.kind !== "shorts") err(`${where}: items in Shorts need kind "shorts"`);
    if (it.leather !== undefined) {
      if (!["brown","black"].includes(it.leather)) err(`${where}: leather must be "brown" or "black"`);
      if (!["shoes","belt","watch"].includes(it.slot)) err(`${where}: leather only applies to shoes, belts and watches`);
      if (["shoes","belt"].includes(it.slot) && ![1,2,3].includes(it.tone)) err(`${where}: leather ${it.slot} need tone 1 (light), 2 (mid) or 3 (dark)`);
    }
    if (it.tone !== undefined && it.leather === undefined) err(`${where}: tone without leather`);
    if (it.tone !== undefined && it.slot === "watch") err(`${where}: watches don't use tone`);
    if (it.suede && !["shoes","belt"].includes(it.slot)) err(`${where}: suede only applies to shoes and belts`);
    if (it.braided && it.slot !== "belt") err(`${where}: braided only applies to belts`);
    if (it.severeOnly && it.slot !== "shoes") err(`${where}: severeOnly only applies to shoes`);
    if (it.leatherSole && it.slot !== "shoes") err(`${where}: leatherSole only applies to shoes`);
    if (it.separates && it.slot !== "suit") err(`${where}: separates only applies to suits`);
    if (it.square && it.slot !== "extra") err(`${where}: square only applies to extras (pocket squares)`);
    if (Array.isArray(it.weatherproof)) {
      if (!it.weatherproof.length) err(`${where}: weatherproof is empty; omit it instead`);
      it.weatherproof.forEach(w => ["rain","snow"].includes(w) || err(`${where}: weatherproof "${w}" invalid (rain, snow)`));
      if (!["outer","shoes"].includes(it.slot)) warn(`${where}: weatherproof is only read for outerwear and shoes`);
    }
    if (it.added !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(it.added)) err(`${where}: added must be YYYY-MM-DD`);
    if (typeof it.photo === "string") {
      if (it.photo.startsWith("data:")) err(`${where}: photo is an inline data URL; save it as images/<id>.webp (scripts/add_photo.py)`);
      else if (!/^images\/[A-Za-z0-9_-]+\.(webp|jpg|png)$/.test(it.photo)) err(`${where}: photo must look like images/<id>.webp`);
      else if (!existsSync(join(ROOT, it.photo))) err(`${where}: photo file ${it.photo} doesn't exist`);
      else if (!it.photo.startsWith(`images/${it.id}.`)) warn(`${where}: photo filename should match its id (images/${it.id}.webp)`);
    } else if (it.photo === undefined) err(`${where}: missing "photo" (use null when there is none)`);
    else if (!it.removed) warn(`${where}: no photo`);
    if (it.source !== undefined && !/^https?:\/\//.test(it.source)) err(`${where}: source must be a URL`);
    if (it.care !== undefined) { CARE.validate(it.care, where, err); if (!CARE.LAUNDRY_GROUPS.includes(it.group) && !it.square) err(`${where}: care only applies to washable groups (${CARE.LAUNDRY_GROUPS.join(", ")}, pocket squares)`); }
  });
  // orphan images
  const used = new Set((d.items || []).concat(AW.data?.items || []).map(i => i.photo).filter(Boolean));
  for (const f of readdirSync(join(ROOT, "images"))) if (!used.has(`images/${f}`)) warn(`images/${f} isn't used by any item`);
  if (W.raw !== canonical(d)) (FIX ? warn : err)(`wardrobe.json isn't in canonical format${FIX ? " (fixed)" : " (run: node scripts/validate.mjs --fix)"}`);
  if (FIX) writeFileSync(W.path, canonical(d));
}

// ---------- outfits.json ----------
const O = load("data/outfits.json");
const SLOT_KEYS = ["outer","jacket","mid","top","tie","bottom","belt","shoes","socks","watch","extra"];
const ACCEPT = { outer:["outer"], jacket:["jacket","suit"], mid:["mid"], top:["top"], tie:["tie"], bottom:["bottom"], belt:["belt"], shoes:["shoes"], socks:["socks"], watch:["watch"], extra:["extra"] };
if (O.data) {
  if (!Array.isArray(O.data)) err("outfits.json must be an array");
  const byId = W.data ? Object.fromEntries(W.data.items.map(i => [i.id, i])) : {};
  const seen = new Set();
  (Array.isArray(O.data) ? O.data : []).forEach((o, n) => {
    const where = `outfit #${n} (${o?.id ?? "no id"} "${o?.name ?? ""}")`;
    if (typeOf(o) !== "object") return err(`${where}: not an object`);
    if (typeof o.id !== "string" || !o.id) err(`${where}: needs a string id`);
    else if (seen.has(o.id)) err(`${where}: duplicate id`); else seen.add(o.id);
    if (typeof o.name !== "string") err(`${where}: needs a name`);
    if (!FORMALITY.includes(o.occ)) err(`${where}: occ must be casual, work or dressy`);
    if (o.season !== undefined && !SEASONS.includes(o.season)) err(`${where}: season invalid`);
    if (o.weather !== undefined && !["clear","rain","snow"].includes(o.weather)) err(`${where}: weather invalid`);
    if (o.temp !== undefined && !(Number.isInteger(o.temp) && o.temp >= 10 && o.temp <= 100)) err(`${where}: temp must be an integer 10–100`);
    if (typeOf(o.items) !== "object") return err(`${where}: items must be an object of slot -> id`);
    for (const [slot, v] of Object.entries(o.items)) {
      if (!SLOT_KEYS.includes(slot)) { err(`${where}: unknown slot "${slot}"`); continue; }
      const list = slot === "extra" ? (Array.isArray(v) ? v : (err(`${where}: extra must be an array`), [])) : [v];
      for (const id of list) {
        const it = byId[id];
        if (!it) err(`${where}: ${slot} references missing item "${id}"`);
        else {
          if (!ACCEPT[slot].includes(it.slot)) err(`${where}: item ${id} (slot ${it.slot}) can't go in ${slot}`);
          if (it.removed) warn(`${where}: uses removed item ${id} (${it.name})`);
        }
      }
    }
    if (byId[o.items.jacket]?.slot === "suit" && o.items.bottom) err(`${where}: suit outfits must not also have bottom`);
  });
  if (O.raw !== canonical(O.data)) (FIX ? warn : err)(`outfits.json isn't in canonical format${FIX ? " (fixed)" : " (run: node scripts/validate.mjs --fix)"}`);
  if (FIX) writeFileSync(O.path, canonical(O.data));
}

// ---------- measurements.json ----------
const M = load("data/measurements.json");
if (M.data) {
  const m = M.data, where = "measurements.json";
  if (typeof m.updated !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(m.updated)) err(`${where}: "updated" must be YYYY-MM-DD`);
  const row = (r, ctx) => {
    if (typeOf(r) !== "object" || typeof r.label !== "string" || !r.label) return err(`${where}: ${ctx}: each row needs a label`);
    const vals = ["in", "lb", "value"].filter(k => k in r);
    if (vals.length !== 1) return err(`${where}: ${ctx} "${r.label}": give exactly one of in, lb or value`);
    if ("in" in r && !(typeof r.in === "number" || (Array.isArray(r.in) && r.in.length === 2 && r.in.every(n => typeof n === "number") && r.in[0] <= r.in[1]))) err(`${where}: ${ctx} "${r.label}": in must be a number or [min, max] in inches`);
    if ("lb" in r && typeof r.lb !== "number") err(`${where}: ${ctx} "${r.label}": lb must be a number`);
    if ("value" in r && typeof r.value !== "string") err(`${where}: ${ctx} "${r.label}": value must be text`);
    if (r.format !== undefined && r.format !== "height") err(`${where}: ${ctx} "${r.label}": format can only be "height"`);
  };
  const rows = (list, ctx) => Array.isArray(list) ? list.forEach(r => row(r, ctx)) : err(`${where}: ${ctx} needs a rows array`);
  if (m.body) rows(m.body.rows, "body");
  (m.garments || []).forEach(g => typeof g.title === "string" ? rows(g.rows, g.title) : err(`${where}: each garment needs a title`));
  if (m.properCloth) { rows(m.properCloth.sizes, "properCloth.sizes"); rows(m.properCloth.estimated, "properCloth.estimated"); }
  if (m.feet) (m.feet.traits || []).forEach(t => {
    if (!Array.isArray(t.scale) || t.scale.length !== 3) err(`${where}: foot trait "${t.label}" needs a 3-step scale`);
    for (const k of ["left", "right"]) if (typeof t[k] !== "number" || t[k] < 0 || t[k] > 3) err(`${where}: foot trait "${t.label}" ${k} must be 0–3 (0–1 first box, 1–2 middle, 2–3 last)`);
  });
  if (m.summary !== undefined && !(Array.isArray(m.summary) && m.summary.every(x => typeOf(x) === "object" && typeof x.label === "string" && typeof x.text === "string"))) err(`${where}: summary must be a list of {label, text}`);
  for (const k of ["notes", "fitRules"]) if (m[k] !== undefined && !(Array.isArray(m[k]) && m[k].every(x => typeof x === "string"))) err(`${where}: ${k} must be a list of text`);
  if (M.raw !== canonical(m)) (FIX ? warn : err)(`${where} isn't in canonical format${FIX ? " (fixed)" : " (run: node scripts/validate.mjs --fix)"}`);
  if (FIX) writeFileSync(M.path, canonical(m));
}

// ---------- activewear.json ----------
if (AW.data) {
  const mainById = Object.fromEntries((W.data?.items || []).map(i => [i.id, i]));
  const r = ACTIVE.validate(AW.data, { mainById, photoExists: p => existsSync(join(ROOT, p)) });
  errors.push(...r.errors); warnings.push(...r.warnings);
  const shared = new Set((AW.data.shared || []).map(s => s.id));
  for (const i of W.data?.items || []) if (i.activeOnly && !i.removed && !shared.has(i.id)) err(`wardrobe.json: ${i.id} is activeOnly but isn't listed in activewear.json "shared", so it would show nowhere`);
  if (AW.raw !== canonical(AW.data)) (FIX ? warn : err)(`activewear.json isn't in canonical format${FIX ? " (fixed)" : " (run: node scripts/validate.mjs --fix)"}`);
  if (FIX) writeFileSync(AW.path, canonical(AW.data));
}

// ---------- app.js constants stay in sync ----------
try {
  const app = readFileSync(join(ROOT, "app.js"), "utf8");
  const g = app.match(/const GROUPS = (\[[^\]]*\])/);
  if (g && JSON.stringify(JSON.parse(g[1])) !== JSON.stringify(GROUPS)) err("GROUPS in app.js and scripts/validate.mjs differ");
  const sw = app.match(/const SWATCH = \{([^}]*)\}/);
  if (sw) { const keys = [...sw[1].matchAll(/(\w+):"/g)].map(m => m[1]); if (keys.join() !== COLOR_FAMILIES.join()) err("SWATCH keys in app.js and COLOR_FAMILIES in scripts/validate.mjs differ"); }
  // A second function with the same name silently replaces the first (this once blanked the Pack page).
  const fns = [...app.matchAll(/^(?:async )?function ([\w$]+)/gm)].map(m => m[1]), dup = [...new Set(fns.filter((n, i) => fns.indexOf(n) !== i))];
  if (dup.length) err(`app.js defines these functions twice: ${dup.join(", ")}`);
  const v = app.match(/const VERSION = "(\d+)"/)?.[1], html = readFileSync(join(ROOT, "index.html"), "utf8");
  const hv = [...html.matchAll(/\?v=(\d+)/g)].map(m => m[1]);
  if (!v || hv.length < 2 || hv.some(x => x !== v)) err(`VERSION in app.js (${v}) must match every ?v= in index.html (${hv.join(", ")})`);
} catch (e) { err(`couldn't check app.js/index.html: ${e.message}`); }

const items = W.data?.items || [];
console.log(`wardrobe.json: ${items.length} items (${items.filter(i => i.removed).length} removed), outfits.json: ${O.data?.length ?? "?"} outfits, activewear.json: ${AW.data?.items?.length ?? "?"} items + ${AW.data?.shared?.length ?? "?"} shared`);
warnings.forEach(w => console.log(`  warn   ${w}`));
errors.forEach(e => console.log(`  ERROR  ${e}`));
console.log(errors.length ? `\n${errors.length} error(s). Fix before committing.` : `\nOK${warnings.length ? ` (${warnings.length} warning(s))` : ""}`);
process.exit(errors.length ? 1 : 0);
