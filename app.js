/* Wardrobe — closet + outfit builder. Plain JS, no build step. */
(() => {
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

const GROUPS = ["Footwear","Shirts","Pants","Shorts","Sweaters","Outerwear","Tailoring","Belts","Ties","Accessories","Socks"];
const SWATCH = {brown:"#7a5234",tan:"#c9a77c",white:"#fbfbfa",black:"#1b1b1b",navy:"#1f2b45",gray:"#a3a29e",charcoal:"#45474a",
  olive:"#6b6b3e",green:"#3e5a43",burgundy:"#6e1f2c",salmon:"#e59a83",coral:"#e2725b",gold:"#c58c2e",lightblue:"#a9c4e0",blue:"#4d7ab3",silver:"#c4c4c4"};
const SLOTS = [
  {key:"outer",  label:"Outerwear",       accept:["outer"]},
  {key:"jacket", label:"Jacket / Suit",   accept:["jacket","suit"]},
  {key:"mid",    label:"Sweater / Hoodie",accept:["mid"]},
  {key:"top",    label:"Shirt",           accept:["top"]},
  {key:"tie",    label:"Tie",             accept:["tie"]},
  {key:"bottom", label:"Pants / Shorts",  accept:["bottom"]},
  {key:"belt",   label:"Belt",            accept:["belt"]},
  {key:"shoes",  label:"Shoes",           accept:["shoes"]},
  {key:"socks",  label:"Socks",           accept:["socks"]},
  {key:"watch",  label:"Watch",           accept:["watch"]},
  {key:"extra",  label:"Extras",          accept:["extra"], multi:true},
];
const FLOW = ["top","bottom","shoes","belt"];
const LEVEL = {casual:0, work:1, dressy:2};
const LS_KEY = "wardrobe.outfits.v1";

let ITEMS = [], BY_ID = {}, outfits = [];
const state = {
  group: "All", use: "all", q: "",
  build: {name:"", occ:"casual", items:{}, editingId:null},
  active: "top", outfitOcc: "all",
};

/* ---------- storage ---------- */
function loadOutfits(seed) {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {}
  return seed;
}
function persist() { try { localStorage.setItem(LS_KEY, JSON.stringify(outfits)); } catch (e) { toast("Couldn't save in this browser"); } }

/* ---------- helpers ---------- */
const sw = it => `<span class="swatch" style="background:${SWATCH[it.colorFamily] || "#ccc"}"></span>`;
const title = it => it.brand ? `${it.brand} ${it.name}` : it.name;
const shortName = it => it.slot === "watch" ? `${it.brand} ${it.name.replace(/ \d+mm$/, "")}`
  : it.slot === "socks" ? `${it.color} socks`
  : (() => { const c = it.color.split(/[,/]/)[0].trim(); return it.name.toLowerCase().includes(c.toLowerCase()) ? it.name : `${c} ${it.name}`; })();
function img(it, cls = "") {
  return it.photo ? `<img src="${esc(it.photo)}" alt="${esc(title(it))}" loading="lazy" class="${cls}">`
                  : `<div class="ph">No photo yet</div>`;
}
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 1800); }
function usedIn(id) { return outfits.filter(o => Object.values(o.items).flat().includes(id)).length; }
function itemsOf(o) { const r = {}; for (const [k, v] of Object.entries(o.items)) r[k] = Array.isArray(v) ? v.map(i => BY_ID[i]).filter(Boolean) : BY_ID[v]; return r; }
function cardHTML(it, extra = "") {
  const flag = it.photoStatus === "needs review" ? `<span class="flag" title="${esc(it.photoNote || "")}">Verify photo</span>` : "";
  return `<button class="card ${extra}" data-id="${it.id}">
    <div class="thumb">${img(it)}${flag}</div>
    <div class="meta"><div class="brand">${esc(it.brand || it.sub)}</div><div class="nm">${esc(it.name)}</div>
    <div class="cl">${sw(it)}${esc(it.color)}${it.size ? ` · ${esc(it.size)}` : ""}</div></div></button>`;
}

