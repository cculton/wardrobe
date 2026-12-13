#!/usr/bin/env node
// Laundry routine profile, and how a possible purchase would fit it. Uses the same rules as the site (care.js).
// Usage:
//   node scripts/care_profile.mjs                       -> the owner's current laundry routine
//   node scripts/care_profile.mjs --candidate '<json>'  -> compare a purchase, e.g.
//     '{"name":"Linen shirt","group":"Shirts","colorFamily":"white","care":{"source":"manufacturer","url":"https://…","wash":"machine","temp":"cold","dry":"line"}}'
//   Leave "care" out (or incomplete) when the listing has no verified care instructions.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import "../care.js";
const C = globalThis.WardrobeCare;
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const items = JSON.parse(readFileSync(join(ROOT, "data/wardrobe.json"), "utf8")).items.filter(C.isLaundry);
const careOf = i => i.care;

const i = process.argv.indexOf("--candidate");
if (i > 0) {
  const cand = JSON.parse(process.argv[i + 1]);
  if (cand.care) { const errs = []; C.validate(cand.care, "candidate", m => errs.push(m)); if (errs.length) { console.log(errs.join("\n")); process.exit(1); } }
  const r = C.compare(cand, items, careOf);
  console.log(r.lines.join("\n"));
  console.log("\nTreat care burden as a tradeoff, not a dealbreaker, unless the owner has made it a requirement.");
} else {
  const p = C.profile(items, careOf), total = items.length, known = total - (p.count.unknown || 0);
  console.log(`Laundry routine: ${total} washable pieces, ${known} with care info (${p.count.unknown || 0} not captured yet).`);
  for (const s of p.sections) console.log(`- ${s.title}: ${s.loads.reduce((a, l) => a + l.n, 0)}${s.id === "unknown" ? "" : "  (" + s.loads.map(l => `${l.title} ${l.n}`).join("; ") + ")"}`);
  if ((p.count.unknown || 0) > known) console.log("\nMost items have no captured care yet, so the routine above is partial. Say so when comparing a purchase.");
}