/* ---------- routing ---------- */
function route() {
  const [tab, qs] = (location.hash.slice(1) || "closet").split("?");
  const view = ["closet","build","outfits"].includes(tab) ? tab : "closet";
  if (view === "build" && qs) { loadFromQuery(new URLSearchParams(qs)); history.replaceState(null, "", "#build"); }
  sheet(false);
  $$(".view").forEach(v => v.hidden = v.id !== `view-${view}`);
  $$(".tabs a").forEach(a => a.classList.toggle("on", a.dataset.tab === view));
  if (view === "closet") renderCloset();
  if (view === "build") renderBuilder();
  if (view === "outfits") renderOutfits();
  window.scrollTo(0, 0);
}

/* ---------- closet ---------- */
function renderCloset() {
  const counts = {casual:0, work:0, dressy:0};
  ITEMS.forEach(i => i.formality.forEach(f => counts[f]++));
  $("#stats").textContent = `${ITEMS.length} pieces · ${counts.casual} casual · ${counts.work} work · ${counts.dressy} dressy`;

  const q = state.q.trim().toLowerCase();
  const match = i => (state.use === "all" || i.formality.includes(state.use)) &&
    (!q || [i.brand, i.name, i.color, i.sub, i.group].join(" ").toLowerCase().includes(q));
  const pool = ITEMS.filter(match);

  $("#groupChips").innerHTML = ["All", ...GROUPS].map(g => {
    const n = g === "All" ? pool.length : pool.filter(i => i.group === g).length;
    return `<button class="chip ${state.group === g ? "on" : ""}" data-g="${g}">${g}<span class="n">${n}</span></button>`;
  }).join("");

  const groups = state.group === "All" ? GROUPS : [state.group];
  const html = groups.map(g => {
    const list = pool.filter(i => i.group === g);
    if (!list.length) return "";
    return `<div class="group-block"><div class="group-title"><h2>${g}</h2><span>${list.length}</span></div>
      <div class="grid">${list.map(i => cardHTML(i)).join("")}</div></div>`;
  }).join("");
  $("#closetGrid").innerHTML = html || `<p class="empty">Nothing matches.</p>`;
}

function openItem(id) {
  const it = BY_ID[id]; if (!it) return;
  const n = usedIn(id);
  const d = $("#itemDialog");
  d.innerHTML = `<button class="close-x" aria-label="Close">×</button>
  <div class="sheet-body">
    <div class="sheet-img">${it.photo ? `<img src="${esc(it.photo)}" alt="${esc(title(it))}">` : `<div class="ph">No photo yet</div>`}</div>
    <div class="sheet-info">
      <div><div class="meta" style="padding:0"><div class="brand">${esc(it.group)} · ${esc(it.sub)}</div></div>
      <h2>${esc(title(it))}</h2></div>
      <dl class="kv"><dt>Color</dt><dd>${sw(it)}${esc(it.color)}</dd>
        ${it.size ? `<dt>Size</dt><dd>${esc(it.size)}</dd>` : ""}
        <dt>Outfits</dt><dd>${n ? `In ${n} saved outfit${n > 1 ? "s" : ""}` : "Not in any outfit yet"}</dd></dl>
      <div class="tags">${it.formality.map(f => `<span class="tag">${f[0].toUpperCase() + f.slice(1)}</span>`).join("")}</div>
      ${it.note ? `<div class="note">${esc(it.note)}</div>` : ""}
      ${it.photoStatus === "needs review" ? `<div class="note"><b>Photo to verify:</b> ${esc(it.photoNote)}</div>` : ""}
      ${it.photoStatus === "missing" ? `<div class="note">No reference photo found yet.</div>` : ""}
      <div class="sheet-actions">
        <button class="btn primary" data-build="${it.id}">Build with this</button>
        ${it.source ? `<a class="btn ghost" href="${esc(it.source)}" target="_blank" rel="noopener">Photo source ↗</a>` : ""}
      </div>
    </div>
  </div>`;
  d.showModal();
}

/* ---------- builder ---------- */
function slotFor(it) { return SLOTS.find(s => s.accept.includes(it.slot)).key; }
function setItem(it) {
  const b = state.build.items, key = slotFor(it);
  if (state.build.auto) state.build.auto = state.build.auto.filter(k => k !== key);
  if (key === "extra") {
    const arr = b.extra || [];
    b.extra = arr.includes(it.id) ? arr.filter(x => x !== it.id) : [...arr, it.id];
    if (!b.extra.length) delete b.extra;
  } else if (b[key] === it.id) delete b[key];
  else {
    b[key] = it.id;
    if (it.slot === "suit") delete b.bottom;
    const next = nextEmpty(b);
    if (next && !mobile()) state.active = next;
  }
}
const isSuit = (items = state.build.items) => BY_ID[items.jacket]?.slot === "suit";
const nextEmpty = items => FLOW.find(k => !items[k] && !(k === "bottom" && isSuit(items)));
const mobile = () => window.innerWidth <= 900;
function sheet(open) { $(".picker").classList.toggle("open", open); document.body.classList.toggle("sheet-open", open); }

function renderBuilder() {
  const b = state.build;
  $("#outfitName").value = b.name;
  $$("#occasion button").forEach(x => x.classList.toggle("on", x.dataset.occ === b.occ));
  $("#saveOutfit").textContent = b.editingId ? "Update outfit" : "Save outfit";

  $("#slots").innerHTML = SLOTS.map(s => {
    if (s.key === "bottom" && isSuit()) {
      const suit = BY_ID[b.items.jacket];
      return `<div class="slot filled locked"><div class="s-lab">${s.label}</div><div class="s-img">${img(suit)}</div><div class="s-nm">Suit trousers</div></div>`;
    }
    const val = b.items[s.key];
    const list = s.multi ? (val || []).map(i => BY_ID[i]).filter(Boolean) : (val && BY_ID[val] ? [BY_ID[val]] : []);
    const filled = list.length > 0;
    const pic = filled ? (list.length > 1 ? `<div style="display:flex;width:100%">${list.map(i => `<div style="flex:1">${img(i)}</div>`).join("")}</div>` : img(list[0])) : `<span class="s-plus">+</span>`;
    const kept = filled && b.auto && !b.auto.includes(s.key);
    return `<button class="slot ${filled ? "filled" : ""} ${kept ? "kept" : ""} ${state.active === s.key ? "active" : ""}" data-slot="${s.key}">
      <div class="s-lab">${s.label}</div><div class="s-img">${pic}</div>
      <div class="s-nm">${filled ? esc(list.map(shortName).join(" + ")) : ""}</div>
      ${filled ? `<span class="rm" data-rm="${s.key}" role="button" aria-label="Remove">×</span>` : ""}</button>`;
  }).join("");

  renderChecks();
  renderPicker();
}

function renderPicker() {
  const s = SLOTS.find(x => x.key === state.active);
  $("#pickerTitle").textContent = s ? s.label : "Pick a slot";
  if (!s) { $("#pickerGrid").innerHTML = ""; return; }
  const fit = $("#fitOccasion").checked, occ = state.build.occ;
  const list = ITEMS.filter(i => s.accept.includes(i.slot) && (!fit || i.formality.includes(occ)));
  const cur = [state.build.items[s.key]].flat();
  $("#pickerGrid").innerHTML = list.length ? list.map(i => cardHTML(i, cur.includes(i.id) ? "sel" : "")).join("")
    : `<p class="picker-hint">Nothing in this slot fits a ${occ} outfit. Untick "Fits occasion" to see everything.</p>`;
}

/* ---------- style checks ---------- */
function checks(b = state.build) {
  const occ = b.occ, I = itemsOf(b), out = [];
  const warn = t => out.push(["warn", t]), tip = t => out.push(["tip", t]), good = t => out.push(["good", t]);
  const all = Object.values(I).flat().filter(Boolean);
  if (!all.length) return [];
  const suit = I.jacket?.slot === "suit" ? I.jacket : null;
  const jacket = I.jacket || null;
  const { top, bottom, shoes, belt, tie, socks, watch } = I;
  const extras = I.extra || [];

  // formality vs occasion
  for (const it of all) {
    if (it.formality.includes(occ)) continue;
    const lv = it.formality.map(f => LEVEL[f]);
    if (Math.max(...lv) < LEVEL[occ]) warn(`<b>${esc(it.color)} ${esc(it.name)}</b> is too casual for a ${occ} outfit.`);
    else tip(`<b>${esc(it.color)} ${esc(it.name)}</b> is dressier than a ${occ} outfit needs.`);
  }
  // leather harmony
  if (belt && shoes) {
    if (belt.braided && shoes.kind === "dress") warn("Braided stretch belt is too casual for dress shoes. Use a leather belt.");
    else if (belt.leather && shoes.leather) {
      if (belt.leather !== shoes.leather) warn(`Match your leathers: ${belt.color.toLowerCase()} belt with ${shoes.color.toLowerCase()} shoes.`);
      else if (Math.abs((belt.tone || 2) - (shoes.tone || 2)) >= 2) tip(`Belt and shoes are a few shades apart. Keep them within one shade (e.g. ${shoes.tone === 3 ? "dark brown" : "light or tan"} belt).`);
      else if (belt.suede && shoes.suede) good("Suede belt echoes the suede chukkas.");
      else good("Belt and shoes are in the same leather family.");
    }
  }
  if (shoes?.leather && !belt && bottom && bottom.kind !== "jogger" && bottom.kind !== "shorts" && !suit) tip("Leather shoes with belt-loop pants: add a belt that matches them.");
  if (watch?.leather && shoes?.leather && watch.leather !== shoes.leather) tip("Watch strap and shoes don't match. The Seiko's steel bracelet goes with anything.");
  // ties
  if (tie) {
    if (top && !top.collared) warn(`A tie needs a collared button-up, not a ${top.kind === "polo" ? "polo" : top.kind === "tee" ? "tee" : "short-sleeve shirt"}.`);
    if (!top) tip("Add a shirt for the tie.");
    if (!jacket && occ === "dressy") tip("A tie without a jacket looks unfinished at dressy events. Add the blazer or a suit.");
  }
  // suits & tailoring
  if (suit) {
    if (top && !["dress","ocbd"].includes(top.kind)) warn("Wear a dress shirt or OCBD under a suit.");
    if (shoes?.kind === "sneaker") (occ === "dressy" ? warn : tip)("Sneakers with a suit only work as a deliberate casual look, ideally with the stone cotton-linen.");
    if (shoes?.kind === "boot") tip("Boots dress a suit down. The Cliftons are the cleaner choice.");
  }
  if (jacket && bottom?.kind === "shorts") warn("Tailored jacket with shorts: switch to chinos or trousers.");
  if (shoes?.kind === "dress" && bottom?.kind === "shorts") warn("Dress shoes with shorts: switch to sneakers.");
  if (jacket?.id === "072" && bottom?.colorFamily === "navy") tip("A navy blazer with navy pants looks like a mismatched suit. Try gray, charcoal, olive or tobacco.");
  if (occ === "dressy" && !jacket && top) tip("Dressy events usually call for a jacket.");
  if (extras.some(e => e.square) && !jacket) warn("A pocket square needs a jacket.");
  if (socks?.colorFamily === "white" && shoes && shoes.kind !== "sneaker") warn("Wear white athletic socks only with sneakers. Match socks to your pants instead.");
  if ((isWarm(top) || isWarm(bottom)) && I.outer && COLD_OUTER.has(I.outer.id)) tip(`${isWarm(bottom) ? "Shorts" : "Short sleeves"} under a winter coat. Pick one season.`);
  if (isWarm(bottom) && I.mid && I.mid.kind !== "hoodie") tip("A merino sweater with shorts mixes seasons.");
  // pattern & color discipline
  const patterned = [top, tie, jacket, ...extras].filter(x => x?.pattern);
  if (patterned.length >= 3) tip("Three patterns at once. Drop one, or make sure each is a different scale.");
  const accents = all.filter(x => x.accent);
  if (accents.length >= 2) tip(`Two accent colors are competing (${accents.map(a => a.color.toLowerCase()).join(", ")}). Pick one.`);
  if (all.some(x => x.logo) && occ !== "casual") warn("Graphic/logo pieces belong in casual outfits only.");
  if (top && bottom && top.colorFamily === bottom.colorFamily && !["white"].includes(top.colorFamily) && !suit)
    tip(`${top.color} top with ${bottom.color.toLowerCase()} pants is very tonal. That can work, but more contrast usually reads cleaner.`);

  const core = (top || suit) && (bottom || suit) && shoes;
  if (!core) out.push(["tip", `Add ${[!top && "a shirt", !(bottom || suit) && "pants", !shoes && "shoes"].filter(Boolean).join(", ")} for a full check.`]);
  else if (!out.some(([l]) => l === "warn" || l === "tip")) good("Clean. Nothing clashing.");
  return out;
}
function renderChecks() {
  const ic = {warn:"!", tip:"•", good:"✓"};
  $("#checks").innerHTML = checks().map(([l, t]) => `<div class="check ${l}"><span class="ic">${ic[l]}</span><span>${t}</span></div>`).join("");
}


/* ---------- surprise me ---------- */
const rnd = a => a[Math.floor(Math.random() * a.length)];
const chance = p => Math.random() < p;
const COLD_OUTER = new Set(["068","069","070","071"]);
const isWarm = i => i && (i.kind === "ss" || i.kind === "shorts");
const NEUTRAL = new Set(["navy","gray","charcoal","white","black","tan","olive","brown","lightblue","blue","silver"]);

function generate(occ, kept) {
  const fits = i => i.formality.includes(occ);
  const pool = slot => ITEMS.filter(i => i.slot === slot && fits(i));
  const it = {...kept};
  const get = k => BY_ID[it[k]];
  const has = k => k in kept;

  // jacket / suit
  if (!has("jacket")) {
    if (occ === "dressy") it.jacket = rnd(chance(.6) ? pool("suit") : pool("jacket")).id;
    else if (occ === "work" && chance(.3)) it.jacket = rnd(pool("jacket")).id;
    else delete it.jacket;
  }
  const suit = get("jacket")?.slot === "suit", jacket = get("jacket");
  // shirt
  if (!has("top")) {
    let tops = pool("top");
    if (occ === "dressy" || suit) tops = tops.filter(t => (chance(.7) ? ["dress"] : ["dress","ocbd"]).includes(t.kind));
    else if (jacket) tops = tops.filter(t => t.collared || t.kind === "tee");
    it.top = rnd(tops).id;
  }
  // bottom
  if (suit) delete it.bottom;
  else if (!has("bottom")) {
    let bots = pool("bottom").filter(b => b.kind !== "jogger");
    if (jacket) bots = bots.filter(b => b.kind !== "shorts");
    if (occ === "casual" && !chance(.35)) bots = bots.filter(b => b.kind !== "shorts");
    it.bottom = rnd(bots).id;
  }
  const bottom = get("bottom");
  // shoes
  if (!has("shoes")) {
    let shoes = pool("shoes");
    if (bottom?.kind === "shorts") shoes = shoes.filter(s => s.kind === "sneaker");
    else if (suit || occ === "dressy") shoes = shoes.filter(s => s.kind === "dress");
    else if (jacket) shoes = shoes.filter(s => s.kind !== "sneaker" || s.id === "004");
    it.shoes = rnd(shoes.length ? shoes : pool("shoes")).id;
  }
  const shoes = get("shoes");
  // belt
  if (!has("belt")) {
    delete it.belt;
    const loops = suit || (bottom && !["shorts","jogger"].includes(bottom.kind));
    if (loops) {
      let belts = pool("belt");
      if (shoes?.leather) {
        belts = belts.filter(b => b.leather === shoes.leather && Math.abs((b.tone || 2) - (shoes.tone || 2)) <= 1);
        const exact = belts.filter(b => b.tone === shoes.tone && !b.suede);
        if ((suit || occ === "dressy") && exact.length) belts = exact;
        const suede = belts.filter(b => b.suede);
        if (shoes.suede && suede.length && chance(.7)) belts = suede;
        it.belt = rnd(belts)?.id;
      } else if (chance(.5)) {
        it.belt = rnd(belts.filter(b => b.braided || (b.leather === "brown" && (b.tone || 2) <= 2)))?.id;
      }
      if (!it.belt) delete it.belt;
    }
  }
  // tie
  if (!has("tie")) {
    delete it.tie;
    if (occ === "dressy" && jacket && chance(.85)) it.tie = rnd(pool("tie")).id;
  }
  // mid layer
  if (!has("mid")) {
    delete it.mid;
    if (!suit && occ !== "dressy" && !isWarm(get("top")) && !isWarm(bottom) && chance(.35)) {
      let mids = pool("mid");
      if (jacket) mids = mids.filter(m => m.kind !== "hoodie");
      it.mid = rnd(mids)?.id; if (!it.mid) delete it.mid;
    }
  }
  // outerwear (it's winter-friendly by default; feel free to skip)
  if (!has("outer")) {
    delete it.outer;
    if (chance(occ === "dressy" ? .25 : .35)) {
      let outs = pool("outer");
      if (jacket) outs = outs.filter(o => o.id === "070");
      if (isWarm(get("top")) || isWarm(bottom)) outs = outs.filter(o => !COLD_OUTER.has(o.id) && o.id !== "062");
      if (outs.length) it.outer = rnd(outs).id;
    }
  }
  // socks
  if (!has("socks")) {
    delete it.socks;
    if (suit || occ === "dressy" || shoes?.kind === "dress") {
      const dark = pool("socks").filter(s => ["navy","gray","black","charcoal"].includes(s.colorFamily));
      const want = (suit ? get("jacket") : bottom)?.colorFamily;
      const map = {navy:["navy"], charcoal:["gray","black"], gray:["gray"], black:["black"]};
      const ok = map[want] || ["navy","gray"];
      const match = dark.filter(s => ok.includes(s.colorFamily));
      it.socks = rnd(match.length ? match : dark).id;
    }
  }
  // watch
  if (!has("watch")) {
    delete it.watch;
    if (chance(occ === "casual" ? .5 : .8)) {
      const w = pool("watch").filter(x => !x.leather || !shoes?.leather || x.leather === shoes.leather);
      if (w.length) it.watch = rnd(w).id;
    }
  }
  // extras
  if (!has("extra")) {
    delete it.extra;
    const ex = [];
    if (jacket && occ !== "casual" && chance(.5)) ex.push(rnd(pool("extra").filter(e => e.square)).id);
    if (occ === "casual" && chance(.25)) { const sg = pool("extra").find(e => e.sub === "Sunglasses"); if (sg) ex.push(sg.id); }
    if (ex.length) it.extra = ex;
  }
  return it;
}

function colorPenalty(b) {
  const I = itemsOf(b); let p = 0;
  const top = I.top, bot = I.jacket?.slot === "suit" ? I.jacket : I.bottom;
  if (top && bot) {
    const pair = new Set([top.colorFamily, bot.colorFamily]);
    if (pair.has("black") && pair.has("navy")) p += 3;          // low-contrast, reads like a mistake
    if (pair.has("black") && pair.has("brown")) p += 2;
    if (!NEUTRAL.has(top.colorFamily) && !NEUTRAL.has(bot.colorFamily)) p += 4;
  }
  const layers = [I.outer, I.jacket, I.mid, top].filter(Boolean);
  for (let i = 1; i < layers.length; i++) if (layers[i].colorFamily === layers[i - 1].colorFamily && layers[i].colorFamily !== "white") p += 1;
  return p;
}

function surprise() {
  const b = state.build;
  const auto = new Set(b.auto || []);
  const kept = {};
  for (const [k, v] of Object.entries(b.items)) if (!auto.has(k)) kept[k] = v;
  const lastKey = JSON.stringify(b.items);
  let best = [], bestScore = Infinity;
  for (let n = 0; n < 160; n++) {
    let items;
    try { items = generate(b.occ, kept); } catch (e) { continue; }
    const cand = {occ: b.occ, items};
    const res = checks(cand);
    const score = res.filter(r => r[0] === "warn").length * 100 + res.filter(r => r[0] === "tip").length * 8 + colorPenalty(cand) + Math.random();
    if (JSON.stringify(items) === lastKey) continue;
    if (score < bestScore - 4) { bestScore = score; best = [items]; }
    else if (score < bestScore + 4) best.push(items);
  }
  if (!best.length) return toast("Couldn't find a combo. Try removing a piece.");
  const items = rnd(best);
  const keptKeys = Object.keys(kept);
  state.build = {name: "", occ: b.occ, items, editingId: null, auto: Object.keys(items).filter(k => !keptKeys.includes(k))};
  state.active = "top";
  renderBuilder();
  const keptNames = keptKeys.map(k => [kept[k]].flat().map(id => shortName(BY_ID[id]))).flat();
  toast(keptNames.length ? `Built around: ${keptNames.join(", ")}` : "Fresh outfit");
}

/* ---------- share / load ---------- */
function toQuery(o) {
  const p = new URLSearchParams();
  if (o.name) p.set("n", o.name);
  p.set("o", o.occ);
  p.set("i", Object.entries(o.items).map(([k, v]) => `${k}.${[v].flat().join("-")}`).join(","));
  return p.toString();
}
function loadFromQuery(p) {
  const items = {};
  (p.get("i") || "").split(",").filter(Boolean).forEach(pair => {
    const [k, v] = pair.split(".");
    if (!SLOTS.some(s => s.key === k) || !v) return;
    items[k] = k === "extra" ? v.split("-").filter(id => BY_ID[id]) : (BY_ID[v] ? v : undefined);
    if (!items[k] || (Array.isArray(items[k]) && !items[k].length)) delete items[k];
  });
  state.build = {name: p.get("n") || "", occ: LEVEL[p.get("o")] !== undefined ? p.get("o") : "casual", items, editingId: null, auto: Object.keys(items)};
  state.active = nextEmpty(items) || "top";
}
function editOutfit(o, copy = false) {
  state.build = {name: copy ? `${o.name} (copy)` : o.name, occ: o.occ, items: JSON.parse(JSON.stringify(o.items)), editingId: copy ? null : o.id, auto: Object.keys(o.items)};
  state.active = nextEmpty(o.items) || "top";
  location.hash = "#build";
}
async function copyLink(o) {
  const url = `${location.origin}${location.pathname}#build?${toQuery(o)}`;
  try { await navigator.clipboard.writeText(url); toast("Link copied"); }
  catch (e) { prompt("Copy this link:", url); }
}

/* ---------- outfits ---------- */
function renderOutfits() {
  const occs = ["all","casual","work","dressy"];
  $("#occChips").innerHTML = occs.map(o => {
    const n = o === "all" ? outfits.length : outfits.filter(x => x.occ === o).length;
    return `<button class="chip ${state.outfitOcc === o ? "on" : ""}" data-occ="${o}">${o[0].toUpperCase() + o.slice(1)}<span class="n">${n}</span></button>`;
  }).join("");
  const list = outfits.filter(o => state.outfitOcc === "all" || o.occ === state.outfitOcc);
  const order = ["outer","jacket","mid","top","tie","bottom","shoes","belt","watch","extra","socks"];
  $("#outfitGrid").innerHTML = list.length ? list.map(o => {
    const I = itemsOf(o);
    const pieces = order.flatMap(k => [I[k]].flat()).filter(Boolean);
    const pics = pieces.filter(p => p.photo).slice(0, 6);
    while (pics.length < 3 || (pics.length > 3 && pics.length < 6)) pics.push(null);
    return `<article class="ocard" data-oid="${o.id}">
      <div class="collage">${pics.map(p => `<div>${p ? img(p) : ""}</div>`).join("")}</div>
      <div class="ocard-body"><div class="meta" style="padding:0"><div class="brand">${esc(o.occ)}</div></div>
        <h3>${esc(o.name || "Untitled outfit")}</h3>
        <div class="list">${pieces.map(p => esc(shortName(p))).join(" · ")}</div>
        <div class="ocard-actions">
          <button class="btn" data-act="edit">Edit</button>
          <button class="btn ghost" data-act="link">Copy link</button>
          <button class="btn ghost" data-act="dup">Duplicate</button>
          <button class="btn ghost danger" data-act="del">Delete</button>
        </div></div></article>`;
  }).join("") : `<p class="empty">No outfits yet. Head to <a href="#build">Build</a> to make one.</p>`;
}

/* ---------- events ---------- */
function bind() {
  window.addEventListener("hashchange", route);
  $("#search").addEventListener("input", e => { state.q = e.target.value; renderCloset(); });
  $("#useFilter").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    state.use = b.dataset.use; $$("#useFilter button").forEach(x => x.classList.toggle("on", x === b)); renderCloset();
  });
  $("#groupChips").addEventListener("click", e => { const c = e.target.closest(".chip"); if (c) { state.group = c.dataset.g; renderCloset(); } });
  $("#closetGrid").addEventListener("click", e => { const c = e.target.closest(".card"); if (c) openItem(c.dataset.id); });

  const dlg = $("#itemDialog");
  dlg.addEventListener("click", e => {
    if (e.target === dlg || e.target.closest(".close-x")) return dlg.close();
    const bb = e.target.closest("[data-build]");
    if (bb) {
      const it = BY_ID[bb.dataset.build];
      if (slotFor(it) === "extra" ? !(state.build.items.extra || []).includes(it.id) : state.build.items[slotFor(it)] !== it.id) setItem(it);
      state.active = nextEmpty(state.build.items) || slotFor(it);
      dlg.close(); location.hash = "#build"; toast("Added to outfit");
    }
  });

  $("#slots").addEventListener("click", e => {
    const rm = e.target.closest("[data-rm]");
    if (rm) { e.stopPropagation(); delete state.build.items[rm.dataset.rm]; state.active = rm.dataset.rm; return renderBuilder(); }
    const s = e.target.closest(".slot[data-slot]"); if (!s) return;
    state.active = s.dataset.slot; renderBuilder();
    if (mobile()) { sheet(true); $("#pickerGrid").scrollTop = 0; }
  });
  $("#pickerGrid").addEventListener("click", e => {
    const c = e.target.closest(".card"); if (!c) return;
    const it = BY_ID[c.dataset.id]; setItem(it); renderBuilder();
    if (mobile() && slotFor(it) !== "extra") sheet(false);
  });
  $("#closePicker").addEventListener("click", () => sheet(false));
  $("#sheetScrim").addEventListener("click", () => sheet(false));
  $("#fitOccasion").addEventListener("change", renderPicker);
  $("#occasion").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { state.build.occ = b.dataset.occ; renderBuilder(); } });
  $("#outfitName").addEventListener("input", e => state.build.name = e.target.value);
  $("#surprise").addEventListener("click", surprise);
  $("#clearOutfit").addEventListener("click", () => { state.build = {name:"", occ: state.build.occ, items:{}, editingId:null}; state.active = "top"; renderBuilder(); });
  $("#shareOutfit").addEventListener("click", () => copyLink(state.build));
  $("#saveOutfit").addEventListener("click", () => {
    const b = state.build;
    if (!Object.keys(b.items).length) return toast("Add some pieces first");
    const rec = {id: b.editingId || `o${Date.now().toString(36)}`, name: b.name.trim() || "Untitled outfit", occ: b.occ, items: JSON.parse(JSON.stringify(b.items)), updated: new Date().toISOString()};
    const i = outfits.findIndex(o => o.id === rec.id);
    if (i >= 0) outfits[i] = rec; else outfits.unshift(rec);
    b.editingId = rec.id; persist(); renderBuilder(); toast(i >= 0 ? "Outfit updated" : "Outfit saved");
  });

  $("#occChips").addEventListener("click", e => { const c = e.target.closest(".chip"); if (c) { state.outfitOcc = c.dataset.occ; renderOutfits(); } });
  $("#outfitGrid").addEventListener("click", e => {
    const btn = e.target.closest("[data-act]"); if (!btn) return;
    const o = outfits.find(x => x.id === btn.closest(".ocard").dataset.oid); if (!o) return;
    const act = btn.dataset.act;
    if (act === "edit") editOutfit(o);
    if (act === "dup") editOutfit(o, true);
    if (act === "link") copyLink(o);
    if (act === "del") {
      if (btn.dataset.armed) { outfits = outfits.filter(x => x !== o); persist(); renderOutfits(); toast("Deleted"); }
      else { btn.dataset.armed = 1; btn.textContent = "Confirm delete"; setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.textContent = "Delete"; } }, 3000); }
    }
  });
  $("#exportOutfits").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(outfits, null, 1)], {type: "application/json"});
    const a = Object.assign(document.createElement("a"), {href: URL.createObjectURL(blob), download: "outfits.json"});
    a.click(); URL.revokeObjectURL(a.href);
  });
  $("#importOutfits").addEventListener("change", async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!Array.isArray(data)) throw 0;
      const ids = new Set(outfits.map(o => o.id));
      const add = data.filter(o => o && o.items && !ids.has(o.id));
      outfits = [...add, ...outfits]; persist(); renderOutfits(); toast(`Imported ${add.length} outfit${add.length === 1 ? "" : "s"}`);
    } catch (err) { toast("That file isn't an outfits export"); }
    e.target.value = "";
  });
}

/* ---------- boot ---------- */
Promise.all([fetch("data/wardrobe.json").then(r => r.json()), fetch("data/outfits.json").then(r => r.json()).catch(() => [])])
  .then(([w, seed]) => {
    ITEMS = w.items; ITEMS.forEach(i => BY_ID[i.id] = i);
    outfits = loadOutfits(seed);
    bind(); route();
  })
  .catch(() => { document.querySelector("main").innerHTML = `<p class="empty">Couldn't load wardrobe data.</p>`; });
})();
