/* Wardrobe — closet + outfit builder. Plain JS, no build step. */
(() => {
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

const GROUPS = ["Footwear","Shirts","Pants","Shorts","Sweaters","Outerwear","Tailoring","Belts","Ties","Accessories","Socks","Care"];
const SWATCH = {brown:"#7a5234",tan:"#c9a77c",white:"#fbfbfa",black:"#1b1b1b",navy:"#1f2b45",gray:"#a3a29e",charcoal:"#45474a",
  olive:"#6b6b3e",green:"#3e5a43",burgundy:"#6e1f2c",salmon:"#e59a83",coral:"#e2725b",gold:"#c58c2e",lightblue:"#a9c4e0",blue:"#4d7ab3",silver:"#c4c4c4"};
const SLOTS = [
  {key:"hat",    label:"Hats",            add:"Hat", tile:"Hat",            accept:["extra"], storage:"extra", sub:"Hats"},
  {key:"outer",  label:"Outerwear",       tile:"Outer", accept:["outer"]},
  {key:"jacket", label:"Jacket / Suit",   tile:"Jacket", accept:["jacket","suit"]},
  {key:"mid",    label:"Sweater / Hoodie",add:"Sweater", tile:"Sweater", accept:["mid"]},
  {key:"top",    label:"Shirt",           accept:["top"]},
  {key:"tie",    label:"Tie",             accept:["tie"]},
  {key:"bottom", label:"Pants / Shorts",  tile:"Pants", accept:["bottom"]},
  {key:"belt",   label:"Belt",            accept:["belt"]},
  {key:"shoes",  label:"Shoes",           accept:["shoes"]},
  {key:"socks",  label:"Socks",           accept:["socks"]},
  {key:"watch",  label:"Watch",           accept:["watch"]},
  {key:"extra",  label:"Extras",          accept:["extra"], multi:true, excludeSub:"Hats"},
];
const FLOW = ["top","bottom","shoes","belt"];
const LEVEL = {casual:0, work:1, dressy:2};
const LS_KEY = "wardrobe.outfits.v1";
const SEASONS = ["spring","summer","fall","winter"];
const seasonNow = (d = new Date()) => ["winter","winter","spring","spring","spring","summer","summer","summer","fall","fall","fall","winter"][d.getMonth()];
const cap = w => w[0].toUpperCase() + w.slice(1);
const PALETTE = {
  fall:   {fit: ["brown","tan","olive","burgundy","green","gold","charcoal","navy","white","lightblue","gray","blue"], anti: ["salmon","coral"], feel: "earthy"},
  winter: {fit: ["charcoal","navy","black","gray","burgundy","green","brown","white","olive","tan"], anti: ["salmon","coral"], feel: "dark and rich"},
  spring: {fit: ["lightblue","white","tan","gray","salmon","coral","navy","olive","green","blue","brown"], anti: [], feel: "light and fresh"},
  summer: {fit: ["white","lightblue","navy","tan","salmon","coral","gray","blue","olive","green"], anti: [], feel: "light and airy"},
};
const LOC_KEY = "wardrobe.location.v1";
const DEFAULT_LOC = {q: "Raleigh, NC"};
const STATES = {AL:"Alabama",AK:"Alaska",AZ:"Arizona",AR:"Arkansas",CA:"California",CO:"Colorado",CT:"Connecticut",DE:"Delaware",FL:"Florida",GA:"Georgia",HI:"Hawaii",ID:"Idaho",IL:"Illinois",IN:"Indiana",IA:"Iowa",KS:"Kansas",KY:"Kentucky",LA:"Louisiana",ME:"Maine",MD:"Maryland",MA:"Massachusetts",MI:"Michigan",MN:"Minnesota",MS:"Mississippi",MO:"Missouri",MT:"Montana",NE:"Nebraska",NV:"Nevada",NH:"New Hampshire",NJ:"New Jersey",NM:"New Mexico",NY:"New York",NC:"North Carolina",ND:"North Dakota",OH:"Ohio",OK:"Oklahoma",OR:"Oregon",PA:"Pennsylvania",RI:"Rhode Island",SC:"South Carolina",SD:"South Dakota",TN:"Tennessee",TX:"Texas",UT:"Utah",VT:"Vermont",VA:"Virginia",WA:"Washington",WV:"West Virginia",WI:"Wisconsin",WY:"Wyoming",DC:"District of Columbia"};

let ITEMS = [], BY_ID = {}, outfits = [];
let removed = new Set();
const MODE_KEY = "wardrobe.mode.v1";
let openMode = (() => { try { return localStorage.getItem(MODE_KEY) !== "guided"; } catch (e) { return true; } })();
// Open mode: no occasion/season/weather/temperature. Full wardrobe in the picker, style-only checks.
const checkView = (b = state.build) => openMode ? {...b, occ: null, season: null, weather: null, temp: null, open: true} : b;
// Care items (polish, brushes, lint rollers) show in the closet only; everything else (builder, Surprise me,
// Insights, Fit) works from live(), which leaves them out.
const isCare = i => i.slot === "care";
const live = () => ITEMS.filter(i => !removed.has(i.id) && !isCare(i) && !i.activeOnly);   // activeOnly pieces show on the Active page only
const inCloset = () => ITEMS.filter(i => !removed.has(i.id) && !i.virtual && !i.activeOnly);   // virtual items (suit jackets worn alone) stay out of the closet
const GH = {owner: "cculton", repo: "wardrobe", branch: "main"};   // used for the raw.githubusercontent image fallback
// Clear storage left by the old in-site add/remove + GitHub sync feature (removed Dec 2026).
try { ["wardrobe.removed.v1", "wardrobe.pendingRemoved.v1", "wardrobe.custom.v1", "wardrobe.gh.v1"].forEach(k => localStorage.removeItem(k)); } catch (e) {}
const state = {
  group: "All", use: "all", q: "", subgroups: (() => { try { return localStorage.getItem("wardrobe.subgroups.v2") !== "0"; } catch (e) { return true; } })(), sort: (() => { try { return localStorage.getItem("wardrobe.sort.v2") || "color-light"; } catch (e) { return "color-light"; } })(),
  build: {name:"", occ:"casual", temp:65, season: seasonNow(), weather: "clear", items:{}, editingId:null},
  weatherTouched: false,
  tempTouched: false, wx: null, pinned: null,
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
const SYNCED = new Set([LS_KEY, "wardrobe.trips.v1", "wardrobe.kits.v1", "wardrobe.careEdits.v1"]);
// Every save goes through here. It returns whether the save worked, so only say "Saved" when it's true.
function store(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); if (SYNCED.has(key)) window.WardrobeSync.queue(); return true; }
  catch (e) { toast("Not saved. This browser's storage is full or turned off."); return false; }
}
// Saves a new outfit list, or leaves the old one in place if the browser refuses.
function setOutfits(list) { if (!store(LS_KEY, list)) return false; outfits = list; return true; }

/* ---------- helpers ---------- */
const sw = it => `<span class="swatch" style="background:${it.hex || SWATCH[it.colorFamily] || "#ccc"}"></span>`;
const title = it => it.brand ? `${it.brand} ${it.name}` : it.name;
const shortName = it => it.slot === "watch" ? `${it.brand} ${it.name.replace(/ \d+mm$/, "")}`
  : it.slot === "socks" ? `${it.color} socks`
  : (() => { const c = it.color.split(/[,/]/)[0].trim(); return it.name.toLowerCase().includes(c.toLowerCase()) ? it.name : `${c} ${it.name}`; })();
function img(it, cls = "") {
  return it.photo ? `<img src="${esc(it.photo)}" alt="${esc(title(it))}" loading="lazy" class="${cls}">`
                  : `<div class="ph">No photo yet</div>`;
}
// If a photo won't load from the site, try GitHub's copy once.
document.addEventListener("error", e => {
  const t = e.target, src = t.tagName === "IMG" && t.getAttribute("src");
  if (src && src.startsWith("images/")) t.src = `https://raw.githubusercontent.com/${GH.owner}/${GH.repo}/${GH.branch}/${src}`;
}, true);
function toast(msg, action, fn) {
  const t = $("#toast"); t.textContent = msg;
  if (action) { const b = document.createElement("button"); b.textContent = action; b.onclick = () => { fn(); t.classList.remove("show"); }; t.append(b); }
  t.classList.toggle("actionable", !!action); t.classList.add("show");
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), action ? 5000 : 1800);
}
function usedIn(id) { return outfits.filter(o => Object.values(o.items).flat().includes(id)).length; }
function itemsOf(o) { const r = {}; for (const [k, v] of Object.entries(o.items)) r[k] = Array.isArray(v) ? v.map(i => BY_ID[i]).filter(Boolean) : BY_ID[v]; return r; }
function cardHTML(it, extra = "", badge = "") {
  return `<button class="card ${extra}" data-id="${it.id}">
    <div class="thumb">${img(it)}${badge ? `<span class="badge">${badge}</span>` : ""}</div>
    <div class="meta"><div class="brand">${esc(it.brand || it.sub)}</div><div class="nm">${esc(it.name)}</div>
    <div class="cl">${it.color ? `${sw(it)}${esc(it.color)}` : esc(it.note || it.sub)}${it.size ? ` · ${esc(it.size)}` : ""}</div></div></button>`;
}

/* ---------- routing ---------- */
function route() {
  const [tab, qs] = (location.hash.slice(1) || "closet").split("?");
  const view = ["closet","build","outfits","insights","fit","laundry","pack","active","backup"].includes(tab) ? tab : "closet";
  if (view === "build" && qs) { loadFromQuery(new URLSearchParams(qs)); history.replaceState(null, "", "#build"); }
  if (view === "pack" && qs) { importBag(new URLSearchParams(qs)); history.replaceState(null, "", "#pack"); }
  sheet(false);
  $$("dialog[open]").forEach(d => d.close());
  $$(".view").forEach(v => v.hidden = v.id !== `view-${view}`);
  // Saved outfits sit under Build; everything that isn't a main tab sits under More.
  const main = view === "outfits" ? "build" : ["closet","build","active","pack"].includes(view) ? view : "more";
  $$(".tabs [data-tab]").forEach(a => { const on = a.dataset.tab === main; a.classList.toggle("on", on); if (a.tagName === "A") on ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"); });
  $$("#moreMenu a").forEach(a => a.dataset.tab === view ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  $$("[popover]").forEach(m => { if (m.matches(":popover-open")) m.hidePopover(); });
  if (view === "closet") { if (!qs && !history.state?.key) state.q = $("#search").value = "";   // a fresh visit to Closet starts clean
    const c = new URLSearchParams(qs).get("c") || ""; state.showAll = c === "all"; state.group = GROUPS.find(g => g.toLowerCase() === c) || "All"; renderCloset(); }
  if (view === "build") renderBuilder();
  if (view === "outfits") renderOutfits();
  if (view === "insights") renderInsights();
  if (view === "fit") renderFit();
  if (view === "laundry") renderLaundry();
  if (view === "pack") renderPack();
  if (view === "active") {   // #active, #active?kits, #active?gear and #active?gear&c=tops
    const p = new URLSearchParams(qs), c = p.get("c") || "";
    aw.tab = p.has("gear") ? "gear" : p.has("kits") ? "kits" : "wear";
    if (aw.tab === "gear") {
      if (!c && !history.state?.key) aw.q = $("#awSearch").value = "";
      aw.showAll = c === "all"; aw.cat = ACT?.CATEGORIES.find(g => slug(g) === c) || "All";
    }
    renderActive();
  }
  if (view === "backup") renderBackup();
  // New pages start at the top; Back and Forward return to where you were.
  const key = history.state?.key;
  if (!key) { pageKey = `p${Date.now()}${Math.random()}`; history.replaceState({key: pageKey}, ""); } else pageKey = key;
  window.scrollTo(0, key ? scrolls.get(key) || 0 : 0);
  syncPressed();
}
let pageKey = "";
const scrolls = new Map();
// Tells screen readers which filter or option is on (the "on" class only shows it visually).
const syncPressed = () => $$(".seg button, .chip:not([data-new])").forEach(b => b.setAttribute("aria-pressed", b.classList.contains("on")));
function bindNav() {
  history.scrollRestoration = "manual";
  window.addEventListener("scroll", () => { if (pageKey) scrolls.set(pageKey, window.scrollY); }, {passive: true});
  document.addEventListener("click", () => setTimeout(syncPressed));
  document.addEventListener("keydown", e => { if (e.key === "Escape") { if ($(".picker").classList.contains("open")) sheet(false); if ($("#bagPicker").classList.contains("open")) bagSheet(false); } });
  window.matchMedia("(max-width:900px)").addEventListener("change", () => { sheet(false); bagSheet(false); });
  // Menus: a sheet on phones (CSS), under their button on wider screens.
  $$("[popovertarget]").forEach(btn => {
    const m = $("#" + btn.getAttribute("popovertarget"));
    m.addEventListener("beforetoggle", e => {
      if (e.newState !== "open") return;
      const r = btn.getBoundingClientRect(), up = r.top > window.innerHeight * .6;
      m.style.setProperty("--right", `${Math.max(12, document.documentElement.clientWidth - r.right)}px`);
      m.style.setProperty("--top", up ? "auto" : `${r.bottom + 8}px`); m.style.setProperty("--bottom", up ? `${window.innerHeight - r.top + 8}px` : "auto");
    });
    m.addEventListener("click", e => { if (e.target.closest("a, button")) m.hidePopover(); });
  });
}

/* ---------- closet ---------- */
// Color sort uses each item's "hex" (estimated from its photo by scripts/photo_hex.py).
// Perceived lightness (CIELAB L*, 0 = black, 100 = white), with black, charcoal and navy held in
// fixed bands so they always run black → charcoal → navy (photos make navy look as dark as black).
function lstar(hex) {
  const f = c => (c /= 255) <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
  const n = parseInt(hex.slice(1), 16), Y = .2126 * f(n >> 16) + .7152 * f(n >> 8 & 255) + .0722 * f(n & 255);
  return Y > .008856 ? 116 * Math.cbrt(Y) - 16 : 903.3 * Y;
}
const FAMILY_L = { black: 10, charcoal: 25, navy: 20, burgundy: 28, green: 35, olive: 40, brown: 35, blue: 50, gray: 55, gold: 55, tan: 60, coral: 60, salmon: 62, silver: 70, lightblue: 75, white: 95 };
function shade(i) {
  const L = i.hex ? lstar(i.hex) : FAMILY_L[i.colorFamily] ?? 50;
  if (i.colorFamily === "black") return 2 + L * .4;      // ~2–12
  if (i.colorFamily === "charcoal") return 18 + L * .15; // ~20–23
  if (i.colorFamily === "navy") return 24 + L * .1;      // ~25–27, so navies stay together
  if (i.colorFamily === "gray") return Math.max(L, 31);  // grays always lighter than navy
  return L;
}
const UNBRANDED = new Set(["", "unknown", "unbranded", "no brand"]);
const brandKey = i => UNBRANDED.has((i.brand || "").trim().toLowerCase()) ? null : i.brand.trim();
function sortItems(list, by = state.sort) {
  const cmp = (a, b) => a.localeCompare(b, undefined, {sensitivity: "base", numeric: true});
  const byColor = (a, b) => shade(a) - shade(b) || cmp(a.color || "", b.color || "");
  if (by === "color-light") return [...list].sort((a, b) => byColor(b, a) || cmp(brandKey(a) || "~", brandKey(b) || "~") || cmp(a.name, b.name));
  if (by === "color") return [...list].sort((a, b) => byColor(a, b) || cmp(brandKey(a) || "~", brandKey(b) || "~") || cmp(a.name, b.name) || cmp(a.id, b.id));
  if (by === "versatile") { const V = versatility(), sc = i => unscored(i) ? -1 : V.score[i.id]; return [...list].sort((a, b) => sc(b) - sc(a) || cmp(a.name, b.name)); }
  if (by === "brand") return [...list].sort((a, b) => {
    const A = brandKey(a), B = brandKey(b);
    return (A === null) - (B === null) || cmp(A || "", B || "") || cmp(a.name, b.name) || byColor(a, b) || cmp(a.id, b.id);
  });
  return list;
}
// Subgroups: known subsections in this order, any others after them in inventory order.
const SUB_ORDER = ["Short-Sleeve Tees", "Long-Sleeve Tees", "Polos", "Short-Sleeve Casual", "Long-Sleeve Casual", "Dress Shirts"];
function subgroups(list) {
  const order = [...SUB_ORDER]; ITEMS.forEach(i => { if (!order.includes(i.sub)) order.push(i.sub); });
  const map = new Map(); list.forEach(i => { if (!map.has(i.sub)) map.set(i.sub, []); map.get(i.sub).push(i); });
  return [...map.entries()].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
}
const vBadge = i => state.sort === "versatile" && !unscored(i) ? `${versatility().score[i.id].toLocaleString()} outfits` : "";
// Search: every word has to match, in any order. An id ("048" or "#48") matches only that piece.
function matchesSearch(i, text) {
  return text.trim().toLowerCase().split(/\s+/).filter(Boolean).every(w => {
    if (w[0] === "#" && w.length > 1) return i.id === w.slice(1).padStart(3, "0");
    const hay = [i.brand, i.name, i.color, i.sub, i.group].join(" ").toLowerCase();
    return i.id === w || hay.includes(w) || (w.length > 3 && w.endsWith("s") && hay.includes(w.slice(0, -1)));   // "chinos" finds "chino"
  });
}
// Photo for a category tile: a mid-tone piece without a logo, work-appropriate when there is one.
function cover(list) {
  const plain = list.filter(i => !i.logo), smart = plain.filter(i => (i.formality || []).includes("work"));
  const L = sortItems(smart.length ? smart : plain.length ? plain : list, "color");
  return L[Math.floor(L.length / 2)];
}
// The layout Closet and Activewear › Gear share: a category sidebar beside the grid on wide screens, photo tiles
// on phones until there's a category, a search or "Show all". Change it here and both pages follow.
const slug = g => g.toLowerCase().replace(/[^a-z0-9]+/g, "-");
function renderBrowser({base, nav, grid, groups, groupOf, pool, group, showAll, q, card, sort, subs, cover}) {
  const href = g => `${base}=${g}`, count = g => pool.filter(i => groupOf(i) === g).length;
  const link = (g, n, on) => `<a href="${href(slug(g))}"${on ? ` aria-current="true"` : ""}>${esc(g)}<span>${n}</span></a>`;
  $(nav).innerHTML = link("All", pool.length, group === "All") + groups.map(g => link(g, count(g), group === g)).join("");
  if (mobile() && group === "All" && !showAll && !q.trim() && pool.length) {
    $(grid).innerHTML = `<div class="browse-head"><h2>Browse</h2><a href="${href("all")}">Show all ${pool.length}</a></div>
      <div class="cats">${groups.filter(count).map(g => { const c = cover(pool.filter(i => groupOf(i) === g && i.photo));
        return `<a class="cat" href="${href(slug(g))}"><span class="cat-img">${c ? img(c) : ""}</span><span class="cat-nm">${esc(g)}<small>${count(g)}</small></span></a>`; }).join("")}</div>`;
    return;
  }
  const cards = l => `<div class="grid">${l.map(card).join("")}</div>`;
  const html = (group === "All" ? groups : [group]).map(g => {
    const list = sort(pool.filter(i => groupOf(i) === g));
    if (!list.length) return "";
    const parts = state.subgroups ? subs(list) : [];
    const body = parts.length > 1 ? parts.map(([sub, l]) => `<div class="subgroup"><h3 class="sub-title">${esc(sub)}<span>${l.length}</span></h3>${cards(l)}</div>`).join("") : cards(list);
    return `<div class="group-block"><div class="group-title"><h2>${esc(g)}</h2><span>${list.length}</span></div>${body}</div>`;
  }).join("");
  const elsewhere = group === "All" ? 0 : pool.length;
  $(grid).innerHTML = (group !== "All" || showAll ? `<a class="back" href="${base.replace(/[?&]c$/, "")}">‹ All categories</a>` : "") + (html || `<div class="empty"><p>Nothing${group === "All" ? "" : ` in ${esc(group)}`} matches.</p>
    ${elsewhere ? `<a class="btn" href="${href("all")}">Show ${elsewhere} in other categories</a> ` : ""}<button class="btn" data-clear>Clear search and filters</button></div>`);
}
function renderCloset() {
  const all = inCloset(), care = all.filter(isCare).length;
  $("#stats").textContent = `${all.length - care} pieces${care ? ` · ${care} care items` : ""}`;
  $("#filterOn").hidden = state.use === "all";
  renderBrowser({base: "#closet?c", nav: "#groupNav", grid: "#closetGrid", groups: GROUPS, groupOf: i => i.group, group: state.group, showAll: state.showAll, q: state.q,
    pool: all.filter(i => (state.use === "all" || (i.formality || []).includes(state.use)) && matchesSearch(i, state.q)),
    card: i => cardHTML(i, "", vBadge(i)), sort: l => sortItems(l), subs: subgroups, cover});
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
      <dl class="kv"><dt>Id</dt><dd><code>#${esc(it.id)}</code></dd>${it.color ? `<dt>Color</dt><dd>${sw(it)}${esc(it.color)}</dd>` : ""}
        ${it.hex ? `<dt>Hex</dt><dd><span class="hex-chip" style="background:${esc(it.hex)}"></span><code>${esc(it.hex)}</code> <span class="muted">est. from photo</span></dd>` : ""}
        ${it.size ? `<dt>Size</dt><dd>${esc(it.size)}</dd>` : ""}
        ${it.fabric ? `<dt>Fabric</dt><dd>${esc(it.fabric)}</dd>` : ""}
        ${SCORED.has(it.slot) ? `<dt>Works in</dt><dd>${versLine(it)}</dd>` : ""}
        ${isCare(it) ? "" : `<dt>Saved</dt><dd>${n ? `In ${n} saved outfit${n > 1 ? "s" : ""}` : "Not in any saved outfit yet"}</dd>`}</dl>
      ${isCare(it) ? "" : `<div class="tags">${it.formality.map(f => `<span class="tag">${cap(f)}</span>`).join("")}${(it.seasons || []).length === 4 ? `<span class="tag season">Year-round</span>` : (it.seasons || []).map(x => `<span class="tag season">${cap(x)}</span>`).join("")}</div>`}
      ${it.note ? `<div class="note">${esc(it.note)}</div>` : ""}
      ${careBlock(it)}
      ${!it.photo ? `<div class="note">No reference photo found yet.</div>` : ""}
      ${isCare(it) || it.activeOnly ? "" : `<div class="sheet-actions"><button class="btn primary" data-build="${it.id}">Build with this</button></div>`}
    </div>
  </div>`;
  d.showModal();
}

/* ---------- laundry & care ---------- */
// Label care lives in wardrobe.json (item.care); fabric, then typical care for the item type, fill the rest. Edits made on the site are kept in this
// browser only (the site never writes to the repo) and can be copied out for an AI tool to commit.
const CARE = window.WardrobeCare;
const CE_KEY = "wardrobe.careEdits.v1";
let careEdits = (() => { try { return JSON.parse(localStorage.getItem(CE_KEY)) || {}; } catch (e) { return {}; } })();
const setCareEdits = next => { if (!store(CE_KEY, next)) return false; careEdits = next; return true; };
const careOf = it => it.id in careEdits && "care" in careEdits[it.id] ? careEdits[it.id].care : it.care;
const careEdited = it => it.id in careEdits;
const effCare = it => CARE.effective(it, careOf(it));   // label/maker first, fabric fills the gaps
let laundryGroup = "All", laundryQ = "";
const openLoads = new Set();
const srcPill = c => c ? `<span class="src src-${c.source}">${esc(CARE.SOURCE_LABEL[c.source] || "Not verified")}</span>` : `<span class="src src-none">No care info</span>`;

const effPills = it => { const e = effCare(it), l = careOf(it);
  if (!e) return srcPill(null);
  if (e.source === "fabric" || e.source === "typical") return `<span class="src src-fabric">${e.source === "fabric" ? "Fabric" : "Typical"}</span>`;
  return srcPill(l) + (e.inferred.length ? `<span class="src src-fabric">+ fabric</span>` : ""); };
function lRow(it, line, extra = "") {
  return `<button class="lrow ${extra}" data-id="${it.id}">
    <span class="lthumb">${img(it)}</span>
    <span class="ltext"><span class="lname">${esc(it.brand ? it.brand + " " : "")}${esc(shortName(it))}</span>
    ${line ? `<span class="lline">${line}</span>` : ""}
    ${careEdited(it) ? `<span class="lmeta"><span class="src src-edit">Edited here</span></span>` : ""}</span></button>`;
}
const keyLine = it => { const c = effCare(it), d = CARE.details(c).filter(x => /separately|inside out|softener|bag|Reshape|Do not bleach/.test(x)); return esc([CARE.summary(c), ...d.slice(0, 2)].filter(Boolean).join(" · ")); };

function renderLaundry() {
  const pool = ITEMS.filter(i => !removed.has(i.id) && !i.virtual && CARE.isLaundry(i));   // includes activeOnly pieces: they still get washed
  const groups = [...new Set(pool.map(i => i.group))].sort((a, b) => GROUPS.indexOf(a) - GROUPS.indexOf(b));
  if (laundryGroup !== "All" && !groups.includes(laundryGroup)) laundryGroup = "All";
  $("#laundryChips").innerHTML = ["All", ...groups].map(g => `<button class="chip ${laundryGroup === g ? "on" : ""}" data-lg="${g}">${g}<span class="n">${g === "All" ? pool.length : pool.filter(i => i.group === g).length}</span></button>`).join("");
  const items = pool.filter(i => (laundryGroup === "All" || i.group === laundryGroup) && matchesSearch(i, laundryQ));
  const narrowed = laundryGroup !== "All" || laundryQ.trim();   // when you're looking for something, every load is open
  const known = items.filter(i => CARE.sectionOf(effCare(i)) !== "unknown").length;
  $("#laundryStats").textContent = `${items.length} washable pieces${items.length - known ? ` · ${items.length - known} unknown` : ""}`;

  const nEdits = Object.keys(careEdits).length;
  const banner = nEdits ? `<div class="care-banner"><span>${nEdits} care edit${nEdits > 1 ? "s" : ""} saved on this device only.</span>
    <button class="btn small" id="copyCareEdits">Copy for Claude</button><button class="btn ghost small" id="dropCareEdits">Discard</button></div>` : "";

  // Simple buckets: how to wash, then how to dry.
  const WASH = [["cold", "Wash cold"], ["warm", "Wash warm"], ["hot", "Wash hot"], ["hand", "Hand wash"], ["dry-clean", "Dry clean only"], ["unknown", "Unknown"]];
  const DRY = [["low", "Dry low"], ["medium", "Dry medium"], ["high", "Dry high"], ["noheat", "Tumble, no heat"], ["hang", "Hang dry"], ["flat", "Lay flat"]];
  const washOf = c => !c || CARE.missing(c).length ? "unknown" : c.wash === "dry-clean" || c.wash === "no-wash" ? "dry-clean" : c.wash === "hand" ? "hand" : c.temp;
  const dryOf = c => c.dry === "tumble" ? ({low: "low", medium: "medium", high: "high", none: "noheat"}[c.heat] || "medium") : c.dry === "flat" ? "flat" : "hang";
  const extras = c => [c.cycle === "gentle" ? "gentle cycle" : null, ...(c.flags || []).filter(f => ["wash-separately", "inside-out"].includes(f)).map(f => CARE.FLAGS[f].toLowerCase())].filter(Boolean);
  const load = (key, name, list, line) => `<details class="load" data-load="${key}" ${narrowed || openLoads.has(key) ? "open" : ""}>
    <summary><b>${name}</b><span class="n">${list.length}</span><span class="load-pics" aria-hidden="true">${list.slice(0, 4).map(it => `<span>${img(it)}</span>`).join("")}</span></summary>
    <div class="lrows">${list.map(it => lRow(it, line(it))).join("")}</div></details>`;
  const buckets = {};
  items.forEach(it => { const c = effCare(it), w = washOf(c); (buckets[w] = buckets[w] || []).push(it); });

  const html = WASH.filter(([k]) => buckets[k]).map(([k, label]) => {
    const list = buckets[k];
    if (k === "unknown") return `<section class="lsec unknown"><details><summary><h2>${label}</h2><span class="n">${list.length}</span></summary>
      <div class="lrows">${list.map(it => lRow(it, "")).join("")}</div></details></section>`;
    if (k === "dry-clean") return `<section class="lsec"><div class="lsec-head"><h2>${label}</h2><span class="n">${list.length}</span></div>
      ${load(k, "Take to the cleaner", list, () => "")}</section>`;
    const byDry = {}; list.forEach(it => { const d = dryOf(effCare(it)); (byDry[d] = byDry[d] || []).push(it); });
    return `<section class="lsec"><div class="lsec-head"><h2>${label}</h2><span class="n">${list.length}</span></div>
      ${DRY.filter(([d]) => byDry[d]).map(([d, dl]) => load(`${k}-${d}`, dl, byDry[d], it => esc(extras(effCare(it)).join(" · ")))).join("")}</section>`;
  }).join("");
  $("#laundryBody").innerHTML = banner + (html || `<p class="empty">Nothing matches.</p>`);
}

function careBlock(it) {
  if (!CARE.isLaundry(it)) return "";
  const c = careOf(it), e = effCare(it);
  const complete = e && !CARE.missing(e).length;
  const provenance = !e ? "No care information"
    : e.source === "fabric" ? "Based on fabric"
    : e.source === "typical" ? "Typical care"
    : e.source === "label" ? "From garment label"
    : e.source === "manufacturer" ? "From maker"
    : "Not verified";
  const source = [provenance, e && e.inferred.length && !["fabric", "typical"].includes(e.source) ? "gaps based on fabric or item type" : "", careEdited(it) ? "edited on this device" : ""].filter(Boolean).join(" · ");
  return `<section class="care-block" aria-label="Garment care">
    <h3 class="care-h">Care</h3>
    <p class="care-sum">${esc(complete ? CARE.summary(e) : "Care instructions incomplete")}</p>
    <p class="care-origin">${esc(source)}</p>
    <details class="care-more"><summary>Care details</summary>
      <div class="care-more-body">
        ${e && CARE.details(e).length ? `<p class="care-notes">${CARE.details(e).map(esc).join(" · ")}</p>` : ""}
        ${c && c.text ? `<blockquote class="care-text">“${esc(c.text)}”</blockquote>` : ""}
        ${e && e.inferred.length && e.basis ? `<p class="care-small">${esc(e.basis)}.</p>` : ""}
        ${!complete ? `<p class="care-small">${esc(CARE.summary(e) || "No label or fabric on file.")}</p>` : ""}
        ${c && c.note ? `<p class="care-small">${esc(c.note)}</p>` : ""}
        ${c && c.url ? `<a class="care-small" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer nofollow">Care source</a>` : ""}
        <button class="btn small" data-care-edit="${it.id}">Edit care</button>
      </div>
    </details>
  </section>`;
}

function careForm(it) {
  const c = careOf(it) || {}, sel = (k, blank = "—") => `<label class="cf"><span>${k === "dryClean" ? "Dry cleaning" : cap(k)}</span><select name="${k}"><option value="">${blank}</option>${CARE.ENUM[k].map(v => `<option value="${v}" ${c[k] === v ? "selected" : ""}>${esc((CARE.WORDS[k] && CARE.WORDS[k][v]) || cap(v))}</option>`).join("")}</select></label>`;
  return `<button class="close-x" aria-label="Close">×</button>
  <form class="care-form" data-care-form="${it.id}">
    <h2>Care · ${esc(shortName(it))}</h2>
    <p class="care-small">Only if you happen to know the label. Blanks are filled from the fabric or the item type.</p>
    <label class="cf"><span>Source</span><select name="source">${CARE.ENUM.source.map(v => `<option value="${v}" ${(c.source || "label") === v ? "selected" : ""}>${CARE.SOURCE_LABEL[v]}</option>`).join("")}</select></label>
    <label class="cf wide"><span>Exact label wording</span><textarea name="text" rows="3" placeholder="e.g. Machine wash cold with like colors. Tumble dry low.">${esc(c.text || "")}</textarea></label>
    <div class="cf-grid">${sel("wash")}${sel("temp")}${sel("cycle")}${sel("dry")}${sel("heat")}${sel("bleach")}${sel("iron")}${sel("dryClean")}</div>
    <fieldset class="cf wide"><span>Special instructions</span><div class="cf-flags">${Object.entries(CARE.FLAGS).map(([k, v]) => `<label><input type="checkbox" name="flags" value="${k}" ${(c.flags || []).includes(k) ? "checked" : ""}> ${esc(v)}</label>`).join("")}</div></fieldset>
    <label class="cf wide"><span>Other label instructions</span><input name="note" value="${esc(c.note || "")}"></label>
    <label class="cf wide"><span>Source link (maker's page)</span><input name="url" type="url" value="${esc(c.url || "")}"></label>
    <div class="sheet-actions"><button class="btn primary" type="submit">Save on this device</button><button class="btn ghost" type="button" data-care-cancel="${it.id}">Cancel</button>
    ${careEdited(it) ? `<button class="btn ghost danger" type="button" data-care-reset="${it.id}">Undo my edits</button>` : ""}</div>
  </form>`;
}
function readCareForm(f) {
  const fd = new FormData(f), c = {};
  for (const k of CARE.CARE_KEYS) { if (k === "flags") continue; const v = (fd.get(k) || "").trim(); if (v) c[k] = v; }
  const flags = fd.getAll("flags"); if (flags.length) c.flags = flags;
  if (c.dry !== "tumble") delete c.heat;
  if (["dry-clean", "no-wash"].includes(c.wash)) { delete c.temp; delete c.cycle; }
  const hasData = Object.keys(c).some(k => k !== "source");
  return {care: hasData ? c : null};
}
function careExport() {
  const out = Object.entries(careEdits).map(([id, e]) => ({id, item: BY_ID[id] ? title(BY_ID[id]) + ` (${BY_ID[id].color})` : "?", ...e}));
  return `Apply these laundry care edits to data/wardrobe.json in cculton/wardrobe, following AGENTS.md ("care" replaces the item's care; null removes it):\n\n${JSON.stringify(out, null, 1)}`;
}

/* ---------- builder ---------- */
const slotMatches = (s, it) => s.accept.includes(it.slot) && (!s.sub || it.sub === s.sub) && (!s.excludeSub || it.sub !== s.excludeSub);
const slotItems = (s, items = state.build.items) => [items[s.storage || s.key]].flat().filter(Boolean).map(id => BY_ID[id]).filter(it => it && slotMatches(s, it));
function slotFor(it) { return SLOTS.find(s => slotMatches(s, it)).key; }
function setItem(it) {
  const b = state.build.items, key = slotFor(it);
  const slot = SLOTS.find(s => s.key === key), storage = slot.storage || key;
  if (state.build.auto) state.build.auto = state.build.auto.filter(k => k !== storage);
  if (storage === "extra") {
    const arr = b.extra || [];
    b.extra = arr.includes(it.id) ? arr.filter(x => x !== it.id) : [...arr.filter(id => slot.multi || !slotMatches(slot, BY_ID[id])), it.id];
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
// Bottom sheets on phones and tablets (the item pickers in Build and Pack). While closed they're inert, so
// keyboards and screen readers skip them; while open, Escape closes them and focus goes back where it was.
let sheetFrom = null;
function setSheet(el, cls, open) {
  const was = el.classList.contains("open");
  el.classList.toggle("open", open); document.body.classList.toggle(cls, open);
  el.inert = mobile() && !open;
  if (open && !was) { sheetFrom = el.matches(".picker") ? state.active : document.activeElement?.id || null; $(".sheet-close", el).focus({preventScroll: true}); }
  if (!open && was && sheetFrom) { const t = $(`#slots [data-slot="${sheetFrom}"]`) || document.getElementById(sheetFrom); (t?.matches("button") ? t : t && $("button", t))?.focus({preventScroll: true}); sheetFrom = null; }
}
const sheet = open => setSheet($(".picker"), "sheet-open", open);

const CORE = ["top", "bottom", "shoes"], LAYERS = ["hat", "outer", "jacket", "mid"], FINISH = ["tie", "belt", "socks", "watch", "extra"];
const BODY_ORDER = [...LAYERS, ...CORE, ...FINISH];   // Build and Saved outfits both read in this order
const coreDone = (b = state.build) => { const I = itemsOf(b); return !!(I.top && (I.bottom || isSuit(b.items)) && I.shoes); };
const renderSavedCount = () => $$("[data-saved-n]").forEach(x => x.textContent = outfits.length || "");
function renderBuilder() {
  const b = state.build;
  $(".builder").classList.toggle("open-mode", openMode);
  $$("#modeSeg button").forEach(x => x.classList.toggle("on", (x.dataset.mode === "open") === openMode));
  $("#surpriseAll").textContent = openMode ? "Surprise me" : "Surprise me: anything";
  $("#surpriseAll").title = openMode ? "Random outfit from the whole wardrobe, built around any pieces you picked" : "Random conditions and a random outfit";
  $("#outfitName").value = b.name;
  $$("#occasion button").forEach(x => x.classList.toggle("on", x.dataset.occ === b.occ));
  $$("#season button").forEach(x => x.classList.toggle("on", x.dataset.season === b.season));
  $$("#weather button").forEach(x => x.classList.toggle("on", x.dataset.wx === (b.weather || "clear")));
  const [rlo, rhi] = seasonRange();
  b.temp = clampT(b.temp);
  Object.assign($("#tempRange"), {min: rlo, max: rhi}); $("#tempRange").value = b.temp; $("#tempOut").textContent = `${b.temp}°F`;
  renderWx();
  $("#saveOutfit").textContent = b.editingId ? "Update outfit" : "Save outfit";

  // The board reads top down in three bands: hat and layers, then shirt/pants/shoes (always big tiles), then finishing
  // touches. Added pieces are photo tiles; empty optional slots are small "+" buttons in the band where they'll land.
  const isFilled = s => slotItems(s, b.items).length > 0;
  const tile = s => {
    if (s.key === "bottom" && isSuit()) return `<div class="slot filled locked"><div class="s-lab">${s.tile}</div><div class="s-img">${img(BY_ID[b.items.jacket])}</div><div class="s-nm">Suit trousers</div></div>`;
    const list = slotItems(s, b.items), filled = list.length > 0;
    const pic = filled ? (list.length > 1 ? `<span class="s-multi">${list.map(i => `<span>${img(i)}</span>`).join("")}</span>` : img(list[0])) : `<span class="s-plus">+</span>`;
    const kept = filled && b.auto && !b.auto.includes(s.storage || s.key), nm = list.map(shortName).join(" + ");
    const lab = filled && list[0].group === "Shorts" ? "Shorts" : filled && list[0].slot === "suit" ? "Suit" : s.tile || s.label;
    return `<div class="slot ${filled ? "filled" : ""} ${kept ? "kept" : ""} ${state.active === s.key ? "active" : ""}" data-slot="${s.key}">
      <button class="s-main" aria-label="${esc(filled ? `${s.label}: ${nm}. Change` : `Add ${s.label.toLowerCase()}`)}"><span class="s-lab">${lab}</span><span class="s-img">${pic}</span><span class="s-nm">${esc(nm)}</span></button>
      ${filled ? `<button class="rm" data-rm="${s.key}" aria-label="Remove ${esc(nm)}">×</button>` : ""}</div>`;
  };
  const band = (name, keys) => {
    const L = keys.map(k => SLOTS.find(s => s.key === k)), added = L.filter(isFilled), open = L.filter(s => !isFilled(s));
    return `<div class="band">${added.length ? `<div class="slots more">${added.map(tile).join("")}</div>` : ""}
      ${open.length ? `<div class="slot-adds" role="group" aria-label="Add ${name}">${open.map(s => `<button class="chip ${state.active === s.key ? "on" : ""}" data-slot="${s.key}">+ ${s.add || s.label}</button>`).join("")}</div>` : ""}</div>`;
  };
  $("#slots").innerHTML = `${band("layers", LAYERS)}<div class="slots core">${CORE.map(k => tile(SLOTS.find(s => s.key === k))).join("")}</div>${band("finishing touches", FINISH)}`;

  // One main button at a time: suggest, then complete, then save.
  const any = Object.keys(b.items).length > 0, done = coreDone(b);
  $("#completeOutfit").hidden = done; $("#completeOutfit").textContent = any ? "Complete outfit" : "Suggest an outfit";
  $("#saveOutfit").hidden = !done;
  $("#tryAnother").hidden = !done || !!b.editingId || !(b.auto || []).length;
  $("#copyMockup").hidden = !done;
  $("#surprise").hidden = openMode;
  $("#saveDraft").hidden = !any || done; $("#saveDraft").textContent = b.editingId ? "Update as is" : "Save unfinished outfit";
  $("#shareOutfit").hidden = $("#clearOutfit").hidden = !any;
  $(".mockup").hidden = !done;
  renderSavedCount();

  renderChecks();
  renderMockup();
  renderPicker();
}

let pickerFor = "";
function renderPicker() {
  const s = SLOTS.find(x => x.key === state.active);
  $("#pickerTitle").textContent = s ? s.label : "Pick a slot";
  if (!s) { $("#pickerGrid").innerHTML = ""; return; }
  const fit = !openMode && $("#fitOccasion").checked, occ = state.build.occ;
  const sea = state.build.season;
  if (pickerFor !== s.key) { pickerFor = s.key; $("#pickerSearch").value = ""; }
  const q = $("#pickerSearch").value;
  $("#pickerSearch").placeholder = `Search ${s.label.toLowerCase()}`;
  const list = sortItems(live().filter(i => slotMatches(s, i) && matchesSearch(i, q) && (!fit || (i.formality.includes(occ) && (!sea || i.seasons.includes(sea))))));
  const cur = slotItems(s).map(i => i.id);
  $("#pickerGrid").innerHTML = list.length ? list.map(i => cardHTML(i, cur.includes(i.id) ? "sel" : "")).join("")
    : q.trim() ? `<p class="picker-hint">Nothing matches "${esc(q.trim())}".</p>`
    : `<p class="picker-hint">Nothing in this slot fits a ${sea} ${occ} outfit. Untick "Fits occasion" to see everything.</p>`;
}

/* ---------- AI mockup prompt ---------- */
const PROMPT_ORDER = ["outer","jacket","mid","top","tie","bottom","belt","shoes","socks","watch","extra"];
function piece(it) {
  const bits = [it.color, it.brand, it.name].filter(Boolean).join(" ");
  const fl = [it.suede && !/suede/i.test(it.name) && "suede", it.pattern && "patterned", it.metal && "metal bracelet"].filter(Boolean);
  const photo = it.photo ? `, reference photo ${new URL(it.photo, location.href.split("#")[0]).href}` : "";
  return `[ID ${it.id}] ${bits}${fl.length ? ` (${fl.join(", ")})` : ""}${it.hex ? `, main color ${it.hex}` : ""}${photo}`;
}
function mockupPrompt(b = state.build) {
  const lines = [];
  PROMPT_ORDER.forEach(k => {
    const label = SLOTS.find(s => s.key === k).label;
    [b.items[k]].flat().filter(Boolean).map(id => BY_ID[id]).filter(Boolean).forEach(it => {
      const lab = it.slot === "suit" ? "Suit (jacket and matching trousers)" : it.sub === "Pocket Squares" ? "Pocket square" : it.sub === "Sunglasses" ? "Sunglasses" : it.sub === "Hats" ? "Hat" : label;
      lines.push(`- ${lab}: ${piece(it)}`);
    });
  });
  if (!lines.length) return "";
  const wx = b.weather && b.weather !== "clear" ? `, ${b.weather}` : "";
  const setting = openMode ? "a clean, neutral setting" : {casual: "a relaxed weekend setting", work: "a modern office setting", dressy: "an elegant evening or event setting"}[b.occ] || "a neutral setting";
  return imagePrompt({kind: "fashion mockup", name: b.name, order: "layers listed from the outside in", lines, setting,
    context: openMode ? "" : `Occasion: ${b.occ}. Conditions: ${b.season || ""}${b.temp != null ? `, about ${b.temp}°F` : ""}${wx}.`,
    style: "modern, clean, tailored fit with a tapered silhouette; trousers with little or no break", noun: "clothing, accessories", light: "Natural pose, soft natural light"});
}
// The wording shared by the outfit prompt (Build) and the workout prompt (Active). Change it here and both follow.
function imagePrompt({kind, name, order, lines, context, style, noun, light, setting}) {
  return [
    `Create a photorealistic, full-body ${kind} of a tall, lean man in his early 30s (6'2", about 180 lb) wearing exactly this outfit${name ? ` ("${name}")` : ""}, ${order}:`,
    "",
    "Make the man in the mockup look like the user. Use the two reference photos of the user: Reference-Photo-Body-Type (for build and proportions) and Reference-Photo-Face (for face, hair and skin tone). Also review Reference-Text-Photo-Generation and follow it. All three files are in your project context and in the Wardrobe folder you have access to. If you can't find any of them, say so.",
    "",
    ...lines,
    "",
    ...(context ? [context] : []),
    `Style: ${style}. Show every listed piece clearly and match the colors as closely as possible (hex values are approximate main colors). Don't add any ${noun} or visible logos that aren't listed. Each item has a unique ID in brackets: use these IDs to refer to items exactly (for example, when asked to change one piece). Before generating, get every reference photo (720×720 product images) and give them to the image generator as references, matching each garment to its photo. If a terminal download or web-fetch tool fails, open each link in a browser and download it from there. Only fall back to the written descriptions if no method works, and say so. ${light}, ${setting}, head-to-toe framing so the shoes are visible.`,
  ].join("\n");
}
function renderMockup() {
  const p = mockupPrompt();
  $("#mockupText").value = p || "Add some pieces to get a prompt.";
  $("#copyMockup").disabled = !p;
}
async function copyMockup() {
  const p = mockupPrompt(); if (!p) return toast("Add some pieces first");
  try { await navigator.clipboard.writeText(p); toast("Prompt copied"); }
  catch (e) { const t = $("#mockupText"); t.closest("details").open = true; t.focus(); t.select(); toast("Press Ctrl/Cmd+C to copy"); }
}

/* ---------- temperature ---------- */
const VERSION = "71";
const WEATHER = ["clear","rain","snow"];
const wxFromCode = c => c == null ? "clear" : ((c >= 71 && c <= 77) || c === 85 || c === 86) ? "snow" : ((c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95) ? "rain" : "clear";
const proof = (i, w) => !!i?.weatherproof?.includes(w);
const severe = (wx, T) => wx === "snow" || (wx === "rain" && T <= 45);   // when severe-weather-only shoes make sense
const CLIMATE_KEY = "wardrobe.climate.v1:";
// A shared or saved outfit keeps its own temperature and weather (state.pinned), even outside the local range,
// until the season or location changes. The forecast never overwrites it.
const pin = (temp, weather) => { state.pinned = {temp, weather}; };
const seasonRange = (season = state.build.season) => {
  const r = state.climate?.[season], t = season === state.build.season ? state.pinned?.temp : null;
  if (!r) return [10, 100];
  const lo = Math.max(10, r.lo), hi = Math.min(100, r.hi);
  return t == null ? [lo, hi] : [Math.min(lo, t), Math.max(hi, t)];
};
const clampT = (t, season) => { const [lo, hi] = seasonRange(season); return Math.max(lo, Math.min(hi, Math.round(t))); };
function comfort(T, occ = "casual") {
  let ideal = T <= 75 ? 3 + (75 - T) * 0.25 : Math.max(1, 3 - (T - 75) * 0.08);
  // dressed-up days are mostly indoors: tailoring + an overcoat covers short trips in real cold
  const indoor = occ === "casual" ? 0 : Math.min(5, Math.max(0, 58 - T) * 0.2);
  ideal -= indoor * 0.6;
  return {ideal, lo: Math.max(0, ideal - (2.5 + indoor * 0.4 + Math.max(0, T - 60) * 0.1)), hi: ideal + 2.5 + indoor * 0.4};
}
function warmthOf(b) { return Object.values(itemsOf(b)).flat().filter(Boolean).reduce((a, i) => a + (i.warmth || 0), 0); }
function tempBand(T) { return T <= 32 ? "Freezing" : T <= 45 ? "Cold" : T <= 58 ? "Chilly" : T <= 70 ? "Mild" : T <= 82 ? "Warm" : "Hot"; }
function hasCore(I) { const suit = I.jacket?.slot === "suit"; return !!(I.top && (I.bottom || suit)); }
function renderWarmth() {
  const b = state.build, I = itemsOf(b);
  if (!hasCore(I)) { $("#warmth").innerHTML = ""; return; }
  const W = warmthOf(b), c = comfort(b.temp, b.occ), max = 22, pct = v => `${Math.min(100, v / max * 100)}%`;
  const verdict = W < c.lo ? "too light" : W > c.hi ? "too heavy" : "about right";
  $("#warmth").innerHTML = `<div class="warmth-top"><span>Outfit warmth: <b>${verdict}</b> for ${b.temp}°F</span><span>Comfortable range shaded</span></div>
    <div class="meter"><div class="band" style="left:${pct(c.lo)};width:calc(${pct(c.hi)} - ${pct(c.lo)})"></div><div class="mark" style="left:${pct(W)}"></div></div>
    <div class="meter-scale"><span>Light</span><span>Heavy</span></div>`;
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
  if (occ) for (const it of all) {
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
  if (jacket && bottom?.kind === "jogger") warn("Tailored jacket with joggers: switch to chinos or trousers.");
  if (jacket && I.mid?.kind === "hoodie") tip("A hoodie under a tailored jacket fights the structure. A merino sweater layers cleaner.");
  if (jacket && I.outer && I.outer.id !== "070") tip(`A ${suit ? "suit" : "sport coat"} belongs under the overcoat, not a ${shortName(I.outer).toLowerCase()}.`);
  if (belt && bottom?.kind === "jogger") tip("Joggers don't take a belt.");
  if (shoes?.kind === "dress" && bottom?.kind === "shorts") warn("Dress shoes with shorts: switch to sneakers.");
  if (jacket?.id === "072" && bottom?.colorFamily === "navy") tip("A navy blazer with navy pants looks like a mismatched suit. Try gray, charcoal, olive or tobacco.");
  if (jacket?.parent && bottom && bottom.colorFamily === jacket.colorFamily) tip(`A ${jacket.color.toLowerCase()} suit jacket with ${jacket.color.toLowerCase()} pants looks like a mismatched suit. Wear the full suit, or pick contrasting trousers.`);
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
  if (occ && all.some(x => x.logo) && occ !== "casual") warn("Graphic/logo pieces belong in casual outfits only.");
  if (top && bottom && top.colorFamily === bottom.colorFamily && !["white"].includes(top.colorFamily) && !suit)
    tip(`${top.color} top with ${bottom.color.toLowerCase()} pants is very tonal. That can work, but more contrast usually reads cleaner.`);

  // season vibe
  const season = b.season;
  if (season) {
    const off = all.filter(i => i.seasons && !i.seasons.includes(season));
    const hard = off.filter(i => (season === "summer" && (i.warmth || 0) >= 5) || (season === "winter" && (isWarm(i) || ["034","035","040","079"].includes(i.id))));
    for (const i of off) (hard.includes(i) ? warn : tip)(`<b>${esc(shortName(i))}</b> is a ${i.seasons.map(cap).join("/")} piece, not ${season}.`);
    const clothes = [I.outer, I.jacket, I.mid, top, bottom].filter(Boolean);
    if (clothes.length >= 2) {
      const P = PALETTE[season];
      const antis = clothes.filter(i => P.anti.includes(i.colorFamily));
      if (antis.length) tip(`${antis.map(a => a.color).join(", ")} reads spring/summer. For ${season}, go deeper: burgundy, olive, brown or navy.`);
      const dark = clothes.filter(i => ["black","charcoal","brown"].includes(i.colorFamily)).length;
      if (season === "summer" && dark >= 2 && dark === clothes.length) tip("All dark colors read heavy for summer. Swap one piece for white, light blue or tan.");
      if (season === "spring" && dark === clothes.length && clothes.length >= 2) tip("All dark colors read wintry. Lighten one piece for spring.");
      if (season === "winter" && clothes.every(i => ["white","lightblue","tan","salmon","coral"].includes(i.colorFamily))) tip("All light colors read summery. Anchor it with charcoal, navy or a darker layer.");
      const fit = clothes.filter(i => P.fit.includes(i.colorFamily)).length / clothes.length;
      if (!off.length && !antis.length && fit >= .75 && !out.some(([l]) => l !== "good")) good(`Feels like ${season}: ${P.feel}.`);
    }
  }
  // precipitation
  const wx = b.weather;
  if (!b.open && shoes?.severeOnly && !severe(wx, b.temp ?? 65)) tip(`${shoes.name} are for severe weather (snow, or cold rain). Pick everyday shoes for ${wx === "rain" ? "mild rain" : "a normal day"}.`);
  if (wx === "rain" || wx === "snow") {
    const outer = I.outer;
    if (shoes?.suede) warn(`${shortName(shoes)} and ${wx} don't mix. The Captain boots handle it.`);
    if (wx === "snow" && shoes?.kind === "sneaker") warn("Sneakers in snow means wet socks. Wear the Captain boots.");
    if (shoes?.leatherSole) tip(`Leather soles get slick in the ${wx}. Wear boots there and change shoes at the venue if you can.`);
    else if (wx === "snow" && shoes?.kind === "dress" && !proof(shoes, "snow")) tip("Dress shoes in snow: wear boots there and change shoes at the venue if you can.");
    if (proof(shoes, wx)) good(`${shoes.color} ${shoes.name} are built for ${wx}.`);
    if (wx === "snow" && occ !== "casual" && outer?.id === "070") good("The wool overcoat handles light snow. Brush it off when you get inside.");
    else if (!proof(outer, wx)) {
      const opts = wx === "rain" ? (occ === "casual" ? "the Columbia rain jacket or Tommy soft-shell" : "an umbrella") : "the puffer, soft-shell or down coat";
      if (occ !== "casual" && wx === "rain") good(`Bring an umbrella${outer ? ` to keep the ${shortName(outer)} dry` : ""}.`);
      else (outer ? tip : warn)(`${outer ? `${shortName(outer)} isn't` : "Nothing here is"} made for ${wx}. Use ${opts}.`);
    }
  }
  if (wx === "snow" && isWarm(bottom)) warn("Shorts in snow: switch to pants.");
  // temperature
  if (hasCore(I) && b.temp != null) {
    const T = b.temp, W = warmthOf(b), c = comfort(T, occ);
    if (W < c.lo) {
      const fix = (suit || occ === "dressy") && !I.outer ? "add the overcoat" : (suit || occ === "dressy") ? "layer a merino crewneck under the jacket, or wear a heavier suit" : !I.mid && T < 68 && !isWarm(bottom) ? "add a sweater" : !I.outer && T < 65 ? "add outerwear" : isWarm(bottom) ? "swap the shorts for pants" : isWarm(top) ? "swap to long sleeves" : I.outer ? "go with a heavier coat" : "add a layer";
      (c.lo - W > 2.5 ? warn : tip)(`Too cold for ${T}°F: ${fix}.`);
    } else if (W > c.hi) {
      const layers = [I.outer, I.mid, !suit && I.jacket].filter(Boolean).sort((a, z) => (z.warmth || 0) - (a.warmth || 0));
      const fix = layers.length ? `drop the ${shortName(layers[0])}` : suit && (suit.warmth || 0) > 3 ? "the stone cotton-linen suit breathes better" : suit || jacket ? "this is as light as your tailoring gets, so take the jacket off when you can" : bottom && !isWarm(bottom) && occ === "casual" ? "switch to shorts" : "go lighter";
      (W - c.hi > 2.5 ? warn : tip)(`Too warm for ${T}°F: ${fix}.`);
    } else if (!out.some(([l]) => l !== "good")) good(`Right weight for ${T}°F.`);
  }
  const core = top && (bottom || suit) && shoes;
  if (!core) out.push(["tip", `Add ${[!top && "a shirt", !(bottom || suit) && "pants", !shoes && "shoes"].filter(Boolean).join(", ")} for a full check.`]);
  else if (!out.some(([l]) => l === "warn" || l === "tip")) good("Clean. Nothing clashing.");
  return out;
}
function renderChecks() {
  if (openMode) $("#warmth").innerHTML = ""; else renderWarmth();
  const ic = {warn:"!", tip:"•", good:"✓"};
  $("#checks").innerHTML = checks(checkView()).map(([l, t]) => `<div class="check ${l}"><span class="ic">${ic[l]}</span><span>${t}</span></div>`).join("");
}


/* ---------- surprise me ---------- */
const rnd = a => a[Math.floor(Math.random() * a.length)];
const chance = p => Math.random() < p;
const COLD_OUTER = new Set(["068","069","070","071"]);
const isWarm = i => i && (i.kind === "ss" || i.kind === "shorts");
const NEUTRAL = new Set(["navy","gray","charcoal","white","black","tan","olive","brown","lightblue","blue","silver"]);

function generate(occ, kept, T = 65, season = null, wx = "clear") {
  const fits = i => i.formality.includes(occ) && (!season || !i.seasons || i.seasons.includes(season));
  const pool = slot => live().filter(i => i.slot === slot && fits(i));
  const it = {...kept};
  const get = k => BY_ID[it[k]];
  const has = k => k in kept;

  // jacket / suit
  if (!has("jacket")) {
    if (occ === "dressy") it.jacket = rnd(chance(.6) ? pool("suit") : pool("jacket")).id;
    else if (occ === "work" && T < 85 && chance(.3)) it.jacket = rnd(pool("jacket")).id;
    else delete it.jacket;
  }
  const suit = get("jacket")?.slot === "suit", jacket = get("jacket");
  // shirt
  if (!has("top")) {
    let tops = pool("top");
    if (occ === "dressy" || suit) tops = tops.filter(t => (chance(.7) ? ["dress"] : ["dress","ocbd"]).includes(t.kind));
    else if (jacket) tops = tops.filter(t => t.collared || t.kind === "tee");
    if (T < 55) tops = tops.filter(t => t.kind !== "ss") ;
    else if (T >= 80 && occ === "casual" && chance(.8)) tops = tops.filter(t => ["tee","polo","ss"].includes(t.kind));
    it.top = rnd(tops.length ? tops : pool("top")).id;
  }
  // bottom
  if (suit) delete it.bottom;
  else if (!has("bottom")) {
    let bots = pool("bottom").filter(b => b.kind !== "jogger");
    if (jacket) bots = bots.filter(b => b.kind !== "shorts");
    bots = bots.filter(b => b.sub !== "Swim"); // swim shorts only when picked by hand
    const shortsP = occ !== "casual" || T < 68 ? 0 : T >= 80 ? .65 : .3;
    if (!chance(shortsP)) bots = bots.filter(b => b.kind !== "shorts");
    it.bottom = rnd(bots).id;
  }
  const bottom = get("bottom");
  // shoes
  if (!has("shoes")) {
    let shoes = pool("shoes");
    if (wx !== "clear") shoes = shoes.filter(s => !s.suede);
    if (!severe(wx, T)) shoes = shoes.filter(s => !s.severeOnly);
    if (bottom?.kind === "shorts") shoes = shoes.filter(s => s.kind === "sneaker");
    else if (suit || occ === "dressy") {
      shoes = shoes.filter(s => s.kind === "dress");
      const ready = shoes.filter(s => proof(s, wx));
      if (wx !== "clear" && ready.length) shoes = ready;
    }
    else if (jacket) shoes = shoes.filter(s => s.kind !== "sneaker" || s.id === "004");
    else if (wx === "snow") shoes = shoes.filter(s => proof(s, "snow"));
    else if (wx === "rain" && chance(.6)) shoes = shoes.filter(s => proof(s, "rain"));
    else if (T >= 82 && chance(.8)) shoes = shoes.filter(s => s.kind !== "boot");
    else if (T < 40 && chance(.7)) shoes = shoes.filter(s => s.kind !== "sneaker");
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
    const midP = T < 45 ? .9 : T < 60 ? .7 : T < 68 ? .3 : 0;
    if (!suit && (occ !== "dressy" || T < 50) && !isWarm(get("top")) && !isWarm(bottom) && chance(midP)) {
      let mids = pool("mid");
      if (jacket) mids = mids.filter(m => m.kind !== "hoodie");
      it.mid = rnd(mids)?.id; if (!it.mid) delete it.mid;
    }
  }
  // outerwear (it's winter-friendly by default; feel free to skip)
  if (!has("outer")) {
    delete it.outer;
    const need = comfort(T, occ).ideal - warmthOf({items: it});
    if (wx !== "clear" && occ === "casual") {
      let outs = live().filter(i => i.slot === "outer" && proof(i, wx) && fits(i));
      const cur = warmthOf({items: it}), hiW = comfort(T, occ).hi;
      outs = outs.filter(o => cur + o.warmth <= hiW + 1);
      outs.sort((a, z) => Math.abs(a.warmth - need) - Math.abs(z.warmth - need));
      if (outs.length) it.outer = rnd(outs.slice(0, 2)).id;
    } else if ((T < 65 && need > 1) || wx === "snow") {
      let outs = live().filter(i => i.slot === "outer" && (fits(i) || (i.id === "070" && (!season || i.seasons.includes(season)))));
      if (jacket) outs = outs.filter(o => o.id === "070");
      if (isWarm(get("top")) || isWarm(bottom)) outs = outs.filter(o => !COLD_OUTER.has(o.id) && o.id !== "062");
      outs = outs.filter(o => o.id !== "067" || chance(.15));
      const cur = warmthOf({items: it}), hiW = comfort(T, occ).hi;
      outs = outs.filter(o => cur + o.warmth <= hiW);
      outs.sort((a, z) => Math.abs(a.warmth - need) - Math.abs(z.warmth - need));
      const close = outs.filter(o => Math.abs(o.warmth - need) <= Math.abs((outs[0]?.warmth ?? 0) - need) + 1.5);
      if (close.length) it.outer = rnd(close).id;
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
      if (dark.length) it.socks = rnd(match.length ? match : dark).id;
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
    if (occ === "casual" && wx === "clear" && chance(.25)) { const sg = pool("extra").find(e => e.sub === "Sunglasses"); if (sg) ex.push(sg.id); }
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

function randomConditions() {
  const b = state.build; state.pinned = null;
  b.occ = rnd(["casual","casual","work","dressy"]);
  b.season = rnd(SEASONS);
  const [lo, hi] = seasonRange(b.season);
  b.temp = clampT(lo + Math.random() * (hi - lo), b.season);
  b.weather = b.temp <= 36 && chance(.35) ? "snow" : chance(.25) ? "rain" : "clear";
  state.tempTouched = state.weatherTouched = true;
}
function surprise(anything = false) {
  // "Anything" in Guided mode starts over. In Open mode it's the only Surprise button, so it keeps your own picks.
  if (anything && !openMode) { state.build.items = {}; state.build.auto = []; }
  const b = state.build;
  const auto = new Set(b.auto || []);
  const kept = {};
  for (const [k, v] of Object.entries(b.items)) if (!auto.has(k)) kept[k] = v;
  if (anything) {   // random conditions that suit the kept pieces, when any do
    const mine = Object.values(kept).flat().map(id => BY_ID[id]).filter(Boolean);
    for (let n = 0; n < 40; n++) { randomConditions(); if (mine.every(i => i.formality.includes(b.occ) && i.seasons.includes(b.season))) break; }
  }
  const lastKey = JSON.stringify(b.items);
  let best = [], bestScore = Infinity;
  const c = comfort(b.temp, b.occ);
  for (let n = 0; n < 260; n++) {
    let items;
    try { items = generate(b.occ, kept, b.temp, b.season, b.weather); } catch (e) { continue; }
    const cand = {occ: b.occ, temp: b.temp, season: b.season, weather: b.weather, items};
    const res = checks(cand);
    const score = res.filter(r => r[0] === "warn").length * 100 + res.filter(r => r[0] === "tip").length * 8 + colorPenalty(cand) + Math.abs(warmthOf(cand) - c.ideal) * 3 + Math.random() * 2;
    if (JSON.stringify(items) === lastKey) continue;
    if (score < bestScore - 4) { bestScore = score; best = [items]; }
    else if (score < bestScore + 4) best.push(items);
  }
  if (!best.length) return toast("Couldn't find a combo. Try removing a piece.");
  const items = rnd(best);
  const keptKeys = Object.keys(kept);
  state.build = {name: "", occ: b.occ, temp: b.temp, season: b.season, weather: b.weather, items, editingId: null, auto: Object.keys(items).filter(k => !keptKeys.includes(k))};
  state.active = "top";
  renderBuilder();
  const keptNames = keptKeys.map(k => [kept[k]].flat().map(id => shortName(BY_ID[id]))).flat();
  toast(anything && !openMode ? `${cap(b.season)} · ${b.temp}°F · ${b.weather} · ${b.occ}` : keptNames.length ? `Built around: ${keptNames.join(", ")}` : "Fresh outfit");
}

/* ---------- make it weird: joke outfits that break the style rules on purpose ----------
   Each theme maps slots to a test an item must pass; pieces are picked at random from the matches. */
const isSwim = i => i.sub === "Swim", isDress = i => i.kind === "dress", isLogo = i => !!i.logo, isPattern = i => !!i.pattern;
const isSneaker = i => i.kind === "sneaker", isJogger = i => i.kind === "jogger", isShorts = i => i.kind === "shorts", isHoodie = i => i.kind === "hoodie";
const any = () => true, athletic = i => i.sub === "Athletic", dressSock = i => i.sub === "Dress";
const WEIRD = [
  {name: "Camera-on from the waist up", top: isDress, tie: any, jacket: any, bottom: isSwim, shoes: isSneaker, socks: athletic, watch: i => i.formality.includes("dressy")},
  {name: "Polar vortex pool party", outer: i => i.warmth >= 6, top: i => i.kind === "ss", bottom: isSwim, shoes: i => i.severeOnly || i.kind === "boot", hat: any, glasses: any},
  {name: "Laundry day at the law firm", mid: isHoodie, top: isDress, tie: any, bottom: isJogger, belt: i => i.sub === "Dress", shoes: isDress, hat: any},
  {name: "Tailgate at the opera", outer: i => i.sub === "Coats", top: isLogo, tie: any, bottom: isJogger, shoes: isDress, hat: isLogo, square: any},
  {name: "Dad's first yacht", jacket: any, top: isLogo, tie: isPattern, bottom: isShorts, belt: i => i.sub === "Dress", shoes: isDress, socks: dressSock, hat: any, glasses: any},
  {name: "Carry-on only, wore the suitcase", outer: i => i.warmth >= 5, jacket: any, mid: isHoodie, top: i => i.collared, tie: any, bottom: isJogger, belt: any, shoes: i => i.kind === "boot", socks: any, watch: any, hat: any, glasses: any, square: any},
  {name: "Substitute gym teacher", top: i => i.kind === "polo", tie: any, bottom: isJogger, belt: any, shoes: isDress, socks: athletic, watch: i => i.formality.includes("dressy"), hat: any},
  {name: "Swamp wedding", jacket: any, top: isDress, tie: any, bottom: isShorts, belt: any, shoes: i => i.severeOnly || i.kind === "boot", hat: isLogo, square: any},
  {name: "Pattern emergency", outer: i => i.weatherproof, jacket: isPattern, top: isPattern, tie: isPattern, bottom: isShorts, shoes: i => i.kind === "boot", socks: dressSock, square: isPattern},
  {name: "Got dressed in the dark", outer: any, mid: any, top: any, tie: any, bottom: i => isSwim(i) || isJogger(i), belt: any, shoes: isDress, socks: any, hat: any, glasses: any},
];
const WEIRD_EXTRA = {hat: "Hats", glasses: "Sunglasses", square: "Pocket Squares"};
let lastWeird = null;
function weirdOutfit() {
  const theme = rnd(WEIRD.filter(t => t !== lastWeird)), items = {}, extra = [];
  for (const [k, test] of Object.entries(theme)) {
    if (k === "name") continue;
    const sub = WEIRD_EXTRA[k];
    const pick = rnd(live().filter(i => (sub ? i.slot === "extra" && i.sub === sub : i.slot === k) && test(i)));
    if (!pick) continue;
    if (sub) extra.push(pick.id); else items[k] = pick.id;
  }
  if (extra.length) items.extra = extra;
  lastWeird = theme;
  const b = state.build;
  state.build = {name: theme.name, occ: b.occ, temp: b.temp, season: b.season, weather: b.weather, items, editingId: null, auto: Object.keys(items)};
  state.active = "top";
  renderBuilder();
  toast(theme.name);
}

/* ---------- weather ---------- */
function getLoc() { try { return JSON.parse(localStorage.getItem(LOC_KEY)) || DEFAULT_LOC; } catch (e) { return DEFAULT_LOC; } }
function setLoc(l) { try { localStorage.setItem(LOC_KEY, JSON.stringify(l)); } catch (e) {} }
async function geocode(q) {
  const [city, region] = q.split(",").map(x => x.trim());
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=10&language=en&format=json`).then(r => r.json());
  let res = r.results || [];
  if (!res.length) throw new Error("not found");
  if (region) {
    const want = (STATES[region.toUpperCase()] || region).toLowerCase();
    const m = res.filter(x => (x.admin1 || "").toLowerCase() === want || (x.country || "").toLowerCase() === want || (x.country_code || "").toLowerCase() === region.toLowerCase());
    if (m.length) res = m;
  } else {
    const us = res.filter(x => x.country_code === "US");
    if (us.length) res = us;
  }
  const x = res[0];
  const st = Object.keys(STATES).find(k => STATES[k] === x.admin1);
  return {lat: x.latitude, lon: x.longitude, name: x.country_code === "US" && st ? `${x.name}, ${st}` : `${x.name}, ${x.country}`};
}
async function loadWeather(loc) {
  state.wx = {loading: true, name: loc.name || loc.q};
  renderWx();
  try {
    if (loc.lat == null) Object.assign(loc, await geocode(loc.q));
    const f = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&daily=temperature_2m_max,temperature_2m_min,weather_code&temperature_unit=fahrenheit&timezone=auto&forecast_days=1`).then(r => r.json());
    const hi = Math.round(f.daily.temperature_2m_max[0]), lo = Math.round(f.daily.temperature_2m_min[0]);
    state.wx = {name: loc.name || loc.q, hi, lo, avg: Math.round((hi + lo) / 2), cond: wxFromCode(f.daily.weather_code?.[0])};
    if (!state.weatherTouched && !state.pinned?.weather && state.build.season === seasonNow()) state.build.weather = state.wx.cond;
    setLoc(loc);
    await loadClimate(loc);
    if (!state.tempTouched) state.build.temp = clampT(state.wx.avg);
  } catch (e) {
    state.wx = {error: e.message === "not found" ? "notfound" : "network", name: loc.q || loc.name};
  }
  if (!$("#view-build").hidden) renderBuilder(); else renderWx();
}
async function loadClimate(loc) {
  const key = `${CLIMATE_KEY}${(+loc.lat).toFixed(2)},${(+loc.lon).toFixed(2)}`;
  try { const c = JSON.parse(localStorage.getItem(key)); if (c && c.spring) { state.climate = c; return; } } catch (e) {}
  try {
    const y = new Date().getFullYear() - 1, start = `${y - 9}-01-01`, end = `${y}-12-31`;
    const r = await fetch(`https://archive-api.open-meteo.com/v1/archive?latitude=${loc.lat}&longitude=${loc.lon}&start_date=${start}&end_date=${end}&daily=temperature_2m_max,temperature_2m_min&temperature_unit=fahrenheit&timezone=auto`).then(r => r.json());
    const by = {spring: {lo: [], hi: [], mean: []}, summer: {lo: [], hi: [], mean: []}, fall: {lo: [], hi: [], mean: []}, winter: {lo: [], hi: [], mean: []}};
    r.daily.time.forEach((d, i) => {
      const hi = r.daily.temperature_2m_max[i], lo = r.daily.temperature_2m_min[i];
      if (hi == null || lo == null) return;
      const s = by[seasonNow(new Date(d + "T12:00:00"))];
      s.lo.push(lo); s.hi.push(hi); s.mean.push((hi + lo) / 2);
    });
    const pct = (a, p) => { const x = [...a].sort((m, n) => m - n); return x[Math.min(x.length - 1, Math.max(0, Math.round(p * (x.length - 1))))]; };
    const out = {};
    for (const [k, v] of Object.entries(by)) {
      if (!v.lo.length) throw new Error("no data");
      out[k] = {lo: Math.floor(pct(v.lo, .02)), hi: Math.ceil(pct(v.hi, .98)), typical: Math.round(pct(v.mean, .5))};
    }
    state.climate = out;
    try { localStorage.setItem(key, JSON.stringify(out)); } catch (e) {}
  } catch (e) { state.climate = null; }
}
function renderWx() {
  const w = state.wx, el = $("#wxNote"); if (!el) return;
  const inp = $("#locInput");
  if (document.activeElement !== inp) inp.value = w?.name || getLoc().name || getLoc().q;
  if (!w) { el.textContent = ""; return; }
  if (w.loading) { el.textContent = `Getting today's weather for ${w.name}…`; return; }
  if (w.error === "notfound") { el.textContent = `Couldn't find "${w.name}". Try "City, ST".`; return; }
  if (w.error) { el.textContent = `Weather isn't available right now. Set the temperature yourself.`; return; }
  const t = state.build.temp, sea = state.build.season, c = state.climate?.[sea];
  const today = sea === seasonNow() ? `Today in ${esc(w.name)}: ${w.cond}, high ${w.hi}°, low ${w.lo}°, avg ${w.avg}°F` +
    (t !== clampT(w.avg) ? ` · <button type="button" id="useAvg">Use ${clampT(w.avg)}°F</button>` : "") : "";
  const range = c ? `${cap(sea)} in ${esc(w.name)} runs ${seasonRange()[0]}–${seasonRange()[1]}°F, typically ${c.typical}°F` +
    (sea !== seasonNow() && t !== c.typical ? ` · <button type="button" id="useTypical">Use ${c.typical}°F</button>` : "") : "";
  el.innerHTML = [tempBand(t), today, range].filter(Boolean).join(" · ");
}

/* ---------- share / load ---------- */
function toQuery(o) {
  const p = new URLSearchParams();
  if (o.name) p.set("n", o.name);
  p.set("o", o.occ);
  if (o.temp != null) p.set("t", o.temp);
  if (o.season) p.set("s", o.season);
  if (o.weather) p.set("w", o.weather);
  p.set("i", Object.entries(o.items).map(([k, v]) => `${k}.${[v].flat().join("-")}`).join(","));
  return p.toString();
}
function loadFromQuery(p) {
  const items = {};
  (p.get("i") || "").split(",").filter(Boolean).forEach(pair => {
    const [k, v] = pair.split("."), slot = SLOTS.find(s => s.key === k);
    if (!slot || !v) return;
    const ok = id => BY_ID[id] && !BY_ID[id].activeOnly && slot.accept.includes(BY_ID[id].slot);   // no workout-only pieces or wrong slots
    items[k] = k === "extra" ? v.split("-").filter(ok) : (ok(v) ? v : undefined);
    if (!items[k] || (Array.isArray(items[k]) && !items[k].length)) delete items[k];
  });
  let t = parseInt(p.get("t"), 10);
  if (!isNaN(t)) { t = Math.max(10, Math.min(100, t)); state.tempTouched = true; }
  pin(isNaN(t) ? null : t, WEATHER.includes(p.get("w")));
  state.build = {name: p.get("n") || "", occ: LEVEL[p.get("o")] !== undefined ? p.get("o") : "casual", temp: isNaN(t) ? state.build.temp : t, season: SEASONS.includes(p.get("s")) ? p.get("s") : state.build.season, weather: WEATHER.includes(p.get("w")) ? p.get("w") : state.build.weather, items, editingId: null, auto: Object.keys(items)};
  state.active = nextEmpty(items) || "top";
}
function editOutfit(o, copy = false) {
  if (o.temp != null) state.tempTouched = true;
  pin(o.temp ?? null, !!o.weather);
  state.build = {name: copy ? `${o.name} (copy)` : o.name, occ: o.occ, temp: o.temp ?? state.build.temp, season: o.season || state.build.season, weather: o.weather || state.build.weather, items: JSON.parse(JSON.stringify(o.items)), editingId: copy ? null : o.id, auto: Object.keys(o.items)};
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
  renderSavedCount();
  const occs = ["all","casual","work","dressy"];
  $("#occChips").innerHTML = occs.map(o => {
    const n = o === "all" ? outfits.length : outfits.filter(x => x.occ === o).length;
    return `<button class="chip ${state.outfitOcc === o ? "on" : ""}" data-occ="${o}">${o[0].toUpperCase() + o.slice(1)}<span class="n">${n}</span></button>`;
  }).join("");
  const list = outfits.filter(o => state.outfitOcc === "all" || o.occ === state.outfitOcc);
  // Which six photos to show when there are more: the essentials and layers first. They still appear in body order.
  const worth = ["top", "bottom", "shoes", "jacket", "outer", "mid", "hat", "tie", "belt", "watch", "socks", "extra"];
  $("#outfitGrid").innerHTML = list.length ? list.map(o => {
    const rows = BODY_ORDER.flatMap(k => slotItems(SLOTS.find(s => s.key === k), o.items).map(p => ({k, p}))), pieces = rows.map(r => r.p);
    const shown = new Set(rows.filter(r => r.p.photo).sort((a, b) => worth.indexOf(a.k) - worth.indexOf(b.k)).slice(0, 6));
    const pics = rows.filter(r => shown.has(r)).map(r => r.p);
    while (pics.length < 3 || (pics.length > 3 && pics.length < 6)) pics.push(null);
    return `<article class="ocard" data-oid="${esc(o.id)}">
      <div class="collage">${pics.map(p => `<div>${p ? img(p) : ""}</div>`).join("")}</div>
      <div class="ocard-body"><div class="meta" style="padding:0"><div class="brand">${esc(o.occ)}${o.season ? ` · ${o.season}` : ""}${o.temp != null ? ` · ${o.temp}°F` : ""}${o.weather && o.weather !== "clear" ? ` · ${o.weather}` : ""}</div></div>
        <h3>${esc(o.name || "Untitled outfit")}</h3>
        <div class="list">${pieces.map(p => removed.has(p.id) ? `<s>${esc(shortName(p))}</s>` : esc(shortName(p))).join(" · ")}</div>
        ${pieces.some(p => removed.has(p.id)) ? `<div class="note">Includes a piece you removed.</div>` : ""}
        <div class="ocard-actions">
          <button class="btn" data-act="edit">Edit</button>
          <button class="btn ghost" data-act="link">Copy link</button>
          <button class="btn ghost" data-act="dup">Duplicate</button>
          <button class="btn ghost danger" data-act="del">Delete</button>
        </div></div></article>`;
  }).join("") : `<p class="empty">No outfits yet. Head to <a href="#build">Build</a> to make one.</p>`;
}

/* ---------- fit & measurements ---------- */
let MEAS = null;
const UNIT_KEY = "wardrobe.units.v1";
let units = "in";
try { units = localStorage.getItem(UNIT_KEY) === "cm" ? "cm" : "in"; } catch (e) {}
const trimNum = n => String(+n.toFixed(1)).replace(/\.0$/, "");
const fracIn = n => { const w = Math.floor(n), f = n - w; const map = {0.25: "¼", 0.5: "½", 0.75: "¾"}; const k = Object.keys(map).find(x => Math.abs(f - x) < .01); return k ? `${w || ""}${map[k]}` : trimNum(n); };
function fmtMeasure(r) {
  if (r.format === "height") {
    if (units === "cm") return `${Math.round(r.in * 2.54)} cm`;
    return `${Math.floor(r.in / 12)}′${r.in % 12}″`;
  }
  if (r.lb != null) return `${r.approx ? "~" : ""}${units === "cm" ? Math.round(r.lb * 0.4536) + " kg" : r.lb + " lb"}`;
  if (r.in != null) {
    const one = v => units === "cm" ? trimNum(v * 2.54) : fracIn(v);
    const val = Array.isArray(r.in) ? `${one(r.in[0])}–${one(r.in[1])}` : one(r.in);
    return `${r.approx ? "~" : ""}${val}${units === "cm" ? " cm" : "″"}`;
  }
  return esc(r.value ?? "");
}
const monthYear = d => { const [y, m, dd] = d.split("-").map(Number); return new Date(y, (m || 1) - 1, dd || 1).toLocaleDateString("en-US", {month: "long", year: "numeric"}); };
function sizeTable() {
  const groups = [["Shirts", i => i.slot === "top"], ["Pants & shorts", i => i.slot === "bottom"], ["Tailoring", i => i.group === "Tailoring"], ["Sweaters & outerwear", i => ["mid", "outer"].includes(i.slot)], ["Footwear", i => i.slot === "shoes"], ["Belts", i => i.slot === "belt"]];
  return groups.map(([label, test]) => {
    const rows = {};
    live().filter(i => test(i) && i.size).forEach(i => {
      const line = i.brand || "Unbranded";
      const key = `${line}|${i.size}`;
      (rows[key] ||= {brand: line, size: i.size, items: []}).items.push(i);
    });
    const list = Object.values(rows).sort((a, b) => a.brand.localeCompare(b.brand) || a.size.localeCompare(b.size));
    if (!list.length) return "";
    return `<div class="fit-card" id="size-${label.split(" ")[0].toLowerCase()}"><h3>${label}</h3><div class="size-list">${list.map(r => `<details class="size-row">
      <summary class="size-head"><b>${esc(r.brand)}</b><span class="size-pill">${esc(r.size)}</span></summary>
      <div class="size-items">${r.items.map(i => `<a href="#closet" data-open="${i.id}">${esc(shortName(i))}</a>${i.note && i.note.length <= 24 ? ` <span class="muted">(${esc(i.note.toLowerCase())})</span>` : ""}`).join(" · ")}</div></details>`).join("")}</div></div>`;
  }).join("");
}
function traitBar(t) {
  const pos = v => `${Math.max(2, Math.min(98, v / 3 * 100))}%`;
  return `<div class="trait"><div class="trait-label">${esc(t.label)}</div>
    <div class="trait-bar">${t.scale.map(s => `<span>${esc(s)}</span>`).join("")}
      <i class="mk l" style="left:${pos(t.left)}" title="Left foot">L</i><i class="mk r" style="left:${pos(t.right)}" title="Right foot">R</i></div></div>`;
}
function measureCard(title, rows, sub) {
  return `<div class="fit-card"><h3>${esc(title)}</h3>${sub ? `<p class="fit-sub">${sub}</p>` : ""}
    <dl class="mlist">${rows.map(r => `<div><dt>${esc(r.label)}</dt><dd>${fmtMeasure(r)}</dd></div>`).join("")}</dl></div>`;
}
const fitOpen = new Set();
function renderFit() {
  $$("#unitToggle button").forEach(b => b.classList.toggle("on", b.dataset.unit === units));
  if (!MEAS) { $("#fitBody").innerHTML = `<p class="empty">Couldn't load measurements.</p>`; return; }
  const M = MEAS;
  $("#fitStats").textContent = `Updated ${monthYear(M.updated)}`;
  const f = M.feet, pc = M.properCloth;
  // Reference sections stay folded; the buttons at the top jump to a section and open it.
  const sec = (id, name, sub, html) => `<details class="fit-sec" id="fit-${id}" ${fitOpen.has(id) ? "open" : ""}><summary class="fit-h">${name}${sub ? ` <span>${sub}</span>` : ""}</summary>${html}</details>`;
  const jumps = [["size-footwear", "Shoes"], ["size-shirts", "Shirts"], ["size-pants", "Pants"], ["size-tailoring", "Jackets & suits"], ["size-sweaters", "Sweaters & outerwear"], ["size-belts", "Belts"], ["fit-body", "Body"], ["fit-garments", "Garments"], ...(f ? [["fit-feet", "Foot scan"]] : []), ...(pc ? [["fit-proper", "Proper Cloth"]] : [])];
  $("#fitBody").innerHTML = `
    <div class="chips jumps" role="group" aria-label="Jump to">${jumps.map(([id, l]) => `<button class="chip" data-new data-jump="${id}">${l}</button>`).join("")}</div>
    ${M.summary?.length ? `<div class="fit-summary"><h2>At a glance</h2><ul>${M.summary.map(x => `<li><b>${esc(x.label)}</b><span>${esc(x.text)}</span></li>`).join("")}</ul></div>` : ""}
    ${M.notes?.length ? `<div class="fit-notes">${M.notes.map(n => `<p>${esc(n)}</p>`).join("")}</div>` : ""}
    <h2 class="fit-h" id="fit-sizes">Sizes by brand <span>from your closet. Tap a size to see the pieces</span></h2>
    <div class="fit-grid wide">${sizeTable()}</div>
    ${sec("body", "Body and fit rules", "", `    <div class="fit-grid">${measureCard(M.body.title, M.body.rows, esc(M.body.source))}
      ${M.fitRules?.length ? `<div class="fit-card"><h3>How things should fit</h3><ul class="rules">${M.fitRules.map(r => `<li>${esc(r)}</li>`).join("")}</ul></div>` : ""}</div>`)}
    ${sec("garments", "Garment measurements", "laid flat, what fits well", `    <div class="fit-grid">${M.garments.map(g => measureCard(g.title, g.rows)).join("")}</div>`)}
    ${f ? sec("feet", "Foot scan", `${esc(f.source)} · ${monthYear(f.date)}`, `    <div class="fit-grid">
      <div class="fit-card"><h3>Scanned size</h3><div class="foot-size"><div><b>${esc(f.size.left)}</b><span>Left</span></div><div><b>${esc(f.size.right)}</b><span>Right</span></div></div>
        <p class="fit-sub">US men's. Your shoes run from ${(() => { const s = live().filter(i => i.slot === "shoes" && i.size).map(i => parseFloat(i.size)).filter(n => !isNaN(n)); return s.length ? `${Math.min(...s)} to ${Math.max(...s)}` : "n/a"; })()} depending on the brand.</p></div>
      <div class="fit-card span2"><h3>Shape <span class="legend"><i class="mk l">L</i> left <i class="mk r">R</i> right</span></h3>${f.traits.map(traitBar).join("")}</div>
    </div>`) : ""}
    ${pc ? sec("proper", "Proper Cloth profile", monthYear(pc.date), `    <div class="fit-grid">${measureCard("Saved sizes", pc.sizes)}${measureCard("Estimated body measurements", pc.estimated, "Proper Cloth's estimates from the sizes above")}</div>`) : ""}`;
}

/* ---------- insights: versatility + use-case balance ---------- */
// An "outfit" is shirt + pants + shoes (or suit + shirt + shoes) that passes checks() with no
// warnings for an occasion all three are tagged for, in a season all three share. Layers and ties
// score the outfits they can go over. Belts, watches, socks and extras aren't scored.
const OCCS = ["casual", "work", "dressy"];
const TARGET = {casual: 75, work: 15, dressy: 10};   // share of the owner's days
const SCORED = new Set(["top", "bottom", "shoes", "mid", "outer", "jacket", "suit", "tie"]);
const CLOTHES = ["top", "bottom", "shoes", "mid", "outer", "jacket", "suit"];
const SLOT_NOUN = {top: "shirts", bottom: "pants & shorts", shoes: "shoes", mid: "sweaters & hoodies", outer: "outerwear", jacket: "jackets", suit: "suits", tie: "ties"};
const unscored = i => !SCORED.has(i.slot) ? "Accessories aren't scored." : i.severeOnly ? "Severe-weather only, so it isn't scored." : i.sub === "Swim" ? "Swim shorts aren't scored." : null;
const commonSeason = (...xs) => SEASONS.some(s => xs.every(x => !x.seasons || x.seasons.includes(s)));
let VERS = null;
// Tips that only say a piece is missing (no belt, no jacket yet) don't count against an outfit.
const MISSING_TIP = /^(Leather shoes with belt-loop|Dressy events usually|Add |A tie without a jacket)/;
function versatility() {
  if (VERS) return VERS;
  const L = live().filter(i => !unscored(i));
  // checks() only reads these fields (plus a few hard-coded ids), so pieces with the same
  // signature always get the same verdict. Memoizing on signatures keeps this fast as the closet grows.
  const SPECIAL = new Set([...COLD_OUTER, "070", "072", "034", "035", "040", "079"]);
  const sigs = new Map(), verdicts = new Map();
  const sig = id => { if (!sigs.has(id)) { const i = BY_ID[id]; sigs.set(id, SPECIAL.has(id) ? `#${id}` : JSON.stringify([i.slot, i.kind, i.colorFamily, i.formality, i.seasons, i.collared, i.pattern, i.accent, i.logo, i.leather, i.tone, i.suede, i.leatherSole, i.braided, i.metal, i.square, i.weatherproof, i.severeOnly])); } return sigs.get(id); };
  const clean = (occ, season, items) => {
    const key = `${occ}|${season}|${Object.entries(items).map(([k, v]) => `${k}:${sig(v)}`).join("|")}`;
    if (verdicts.has(key)) return verdicts.get(key);
    const b = {occ, season, weather: "clear", items};
    const ok = colorPenalty(b) < 2 && !checks(b).some(([l, t]) => l === "warn" || (l === "tip" && !MISSING_TIP.test(t)));
    verdicts.set(key, ok);
    return ok;
  };
  // Shoes only interact with the bottoms (or suit) in checks(), so an outfit is clean when its
  // shirt + bottoms are clean together and its shoes are clean with the bottoms. Checking those
  // two pairs separately gives the same answer as checking all three, far faster.
  const memo = new Map();
  const shoeOK = (occ, season, items, s) => {
    const base = items.jacket ? {jacket: items.jacket} : {bottom: items.bottom};
    const k = `${occ}${season}${base.jacket || base.bottom}|${s.id}`;
    if (!memo.has(k)) memo.set(k, clean(occ, season, {...base, shoes: s.id}));
    return memo.get(k);
  };
  const per = Object.fromEntries(L.map(i => [i.id, new Set()]));
  const coreOcc = new Map(), pairs = {};
  for (const occ of OCCS) {
    pairs[occ] = [];
    const pick = s => L.filter(i => i.slot === s && i.formality.includes(occ));
    const tops = pick("top"), bottoms = pick("bottom"), shoes = pick("shoes");
    const bases = [];
    for (const t of tops) {
      for (const b of bottoms) bases.push([{top: t.id, bottom: b.id}, [t, b]]);
      for (const j of pick("suit")) bases.push([{jacket: j.id, top: t.id}, [j, t]]);
    }
    for (const [items, xs] of bases) {
      const pk = Object.values(items).join("|"), pair = {items, xs, cores: {}};
      for (const season of SEASONS) {
        if (!xs.every(x => x.seasons.includes(season)) || !clean(occ, season, items)) continue;
        for (const s of shoes) {
          if (!s.seasons.includes(season) || !shoeOK(occ, season, items, s)) continue;
          const k = `${pk}|${s.id}`;
          if (!coreOcc.has(k)) coreOcc.set(k, {n: coreOcc.size, occ: new Set()});
          const c = coreOcc.get(k), slotKey = c.n * 4 + SEASONS.indexOf(season);   // integers keep the sets fast
          c.occ.add(occ);
          [...xs, s].forEach(x => per[x.id].add(slotKey));
          (pair.cores[season] ||= []).push(slotKey);
        }
      }
      if (Object.keys(pair.cores).length) pairs[occ].push(pair);
    }
  }
  for (const it of L.filter(i => ["mid", "outer", "jacket", "tie"].includes(i.slot))) {
    const slot = slotFor(it);
    for (const occ of it.formality) for (const p of pairs[occ]) {
      if (p.items[slot]) continue;
      for (const [season, ks] of Object.entries(p.cores))
        if (it.seasons.includes(season) && clean(occ, season, {...p.items, [slot]: it.id})) ks.forEach(k => per[it.id].add(k));
    }
  }
  // An outfit counts once per season it works in, divided by 4: a year-round outfit = 1.
  const score = Object.fromEntries(Object.entries(per).map(([id, s]) => [id, Math.round(s.size / 4)]));
  const rank = {}, ratio = {}, median = {};
  for (const slot of SCORED) {
    const xs = L.filter(i => i.slot === slot).sort((a, b) => score[b.id] - score[a.id]);
    const med = xs.length ? score[xs[Math.floor(xs.length / 2)].id] : 0;
    median[slot] = med;
    xs.forEach((i, n) => { rank[i.id] = [n + 1, xs.length]; ratio[i.id] = score[i.id] / (med || 1); });
  }
  const occCount = Object.fromEntries(OCCS.map(o => [o, [...coreOcc.values()].filter(c => c.occ.has(o)).length]));
  return VERS = {score, rank, ratio, median, occCount, total: coreOcc.size};
}
function versLine(it) {
  const why = unscored(it);
  if (why) return SCORED.has(it.slot) ? `<span class="muted">${why}</span>` : "";
  const V = versatility(), n = V.score[it.id] ?? 0, [r, of] = V.rank[it.id] || [0, 0];
  return `${n.toLocaleString()} outfit${n === 1 ? "" : "s"} <span class="muted">· #${r} of ${of} ${SLOT_NOUN[it.slot]}</span>`;
}
const OCC_COLOR = {casual: "#5a7f3e", work: "#c98a3b", dressy: "#5570b0"};   // validated: CVD-safe, 3:1 on white
const INS_CATS = [["top", "Shirts"], ["bottom", "Pants & shorts"], ["shoes", "Shoes"], ["mid", "Sweaters & hoodies"], ["outer", "Outerwear"], ["jacket", "Jackets"], ["suit", "Suits"], ["tie", "Ties"]];
let insCat = "top", insAll = false;
function segBar(label, parts) {
  return `<div class="seg-row"><div class="seg-lab">${label}</div>
    <div class="segbar" role="img" aria-label="${label}: ${parts.map(([o, v]) => `${o} ${v}%`).join(", ")}">${parts.map(([o, v]) => v > 0
      ? `<span style="flex:${v} 1 0;background:${OCC_COLOR[o]}" title="${cap(o)} · ${v}%">${v >= 9 ? `${v}%` : ""}</span>` : "").join("")}</div></div>`;
}
function insCard(it, tone) {
  const V = versatility(), [r, of] = V.rank[it.id];
  return `<a class="ins-card ${tone}" href="#closet" data-open="${it.id}">
    <span class="ins-ph">${img(it)}</span>
    <span class="ins-big">${V.score[it.id].toLocaleString()}<small>outfits</small></span>
    <span class="ins-cnm">${esc(shortName(it))}</span>
    <span class="ins-sub">#${r} of ${of} ${SLOT_NOUN[it.slot]}</span></a>`;
}
function lineup(slot) {
  const V = versatility(), xs = live().filter(i => i.slot === slot && !unscored(i)).sort((a, b) => V.score[b.id] - V.score[a.id]);
  if (!xs.length) return `<p class="empty">Nothing here yet.</p>`;
  const max = Math.max(1, V.score[xs[0].id]), med = V.median[slot], mx = med / max * 100;
  return `<div class="lineup">
    <div class="lineup-ref" aria-hidden="true"><i style="--x:${mx}%"><b>median ${med.toLocaleString()}</b></i></div>
    ${(insAll ? xs : xs.slice(0, 10)).map((i, n) => `<a class="lu-row" href="#closet" data-open="${i.id}" title="${esc(title(i))}: ${V.score[i.id].toLocaleString()} outfits">
      <span class="lu-rk">${n + 1}</span><span class="lu-th">${img(i)}</span>
      <span class="lu-nm"><b>${esc(shortName(i))}</b><span>${esc(i.brand || i.sub)}</span></span>
      <span class="lu-track"><i style="width:${Math.max(1.5, V.score[i.id] / max * 100)}%"></i></span>
      <span class="lu-n">${V.score[i.id].toLocaleString()}</span></a>`).join("")}</div>
    ${xs.length > 10 ? `<button class="lu-more" data-more>${insAll ? "Show top 10" : `Show all ${xs.length}`}</button>` : ""}`;
}
function renderLineup() {
  $("#insChips").innerHTML = INS_CATS.filter(([s]) => live().some(i => i.slot === s && !unscored(i)))
    .map(([s, l]) => `<button class="chip ${insCat === s ? "on" : ""}" data-cat="${s}">${l}<span class="n">${live().filter(i => i.slot === s && !unscored(i)).length}</span></button>`).join("");
  $("#insLineup").innerHTML = lineup(insCat);
}
function renderInsights() {
  $("#insBody").innerHTML = `<p class="empty">Running the numbers…</p>`;
  setTimeout(() => {
    const L = live(), clothes = L.filter(i => CLOTHES.includes(i.slot));
    if (!clothes.length) { $("#insStats").textContent = ""; $("#insBody").innerHTML = `<p class="empty">Add some clothes to see insights.</p>`; return; }
    const V = versatility();
    // use-case balance: each piece split evenly across the occasions it's tagged for
    const share = {casual: 0, work: 0, dressy: 0};
    clothes.forEach(i => i.formality.forEach(f => share[f] += 1 / i.formality.length));
    const raw = OCCS.map(o => share[o] / clothes.length * 100), pct = {};
    const fl = raw.map(Math.floor); let left = 100 - fl.reduce((a, b) => a + b, 0);   // largest remainder, so the bar sums to 100
    raw.map((v, n) => [v - fl[n], n]).sort((a, b) => b[0] - a[0]).forEach(([, n]) => { if (left-- > 0) fl[n]++; });
    OCCS.forEach((o, n) => pct[o] = fl[n]);
    const verdict = o => { const r = pct[o] / TARGET[o]; return r >= 1.4 ? ["over", "Overbuilt"] : r <= .7 ? ["thin", "Thin"] : ["ok", "On track"]; };
    const thin = OCCS.filter(o => verdict(o)[0] === "thin"), over = OCCS.filter(o => verdict(o)[0] === "over");
    const lean = over.length ? `Your closet leans ${over.length > 1 ? "toward " + over.join(" and ") : "toward " + over[0]}` : thin.length ? "Your closet is close to how you live" : "Your closet matches how you live";
    const headline = `${lean}${thin.length ? `${over.length ? ", and" : ", but"} ${thin.join(" and ")} ${thin.length > 1 ? "are" : "is"} thin` : ""}.`;
    const cats = [["Shirts", ["top"]], ["Bottoms", ["bottom"]], ["Shoes", ["shoes"]], ["Layers", ["mid", "outer"]], ["Tailoring", ["jacket", "suit"]]];
    const cnt = (o, slots) => clothes.filter(i => slots.includes(i.slot) && i.formality.includes(o)).length;
    const colMax = cats.map(([, s]) => Math.max(1, ...OCCS.map(o => cnt(o, s))));
    const outMax = Math.max(1, ...OCCS.map(o => V.occCount[o]));
    const tint = r => `background:rgba(90,127,62,${(0.06 + r * 0.30).toFixed(3)})`;

    const scored = L.filter(i => !unscored(i)), big = new Set(INS_CATS.map(([s]) => s).filter(s => scored.filter(i => i.slot === s).length >= 4));
    const pool = scored.filter(i => big.has(i.slot));
    const byRatio = [...pool].sort((a, b) => V.ratio[b.id] - V.ratio[a.id] || V.score[b.id] - V.score[a.id]);
    const top = byRatio.slice(0, 6), low = byRatio.filter(i => !top.includes(i)).slice(-6).reverse();
    if (!scored.some(i => i.slot === insCat)) insCat = (INS_CATS.find(([s]) => scored.some(i => i.slot === s)) || ["top"])[0];

    $("#insStats").textContent = `${V.total.toLocaleString()} outfits from ${scored.length} pieces`;
    $("#insBody").innerHTML = `
      <section class="ins-sec">
        <div class="ins-head"><span class="eyebrow">Balance</span><h2 class="ins-lede">${esc(headline)}</h2></div>
        <div class="fit-card bal2">
          ${segBar("Your days", OCCS.map(o => [o, TARGET[o]]))}
          ${segBar("Your closet", OCCS.map(o => [o, pct[o]]))}
          <div class="bal-stats">${OCCS.map(o => { const [cls, lab] = verdict(o), d = pct[o] - TARGET[o]; return `<div class="bal-stat">
            <div class="bs-name"><i class="sw" style="background:${OCC_COLOR[o]}"></i>${cap(o)}</div>
            <div class="bs-fig">${pct[o]}<small>%</small></div>
            <div class="bs-meta">${d === 0 ? "matches target" : `${d > 0 ? "+" : "−"}${Math.abs(d)} pts vs ${TARGET[o]}% target`}</div>
            <span class="pill ${cls}">${cls === "ok" ? "✓" : cls === "thin" ? "↓" : "↑"} ${lab}</span></div>`; }).join("")}</div>
          <p class="fit-sub">Clothes and shoes only. A piece tagged for two occasions counts half to each.</p>
        </div>
        <div class="fit-card ins-table"><h3>Pieces by occasion</h3><table>
          <thead><tr><th></th>${cats.map(([c]) => `<th>${c}</th>`).join("")}<th>Outfits</th></tr></thead>
          <tbody>${OCCS.map(o => `<tr><th><i class="sw" style="background:${OCC_COLOR[o]}"></i>${cap(o)}</th>${cats.map(([, s], n) => { const v = cnt(o, s); return `<td><span class="cell" style="${tint(v / colMax[n])}">${v}</span></td>`; }).join("")}
            <td class="out"><span class="ob"><i style="width:${V.occCount[o] / outMax * 100}%"></i></span>${V.occCount[o].toLocaleString()}</td></tr>`).join("")}</tbody></table>
          <p class="fit-sub">Darker cells = more pieces in that column. Counts include every occasion a piece is tagged for.</p></div>
      </section>

      <section class="ins-sec">
        <div class="ins-head"><span class="eyebrow">Versatility</span><h2 class="ins-lede">${V.total ? "Which pieces pull their weight." : "No complete outfits yet."}</h2></div>
        ${V.total ? `${pool.length ? `<h3 class="ins-h3">Workhorses <span>most outfits for their category</span></h3>
        <div class="ins-gallery">${top.map(i => insCard(i, "hi")).join("")}</div>
        <h3 class="ins-h3">Least versatile <span>cut candidates, or pieces waiting on a partner</span></h3>
        <div class="ins-gallery">${low.map(i => insCard(i, "lo")).join("")}</div>` : ""}
        <h3 class="ins-h3">By category <span>ranked by outfits<span class="ref-note">; dashed line is the median</span></span></h3>
        <div class="chips ins-chips" id="insChips"></div>
        <div class="fit-card" id="insLineup"></div>` : `<p class="fit-sub">An outfit needs a shirt, bottoms and shoes tagged for the same occasion and season.</p>`}
        <p class="fit-sub ins-foot">How it's counted: an outfit is a shirt, bottoms and shoes (or a suit, shirt and shoes) that passes the site's style checks with no warnings or style tips, for an occasion and season they share. Each outfit counts once per season it works in, divided by four, so a year-round outfit counts as 1 and a summer-only outfit as ¼. Sweaters, outerwear, jackets and ties score the outfits they can go over. Duck boots, swim shorts and accessories aren't scored.</p>
      </section>`;
    if (V.total) renderLineup();
  }, 20);
}

/* ---------- events ---------- */
function bind() {
  window.addEventListener("hashchange", route);
  $("#search").addEventListener("input", e => { state.q = e.target.value; renderCloset(); });
  $("#sortBy").value = state.sort;
  $("#subToggle").checked = state.subgroups;
  // Closet and Gear share one sort and subgroup choice.
  const redraw = () => { $("#sortBy").value = state.sort; $("#subToggle").checked = state.subgroups; renderCloset(); if (aw.tab === "gear" && !$("#view-active").hidden) renderGear(); };
  ["#subToggle", "#awSub"].forEach(s => $(s).addEventListener("change", e => { state.subgroups = e.target.checked; try { localStorage.setItem("wardrobe.subgroups.v2", state.subgroups ? "1" : "0"); } catch (x) {} redraw(); }));
  ["#sortBy", "#awSort"].forEach(s => $(s).addEventListener("change", e => { state.sort = e.target.value; try { localStorage.setItem("wardrobe.sort.v2", state.sort); } catch (x) {} redraw(); }));
  $("#useFilter").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    state.use = b.dataset.use; $$("#useFilter button").forEach(x => x.classList.toggle("on", x === b)); renderCloset();
  });
  $("#closetGrid").addEventListener("click", e => {
    const c = e.target.closest(".card"); if (c) return openItem(c.dataset.id);
    if (e.target.closest("[data-clear]")) {
      state.q = $("#search").value = ""; state.use = "all"; $$("#useFilter button").forEach(x => x.classList.toggle("on", x.dataset.use === "all")); renderCloset();
    }
  });
  $$(".filter-btn").forEach(b => b.addEventListener("click", () => b.setAttribute("aria-expanded", document.getElementById(b.getAttribute("aria-controls")).classList.toggle("open"))));
  window.matchMedia("(max-width:900px)").addEventListener("change", () => { if (!$("#view-closet").hidden) renderCloset(); if (!$("#view-active").hidden && aw.tab === "gear") renderGear(); });
  $("#laundryChips").addEventListener("click", e => { const c = e.target.closest(".chip"); if (c) { laundryGroup = c.dataset.lg; renderLaundry(); } });
  $("#laundrySearch").addEventListener("input", e => { laundryQ = e.target.value; renderLaundry(); });
  $("#laundryBody").addEventListener("toggle", e => {   // remember which loads you opened, but not ones a search opened
    const k = e.target.dataset?.load; if (!k || laundryGroup !== "All" || laundryQ.trim()) return;
    if (e.target.open) openLoads.add(k); else openLoads.delete(k);
  }, true);
  $("#laundryBody").addEventListener("click", e => {
    const r = e.target.closest(".lrow"); if (r) return openItem(r.dataset.id);
    if (e.target.closest("#copyCareEdits")) {
      const t = careExport();
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast("Copied. Paste it to Claude to save for good"), () => { prompt("Copy this:", t); });
    }
    if (e.target.closest("#dropCareEdits") && confirm("Discard care edits saved on this device?") && setCareEdits({})) renderLaundry();
  });

  const dlg = $("#itemDialog");
  const afterCare = () => { if (!$("#view-laundry").hidden) renderLaundry(); };
  dlg.addEventListener("submit", e => {
    const f = e.target.closest("[data-care-form]"); if (!f) return;
    e.preventDefault();
    const id = f.dataset.careForm, v = readCareForm(f), it = BY_ID[id];
    const e2 = {};
    if (JSON.stringify(v.care) !== JSON.stringify(it.care ?? null)) e2.care = v.care;
    const next = {...careEdits};
    if (Object.keys(e2).length) next[id] = e2; else delete next[id];
    if (setCareEdits(next)) { openItem(id); afterCare(); toast("Saved on this device"); }   // on failure the form stays open
  });
  dlg.addEventListener("click", e => {
    if (e.target === dlg || e.target.closest(".close-x")) return dlg.close();
    const ce = e.target.closest("[data-care-edit]");
    if (ce) { dlg.innerHTML = careForm(BY_ID[ce.dataset.careEdit]); dlg.scrollTop = 0; return; }
    const cc = e.target.closest("[data-care-cancel]");
    if (cc) return openItem(cc.dataset.careCancel);
    const cr = e.target.closest("[data-care-reset]");
    if (cr) {
      const next = {...careEdits}; delete next[cr.dataset.careReset];
      if (setCareEdits(next)) { openItem(cr.dataset.careReset); afterCare(); toast("Back to the site's data"); }
      return;
    }
    const bb = e.target.closest("[data-build]");
    if (bb) {
      const it = BY_ID[bb.dataset.build];
      if (it.slot === "extra" ? !(state.build.items.extra || []).includes(it.id) : state.build.items[slotFor(it)] !== it.id) setItem(it);
      state.active = nextEmpty(state.build.items) || slotFor(it);
      dlg.close(); location.hash = "#build"; toast("Added to outfit");
    }
  });

  $("#slots").addEventListener("click", e => {
    const rm = e.target.closest("[data-rm]");
    if (rm) {
      e.stopPropagation();
      const slot = SLOTS.find(s => s.key === rm.dataset.rm), storage = slot.storage || slot.key;
      if (storage === "extra") {
        const rest = (state.build.items.extra || []).filter(id => BY_ID[id] && !slotMatches(slot, BY_ID[id]));
        if (rest.length) state.build.items.extra = rest; else delete state.build.items.extra;
      } else delete state.build.items[storage];
      state.active = slot.key; return renderBuilder();
    }
    const s = e.target.closest("[data-slot]"); if (!s) return;
    state.active = s.dataset.slot; renderBuilder();
    if (mobile()) { sheet(true); $("#pickerGrid").scrollTop = 0; }
  });
  $("#pickerGrid").addEventListener("click", e => {
    const c = e.target.closest(".card"); if (!c) return;
    const it = BY_ID[c.dataset.id]; setItem(it); renderBuilder();
    if (mobile() && slotFor(it) !== "extra") sheet(false);
  });
  $("#pickerSearch").addEventListener("input", renderPicker);
  $("#closePicker").addEventListener("click", () => sheet(false));
  $("#sheetScrim").addEventListener("click", () => sheet(false));
  $("#fitOccasion").addEventListener("change", renderPicker);
  $("#weather").addEventListener("click", e => {
    const btn = e.target.closest("button"); if (!btn) return;
    const b = state.build; b.weather = btn.dataset.wx; state.weatherTouched = true;
    if (b.weather === "snow" && b.temp > 38) b.temp = clampT(Math.min(34, b.temp));
    renderBuilder();
  });
  $("#season").addEventListener("click", e => {
    const btn = e.target.closest("button"); if (!btn) return;
    const sea = btn.dataset.season, b = state.build;
    if (sea === b.season) return;
    b.season = sea; state.pinned = null;
    if (sea === seasonNow() && state.wx?.avg != null) b.temp = clampT(state.wx.avg);
    else if (state.climate?.[sea]) b.temp = clampT(state.climate[sea].typical);
    else b.temp = clampT(b.temp);
    renderBuilder();
  });
  $("#occasion").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { state.build.occ = b.dataset.occ; renderBuilder(); } });
  $("#outfitName").addEventListener("input", e => state.build.name = e.target.value);
  $("#surprise").addEventListener("click", () => surprise(false));
  $("#surpriseAll").addEventListener("click", () => surprise(true));
  $("#makeWeird").addEventListener("click", weirdOutfit);
  $("#tempRange").addEventListener("input", e => {
    state.build.temp = clampT(+e.target.value); state.tempTouched = true;
    $("#tempOut").textContent = `${state.build.temp}°F`; renderWx(); renderChecks();
  });
  $("#wxNote").addEventListener("click", e => {
    if (e.target.id === "useAvg") { state.build.temp = clampT(state.wx.avg); state.tempTouched = false; renderBuilder(); }
    if (e.target.id === "useTypical") { state.build.temp = clampT(state.climate[state.build.season].typical); renderBuilder(); }
  });
  $("#locForm").addEventListener("submit", e => {
    e.preventDefault(); const q = $("#locInput").value.trim(); if (!q) return;
    state.tempTouched = false; state.pinned = null; $("#locInput").blur(); loadWeather({q});
  });
  $("#locInput").addEventListener("change", () => $("#locForm").requestSubmit());
  $("#geoBtn").addEventListener("click", () => {
    if (!navigator.geolocation) return toast("Location isn't available in this browser");
    navigator.geolocation.getCurrentPosition(
      p => { state.tempTouched = false; state.pinned = null; loadWeather({q: "My location", name: "your location", lat: +p.coords.latitude.toFixed(3), lon: +p.coords.longitude.toFixed(3)}); },
      () => toast("Location permission was denied"), {timeout: 10000, maximumAge: 600000});
  });
  $("#clearOutfit").addEventListener("click", () => { state.build = {name:"", occ: state.build.occ, temp: state.build.temp, season: state.build.season, weather: state.build.weather, items:{}, editingId:null}; state.active = "top"; renderBuilder(); });
  $("#shareOutfit").addEventListener("click", () => copyLink(state.build));
  $("#copyMockup").addEventListener("click", copyMockup);
  $("#modeSeg").addEventListener("click", e => {
    const x = e.target.closest("button"); if (!x) return;
    openMode = x.dataset.mode === "open";
    try { localStorage.setItem(MODE_KEY, openMode ? "open" : "guided"); } catch (err) {}
    renderBuilder();
  });
  // Completing keeps every piece that's already there and only fills the gaps.
  $("#completeOutfit").addEventListener("click", () => { state.build.auto = []; surprise(openMode); });
  $("#tryAnother").addEventListener("click", () => surprise(openMode));
  $("#saveDraft").addEventListener("click", () => $("#saveOutfit").click());
  $("#saveOutfit").addEventListener("click", () => {
    const b = state.build;
    if (!Object.keys(b.items).length) return toast("Add some pieces first");
    const rec = {id: b.editingId || newId("o"), updated: Date.now(), name: b.name.trim() || "Untitled outfit", occ: b.occ, temp: b.temp, season: b.season, weather: b.weather, items: JSON.parse(JSON.stringify(b.items)), updated: new Date().toISOString()};
    const had = outfits.some(o => o.id === rec.id);
    if (!setOutfits(had ? outfits.map(o => o.id === rec.id ? rec : o) : [rec, ...outfits])) return;
    b.editingId = rec.id; renderBuilder(); toast(had ? "Outfit updated" : "Outfit saved");
  });

  $("#unitToggle").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; units = b.dataset.unit; try { localStorage.setItem(UNIT_KEY, units); } catch (x) {} renderFit(); });
  $("#insBody").addEventListener("click", e => {
    const c = e.target.closest("[data-cat]"); if (c) { insCat = c.dataset.cat; insAll = false; renderLineup(); return; }
    if (e.target.closest("[data-more]")) { insAll = !insAll; renderLineup(); return; }
    const a = e.target.closest("[data-open]"); if (a) { e.preventDefault(); openItem(a.dataset.open); }
  });
  $("#fitBody").addEventListener("toggle", e => { const m = e.target.id?.match(/^fit-(.+)/); if (m) e.target.open ? fitOpen.add(m[1]) : fitOpen.delete(m[1]); }, true);
  $("#fitBody").addEventListener("click", e => { const j = e.target.closest("[data-jump]"); if (j) { const t = document.getElementById(j.dataset.jump); if (t) { if (t.tagName === "DETAILS") t.open = true; t.scrollIntoView(); } return; }
    const a = e.target.closest("[data-open]"); if (a) { e.preventDefault(); openItem(a.dataset.open); } });
  $("#occChips").addEventListener("click", e => { const c = e.target.closest(".chip"); if (c) { state.outfitOcc = c.dataset.occ; renderOutfits(); } });
  $("#outfitGrid").addEventListener("click", e => {
    const btn = e.target.closest("[data-act]"); if (!btn) return;
    const o = outfits.find(x => x.id === btn.closest(".ocard").dataset.oid); if (!o) return;
    const act = btn.dataset.act;
    if (act === "edit") editOutfit(o);
    if (act === "dup") editOutfit(o, true);
    if (act === "link") copyLink(o);
    if (act === "del") {
      if (btn.dataset.armed) { if (setOutfits(outfits.filter(x => x !== o))) { renderOutfits(); toast("Deleted"); } }
      else { btn.dataset.armed = 1; btn.textContent = "Confirm delete"; setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.textContent = "Delete"; } }, 3000); }
    }
  });
}

/* ---------- pack: AI packing-list prompt ---------- */
const TRIPS_KEY = "wardrobe.trips.v1", TRIP_ACTIVE_KEY = "wardrobe.trip.active.v1", OLD_PACK_KEY = "wardrobe.pack.v1";
const SITE = "https://cculton.github.io/wardrobe/";
const PK_ACTS = [
  ["dinners", "Nice dinners"], ["casualdining", "Casual meals & drinks"], ["nightlife", "Bars / nightlife"],
  ["walking", "On my feet sightseeing"], ["museums", "Museums & shows"], ["outdoors", "Hiking / outdoors"],
  ["beach", "Beach or pool"], ["workout", "Running / workouts"], ["sports", "Live sports / game day"],
  ["work", "Work meetings / conference"], ["formal", "Wedding or formal event"], ["family", "Visiting family"],
  ["lounging", "Staying in"],
];
const PK_OPTS = {
  dress: [["casual", "Casual"], ["smart", "Smart casual"], ["jacket", "Jacket"], ["suit", "Suit & tie"]],
  travel: [["fly", "Flying"], ["drive", "Driving"], ["train", "Train / bus"]],
  bag: [["personal", "Personal item"], ["carryon", "Carry-on"], ["carryon+", "Carry-on + item"], ["checked", "Checked"]],
  laundry: [["no", "No"], ["yes", "Yes"]],
};
const PK_TEXT = {
  dress: {casual: "casual only", smart: "smart casual (collared shirt, no jacket)", jacket: "jacket, no tie", suit: "suit and tie"},
  travel: {fly: "flying", drive: "driving", train: "train or bus"},
  bag: {personal: "a personal item only (backpack or under-seat bag)", carryon: "a carry-on", "carryon+": "a carry-on plus a personal item", checked: "a checked bag"},
};
const PK_DEFAULT = {dest: "", start: "", end: "", acts: [], dress: "smart", travel: "fly", bag: "carryon", laundry: "no", notes: ""};
const pkDate = (iso, opt = {weekday: "short", month: "short", day: "numeric"}) => new Date(iso + "T12:00:00").toLocaleDateString("en-US", opt);
const addDays = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const todayISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const newId = (p = "t") => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
// A trip = the plan (form fields) + its bag (items: id -> "bag" | "wear") + extras (non-wardrobe things) + packed ticks.
const normTrip = t => ({...PK_DEFAULT, name: "", ...t, acts: Array.isArray(t.acts) ? t.acts : [], items: t.items && typeof t.items === "object" ? t.items : {},
  extras: Array.isArray(t.extras) ? t.extras : [], packed: t.packed && typeof t.packed === "object" ? t.packed : {}});
const blankTrip = (o = {}) => normTrip({id: newId(), created: todayISO(), ...o});
let trips = (() => { try { const t = JSON.parse(localStorage.getItem(TRIPS_KEY)); return Array.isArray(t) ? t.filter(x => x && x.id).map(normTrip) : []; } catch (e) { return []; } })();
if (!trips.length) {
  let old = null; try { old = JSON.parse(localStorage.getItem(OLD_PACK_KEY)); } catch (e) {}
  const keep = old && typeof old === "object" ? Object.fromEntries(Object.keys(PK_DEFAULT).filter(k => k in old).map(k => [k, old[k]])) : {};
  trips = [blankTrip(keep)];
}
let pack = (() => { try { const id = localStorage.getItem(TRIP_ACTIVE_KEY); return trips.find(t => t.id === id) || trips[0]; } catch (e) { return trips[0]; } })();
let pkWx = null, pkWxKey = "", pkStep = pack && Object.keys(pack.items).length ? "bag" : "plan";
const saveTrips = () => { if (!store(TRIPS_KEY, trips)) return false; try { localStorage.setItem(TRIP_ACTIVE_KEY, pack.id); } catch (e) {} return true; };
const savePack = saveTrips;
const tripName = t => t.name.trim() || (t.dest.trim() ? `${t.dest.split(",")[0].trim()}${t.start && ISO_RE.test(t.start) ? ` · ${pkDate(t.start, {month: "short", year: "numeric"})}` : ""}` : "Untitled trip");
const pkHasDates = () => !!(pack.start && pack.end && pack.end > pack.start);
const pkNights = () => pkHasDates() ? Math.round((new Date(pack.end + "T12:00:00") - new Date(pack.start + "T12:00:00")) / 864e5) : 0;
const pkEnd = () => pack.end;
const WX_WORD = c => c == null ? "" : c === 0 ? "clear" : c <= 2 ? "partly cloudy" : c === 3 ? "cloudy" : c <= 48 ? "fog" : c <= 57 ? "drizzle" : c <= 67 ? "rain" : c <= 77 ? "snow" : c <= 82 ? "showers" : c <= 86 ? "snow showers" : "thunderstorms";

function pkSeg(id, key) {
  const n = PK_OPTS[key].length; $(`#${id}`).style.setProperty("--cols", n === 4 ? 2 : n);
  $(`#${id}`).innerHTML = PK_OPTS[key].map(([v, l]) => `<button type="button" data-v="${v}" class="${pack[key] === v ? "on" : ""}">${esc(l)}</button>`).join("");
}
function renderTripPlan() {
  $("#pkDest").value = pack.dest; $("#pkStart").value = pack.start; $("#pkEndDate").value = pack.end; $("#pkNotes").value = pack.notes;
  $("#pkStart").min = todayISO(); $("#pkEndDate").min = pack.start || todayISO();
  $("#pkActs").innerHTML = PK_ACTS.map(([v, l]) => `<button type="button" class="chip${pack.acts.includes(v) ? " on" : ""}" data-v="${v}" aria-pressed="${pack.acts.includes(v)}">${esc(l)}</button>`).join("");
  pkSeg("pkDress", "dress"); pkSeg("pkTravel", "travel"); pkSeg("pkBag", "bag"); pkSeg("pkLaundry", "laundry");
  syncBagRows();
  updatePack();
  loadPackWx();
}
function updatePack() {
  savePack(); renderTripChips();
  const n = pkNights();
  $("#pkSpan").textContent = pkHasDates() ? `${n} night${n === 1 ? "" : "s"} · ${n + 1} days` : pack.start && pack.end ? "Return date must be after leaving." : "";
  renderPackWx();
  const p = packPrompt();
  $("#pkText").value = p;
}
function renderPackWx() {
  const el = $("#pkWx"), w = pkWx;
  if (!pack.dest.trim()) { el.textContent = ""; return; }
  if (!w) { el.textContent = ""; return; }
  if (w.loading) { el.textContent = `Checking ${w.q}…`; return; }
  if (w.error === "notfound") { el.textContent = `Couldn't find "${w.q}". Try "City, ST" or "City, Country".`; return; }
  if (w.error) { el.textContent = "Forecast isn't available right now. The AI will look it up."; return; }
  const days = w.days || [];
  if (!pkHasDates()) { el.textContent = `Found ${w.name}. Add your dates for the forecast.`; return; }
  if (!days.length) { el.textContent = `${w.name}: these dates are past the 16-day forecast, so the AI will use typical weather.`; return; }
  const hi = Math.max(...days.map(d => d.hi)), lo = Math.min(...days.map(d => d.lo)), wet = days.filter(d => d.pop >= 40).length;
  el.textContent = `${w.name}: ${lo}–${hi}°F over ${days.length} forecast day${days.length === 1 ? "" : "s"}${wet ? `, ${wet} with a good chance of rain or snow` : ", mostly dry"}${days.length < pkNights() + 1 ? " (rest is past the forecast range)" : ""}.`;
}
async function pkGeocode(q) {
  const [city, ...rest] = q.split(",").map(x => x.trim()); const region = rest.join(", ");
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=10&language=en&format=json`).then(r => r.json());
  let res = r.results || [];
  if (!res.length) throw new Error("not found");
  if (region) {
    const want = (STATES[region.toUpperCase()] || region).toLowerCase();
    const m = res.filter(x => [x.admin1, x.country, x.country_code].some(v => (v || "").toLowerCase() === want));
    if (m.length) res = m;
  }
  const x = res[0], st = Object.keys(STATES).find(k => STATES[k] === x.admin1);
  return {lat: x.latitude, lon: x.longitude, name: x.country_code === "US" && st ? `${x.name}, ${st}` : `${x.name}, ${x.country}`};
}
async function loadPackWx() {
  const q = pack.dest.trim(), key = `${q}|${pack.start}|${pack.end}`;
  if (!q) { pkWx = null; pkWxKey = ""; return renderPackWx(); }
  if (key === pkWxKey) return renderPackWx();
  pkWxKey = key; pkWx = {loading: true, q}; renderPackWx();
  let w;
  try {
    const loc = await pkGeocode(q);
    w = {q, ...loc, days: []};
    if (pkHasDates()) {
      const last = addDays(todayISO(), 15), end = pkEnd() < last ? pkEnd() : last;
      if (pack.start <= last) {
        const f = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&daily=temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max&temperature_unit=fahrenheit&timezone=auto&start_date=${pack.start}&end_date=${end}`).then(r => r.json());
        if (!f.daily) throw new Error("network");
        const d = f.daily;
        w.days = d.time.map((t, i) => ({date: t, hi: Math.round(d.temperature_2m_max[i]), lo: Math.round(d.temperature_2m_min[i]), code: d.weather_code?.[i], pop: d.precipitation_probability_max?.[i] ?? null})).filter(x => !isNaN(x.hi));
      }
    }
    w.pulled = todayISO();
  } catch (e) { w = {q, error: e.message === "not found" ? "notfound" : "network"}; }
  if (pkWxKey !== key) return;   // a newer request replaced this one
  pkWx = w; updatePack();
}

function packPrompt() {
  const n = pkNights(), dest = pkWx?.name || pack.dest.trim();
  const acts = pack.acts.map(v => PK_ACTS.find(a => a[0] === v)?.[1].toLowerCase()).filter(Boolean);
  const dates = pkHasDates() ? `${pkDate(pack.start, {weekday: "short", month: "short", day: "numeric", year: "numeric"})} to ${pkDate(pkEnd(), {weekday: "short", month: "short", day: "numeric", year: "numeric"})} (${n} night${n === 1 ? "" : "s"}, ${n + 1} days counting travel days)` : "not set yet (ask me)";
  const luggage = pack.travel === "drive" ? "driving, so bag space is flexible" : PK_TEXT.bag[pack.bag];
  const days = pkWx?.days || [];
  const wx = !pkHasDates() ? ["Ask me for the dates, then look up the weather for them."]
    : [`Look up the latest forecast for ${dest || "the destination"} for these dates (search the web). For any days past the forecast range, use typical weather for that place and time of year. Say which source and date you used.`,
       ...(days.length ? [`Snapshot from Open-Meteo, pulled ${pkDate(pkWx.pulled, {month: "short", day: "numeric"})} (check it against a fresh forecast):`,
         ...days.map(d => `- ${pkDate(d.date)}: high ${d.hi}°F, low ${d.lo}°F, ${WX_WORD(d.code)}${d.pop != null ? `, ${d.pop}% chance of precipitation` : ""}`)] : [])];
  const active = pack.acts.includes("workout") || pack.acts.includes("outdoors");
  return [
    "Plan what I should pack for a trip, using only clothes and workout gear I own (see MY INVENTORY at the end).",
    "",
    "TRIP",
    `- Destination: ${dest || "not set yet (ask me)"}`,
    `- Dates: ${dates}`,
    `- Getting there: ${PK_TEXT.travel[pack.travel]}`,
    `- Luggage: ${luggage}`,
    `- Laundry on the trip: ${pack.laundry === "yes" ? "yes, I can do a load" : "no"}`,
    `- Activities: ${acts.length ? acts.join("; ") : "not specified (assume a mix of casual sightseeing and dinners out)"}`,
    `- Dressiest moment: ${PK_TEXT.dress[pack.dress]}`,
    ...(pack.notes.trim() ? [`- Notes: ${pack.notes.trim()}`] : []),
    "",
    "WEATHER",
    ...wx,
    "",
    "MY STYLE AND RULES",
    `If you can open links, read my brief first and follow it (workflow G, "Plan for an event, trip or week"): https://raw.githubusercontent.com/cculton/wardrobe/main/BRIEF.md`,
    "Short version: modern, clean, tapered fits. Cool neutrals (navy, charcoal, gray, white) with earth-tone accents. Belt leather matches shoe leather in color and roughly in tone. No suede or leather soles in rain or snow.",
    "",
    "WHAT I WANT BACK (concise, easy to scan)",
    "1. One-line verdict on the weather and the plan (for example: \"Cool and wet, 45–60°F: pack layers and a rain shell\").",
    "2. Packing list grouped by category, each item as #id + short name, with a count per category and a total. Mark the outfit I wear on the travel day (put the bulkiest pieces on my body, not in the bag). Include socks, belt(s) and a watch.",
    "3. Day-by-day outfits tied to the activities and that day's weather. Give each a short name and a link that opens it in my outfit builder:",
    `   ${SITE}#build?n=<name>&o=<casual|work|dressy>&s=<spring|summer|fall|winter>&t=<temp °F>&w=<clear|rain|snow>&i=<slot>.<id>,<slot>.<id>,...`,
    "   Slots: top, bottom, shoes, belt, mid (sweater/hoodie), outer, jacket (blazer or suit), tie, socks, watch, extra (several ids joined with -). Use the item number without the #.",
    active ? "4. Activewear: a kit for each workout or hike, dressed for the weather at that time of day: top, bottoms, workout socks, the right shoes, plus any layers, headwear and running gear it needs. If I didn't say how often, assume every other day. Without laundry, pack a fresh top and socks for each session. Give it its own category in the packing list and name each day's kit in the day-by-day plan."
      : "4. Activewear: only if my activities or notes call for it (a run, gym, hike, bike or ski day). If so, pack a full kit for it, shoes and workout socks included. Otherwise leave it out.",
    "   Activewear ids start with a (a012). They work in the Pack link below but not in outfit builder links. Don't use activewear in regular outfits.",
    "5. Make it fit the luggage: build a small capsule where tops and bottoms mix and pieces get re-worn. Keep shoes to what the bag can really hold.",
    "6. Gaps: anything the weather or plans call for that I don't own, labeled \"(not owned)\". Add weather-driven non-clothing reminders (umbrella, sunscreen) only if they matter.",
    "7. End with one link that loads this bag into my Pack page so I can check things off as I pack:",
    `   ${SITE}#pack?${tripParams().toString()}&bag=<ids going in the bag>&wear=<ids I wear on the travel day>&x=<non-clothing reminders, separated by |>`,
    "   Ids are comma-separated, without the #. Every piece goes in bag or wear, not both. Leave out x if there are no reminders.",
    "Use only items from my inventory. Don't add anything else as if I own it.",
    "",
    "MY INVENTORY",
    "Load both files before planning:",
    "- Closet: https://raw.githubusercontent.com/cculton/wardrobe/main/data/wardrobe.json",
    "- Activewear: https://raw.githubusercontent.com/cculton/wardrobe/main/data/activewear.json (\"shared\" lists closet pieces I also work out in; \"qty\" means I own that many of the same piece, so if I should bring more than one, say so in the reminders)",
    "Skip items marked \"removed\": true and items in the Care group. Say which \"updated\" dates you read. If you can't load a file, tell me instead of guessing.",
  ].join("\n");
}
async function copyPack() {
  const p = packPrompt();
  try { await navigator.clipboard.writeText(p); toast("Prompt copied. Paste it into your AI tool"); }
  catch (e) { const t = $("#pkText"); t.focus(); t.select(); toast("Press Ctrl/Cmd+C to copy"); }
}
function bindPack() {
  const f = $("#packForm");
  f.addEventListener("submit", e => e.preventDefault());
  $("#pkDest").addEventListener("input", e => { pack.dest = e.target.value; updatePack(); });
  $("#pkDest").addEventListener("change", loadPackWx);
  $("#pkDest").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); e.target.blur(); } });
  $("#pkStart").addEventListener("change", e => {
    pack.start = e.target.value; $("#pkEndDate").min = pack.start || todayISO();
    if (pack.start && (!pack.end || pack.end <= pack.start)) { pack.end = addDays(pack.start, 3); $("#pkEndDate").value = pack.end; }
    updatePack(); loadPackWx();
  });
  $("#pkEndDate").addEventListener("change", e => { pack.end = e.target.value; updatePack(); loadPackWx(); });
  $("#pkNotes").addEventListener("input", e => { pack.notes = e.target.value; updatePack(); });
  $("#pkActs").addEventListener("click", e => {
    const b = e.target.closest(".chip"); if (!b) return;
    const v = b.dataset.v; pack.acts = pack.acts.includes(v) ? pack.acts.filter(x => x !== v) : [...pack.acts, v];
    b.classList.toggle("on"); b.setAttribute("aria-pressed", pack.acts.includes(v)); updatePack();
  });
  [["pkDress","dress"],["pkTravel","travel"],["pkBag","bag"],["pkLaundry","laundry"]].forEach(([id, key]) =>
    $(`#${id}`).addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b) return;
      pack[key] = b.dataset.v; $$(`#${id} button`).forEach(x => x.classList.toggle("on", x === b));
      if (key === "travel") syncBagRows();
      updatePack();
    }));
  $("#pkCopy").addEventListener("click", copyPack);
}
function syncBagRows() { $("#pkBag").closest(".pk-row").hidden = pack.travel === "drive"; }

/* ---------- pack: trips, bag and checklist ---------- */
// Pack is the one place closet pieces and activewear come together. Gear keeps its own ids (a001…) and shows as one "Activewear" group.
const PK_GEAR = "Activewear", PK_GROUPS = [...GROUPS, PK_GEAR];
let PK_KIT = [];  // all gear, head to toe like Active
let PK_BY = {};   // closet pieces + gear, including removed ones so an old bag still lists them
const pkGear = i => ({...i, group: PK_GEAR, sub: ACT.label(i.type)});
function loadPackGear() {
  const types = Object.keys(ACT.TYPES), at = i => types.indexOf(i.type);
  PK_BY = {...BY_ID};
  // Shared pieces (rain jacket, cap) stay in their closet group, unless they're workout only.
  PK_KIT = [...(awData?.items || []), ...GEAR.filter(i => i.activeOnly)].sort((a, b) => at(a) - at(b)).map(pkGear);
  PK_KIT.forEach(i => PK_BY[i.id] = i);
}
const pkClean = id => String(id || "").trim().replace(/^#/, "").toLowerCase();
const pkKnown = id => PK_BY[id] || (!awData && /^a\d{3,}$/.test(id));   // if activewear didn't load, keep its ids rather than lose them
const bagIds = (t = pack) => Object.keys(t.items).filter(id => PK_BY[id]);
const extraKey = x => `x:${x.id}`;
function tripParams(t = pack) {
  const p = new URLSearchParams();
  p.set("t", t.id);
  if (t.name.trim()) p.set("n", t.name.trim());
  if (t.dest.trim()) p.set("d", t.dest.trim());
  if (ISO_RE.test(t.start)) p.set("s", t.start);
  if (ISO_RE.test(t.end)) p.set("e", t.end);
  return p;
}
function bagLink(t = pack) {
  const p = tripParams(t), ids = bagIds(t);
  const bag = ids.filter(id => t.items[id] !== "wear"), wear = ids.filter(id => t.items[id] === "wear");
  let q = p.toString();
  if (bag.length) q += `&bag=${bag.join(",")}`;
  if (wear.length) q += `&wear=${wear.join(",")}`;
  if (t.extras.length) q += `&x=${t.extras.map(x => encodeURIComponent(x.text)).join("|")}`;
  return `${location.origin}${location.pathname}#pack?${q}`;
}
function importBag(p) {
  const list = k => (p.get(k) || "").split(",").map(pkClean).filter(pkKnown);
  const bag = list("bag"), wear = list("wear");
  const extras = (p.get("x") || "").split("|").map(s => s.trim().slice(0, 80)).filter(Boolean).slice(0, 40);
  if (!bag.length && !wear.length && !extras.length) return;
  const fields = {};
  if (p.get("n")) fields.name = p.get("n").slice(0, 60);
  if (p.get("d")) fields.dest = p.get("d").slice(0, 80);
  if (ISO_RE.test(p.get("s") || "")) fields.start = p.get("s");
  if (ISO_RE.test(p.get("e") || "")) fields.end = p.get("e");
  const items = {}; bag.forEach(id => items[id] = "bag"); wear.forEach(id => items[id] = "wear");
  let t = trips.find(x => x.id === p.get("t"));
  if (t) {
    if (bagIds(t).length && JSON.stringify(t.items) !== JSON.stringify(items) &&
        !confirm(`Replace the bag for "${tripName(t)}" with the ${Object.keys(items).length} pieces in this link?`)) { pack = t; pkStep = "bag"; saveTrips(); return; }
    for (const [k, v] of Object.entries(fields)) if (!String(t[k] || "").trim()) t[k] = v;   // keep details already set on this device
    t.items = items;
    t.packed = Object.fromEntries(Object.entries(t.packed).filter(([k]) => k.startsWith("x:") || items[k]));
    const have = new Set(t.extras.map(x => x.text.toLowerCase()));
    extras.filter(x => !have.has(x.toLowerCase())).forEach(text => t.extras.push({id: newId("x"), text}));
  } else {
    t = blankTrip({...fields, ...(p.get("t") ? {id: p.get("t").slice(0, 40)} : {}), items, extras: extras.map(text => ({id: newId("x"), text}))});
    trips.unshift(t);
  }
  pack = t; pkWx = null; pkWxKey = ""; pkStep = "bag";
  if (saveTrips()) toast(`Bag loaded: ${Object.keys(items).length} pieces`);
}
function renderTripChips() {
  $("#pkTrips").innerHTML = trips.map(t => { const n = bagIds(t).length;
    return `<button class="chip${t.id === pack.id ? " on" : ""}" data-trip="${esc(t.id)}">${esc(tripName(t))}${n ? `<span class="n">${n}</span>` : ""}</button>`; }).join("") +
    `<button class="chip pk-new" data-new>+ New trip</button>`;
  $("#pkName").placeholder = tripName({...pack, name: ""});
  const ids = bagIds(), done = pkDone();
  $("#pkBagN").textContent = ids.length ? `(${ids.length})` : "";
  $("#pkCheckN").textContent = ids.length + pack.extras.length ? `(${done}/${ids.length + pack.extras.length})` : "";
}
function renderPack() {
  if (!trips.includes(pack)) pack = trips[0];
  if (document.activeElement !== $("#pkName")) $("#pkName").value = pack.name;
  renderTripChips();
  $$("#pkSteps button").forEach(b => b.classList.toggle("on", b.dataset.step === pkStep));
  $("#pkPlan").hidden = pkStep !== "plan"; $("#pkBagView").hidden = pkStep !== "bag"; $("#pkCheckView").hidden = pkStep !== "check";
  bagSheet(false);
  if (pkStep === "plan") renderTripPlan();
  if (pkStep === "bag") renderBag();
  if (pkStep === "check") renderChecklist();
}
function switchTrip(t) { pack = t; pkWx = null; pkWxKey = ""; saveTrips(); renderPack(); }

// Bag
let bagGroup = "All", bagQ = "";
function byGroup(ids) {
  return PK_GROUPS.map(g => [g, ids.filter(id => PK_BY[id].group === g)]).filter(([, xs]) => xs.length)
    .map(([g, xs]) => [g, g === PK_GEAR ? PK_KIT.map(i => i.id).filter(id => xs.includes(id)) : xs]);
}
function bagRow(id) {
  const it = PK_BY[id], w = pack.items[id] === "wear";
  return `<div class="bag-row" data-id="${esc(id)}">
    <button class="bag-thumb" data-open aria-label="Details">${img(it)}</button>
    <div class="bag-nm"><b>${esc(title(it))}</b><span>${it.color ? `${sw(it)}${esc(it.color)}` : esc(it.sub)}${it.removed ? it.group === PK_GEAR ? " · removed from activewear" : " · removed from closet" : ""}</span></div>
    <div class="seg small bag-where" role="group" aria-label="Where it goes"><button data-where="bag" class="${w ? "" : "on"}">In bag</button><button data-where="wear" class="${w ? "on" : ""}">Wearing</button></div>
    <button class="icon-btn bag-rm" data-rm aria-label="Remove from bag">×</button></div>`;
}
function renderBag() { renderBagListOnly(); renderBagPicker(); }
function renderBagPicker() {
  const closet = live().filter(i => !i.virtual), gear = PK_KIT.filter(i => !i.removed);
  // The Activewear chip also shows the closet pieces you work out in; All lists each piece once.
  const pool = bagGroup === PK_GEAR ? [...gear, ...closet.filter(i => GEAR_BY[i.id])] : [...closet, ...gear];
  const groups = [...(gear.length ? [PK_GEAR] : []), ...GROUPS.filter(g => closet.some(i => i.group === g))];
  if (!groups.includes(bagGroup)) bagGroup = "All";
  $("#bagChips").innerHTML = ["All", ...groups].map(g => `<button class="chip${g === bagGroup ? " on" : ""}" data-g="${g}">${g}</button>`).join("");
  const list = sortItems(pool.filter(i => (bagGroup === "All" || bagGroup === PK_GEAR || i.group === bagGroup) && matchesSearch(i, bagQ)), "default");
  const st = $("#bagGrid").scrollTop;
  $("#bagGrid").innerHTML = list.length ? list.map(i => cardHTML(i, pack.items[i.id] ? "sel" : "", pack.items[i.id] === "wear" ? "Wearing" : pack.items[i.id] ? "In bag" : "")).join("")
    : `<p class="picker-hint">No matches.</p>`;
  $("#bagGrid").scrollTop = st;
}
const bagSheet = open => setSheet($("#bagPicker"), "bag-open", open);
function toggleBagItem(id) {
  if (pack.items[id]) { delete pack.items[id]; delete pack.packed[id]; } else pack.items[id] = "bag";
  saveTrips();
  const card = $(`#bagGrid .card[data-id="${CSS.escape(id)}"]`);
  if (card) { const st = $("#bagGrid").scrollTop; card.outerHTML = cardHTML(PK_BY[id], pack.items[id] ? "sel" : "", pack.items[id] ? "In bag" : ""); $("#bagGrid").scrollTop = st; }
  renderBagListOnly();
}
function renderBagListOnly() {
  const ids = bagIds(), wear = ids.filter(id => pack.items[id] === "wear");
  $("#bagSum").innerHTML = ids.length ? `<b>${ids.length}</b> piece${ids.length === 1 ? "" : "s"} · ${ids.length - wear.length} in the bag · ${wear.length} wearing on the travel day`
    : "The bag is empty. Add pieces from your closet and activewear, or open the bag link your AI tool gives you.";
  $("#bagCopy").disabled = $("#bagClear").disabled = !ids.length && !pack.extras.length;
  $("#bagList").innerHTML = byGroup(ids).map(([g, xs]) => `<div class="bag-group"><h3>${esc(g)} <span>${xs.length}</span></h3>${xs.map(bagRow).join("")}</div>`).join("");
  $("#extraList").innerHTML = pack.extras.map(x => `<li><span>${esc(x.text)}</span><button class="icon-btn" data-rmx="${esc(x.id)}" aria-label="Remove">×</button></li>`).join("");
  renderTripChips();
}

// Checklist
function pkDone(t = pack) { return bagIds(t).filter(id => t.packed[id]).length + t.extras.filter(x => t.packed[extraKey(x)]).length; }
function ckRow(key, label, sub, it) {
  const on = !!pack.packed[key];
  return `<label class="ck-row${on ? " done" : ""}"><input type="checkbox" data-k="${esc(key)}"${on ? " checked" : ""}>
    ${it ? `<span class="ck-thumb">${img(it)}</span>` : `<span class="ck-thumb ck-dot"></span>`}
    <span class="ck-nm"><b>${esc(label)}</b>${sub ? `<span>${sub}</span>` : ""}</span></label>`;
}
function renderChecklist() {
  const ids = bagIds(), total = ids.length + pack.extras.length, done = pkDone();
  $("#ckCount").textContent = total ? (done === total ? `All ${total} packed. Have a great trip.` : `${done} of ${total} packed`) : "";
  $("#ckBar").style.width = total ? `${Math.round(done / total * 100)}%` : "0";
  $("#ckReset").disabled = !done;
  $(".ck-head").hidden = !total;
  if (!total) { $("#ckList").innerHTML = `<p class="empty">Nothing to pack yet. <button class="linkbtn" data-goto="bag">Build the bag first.</button></p>`; renderTripChips(); return; }
  const order = xs => [...xs.filter(k => !pack.packed[k]), ...xs.filter(k => pack.packed[k])];
  const item = id => { const it = PK_BY[id]; return ckRow(id, title(it), it.color ? `${sw(it)}${esc(it.color)}` : esc(it.sub), it); };
  const sec = (h, rows, n) => rows.length ? `<div class="ck-group"><h3>${h} <span>${n}</span></h3>${rows.join("")}</div>` : "";
  const wear = ids.filter(id => pack.items[id] === "wear"), inBag = ids.filter(id => pack.items[id] !== "wear");
  const xk = Object.fromEntries(pack.extras.map(x => [extraKey(x), x]));
  $("#ckList").innerHTML = [
    sec("Wearing on the travel day", order(wear).map(item), wear.length),
    ...byGroup(inBag).map(([g, xs]) => sec(esc(g), order(xs).map(item), xs.length)),
    sec("Other things", order(Object.keys(xk)).map(k => ckRow(k, xk[k].text, "", null)), pack.extras.length),
  ].join("");
  renderTripChips();
}

function bindBag() {
  $("#pkTrips").addEventListener("click", e => {
    const c = e.target.closest(".chip"); if (!c) return;
    if (c.dataset.new !== undefined) { const t = blankTrip(); trips.unshift(t); pkStep = "plan"; switchTrip(t); $("#pkName").focus(); return; }
    const t = trips.find(x => x.id === c.dataset.trip); if (t && t !== pack) switchTrip(t);
  });
  $("#pkName").addEventListener("input", e => { pack.name = e.target.value; saveTrips(); renderTripChips(); });
  $("#pkName").addEventListener("keydown", e => { if (e.key === "Enter") e.target.blur(); });
  $("#pkSteps").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; pkStep = b.dataset.step; renderPack(); });
  $("#pkDelete").addEventListener("click", () => {
    const t = pack, i = trips.indexOf(t);
    trips = trips.filter(x => x !== t);
    const filler = trips.length ? null : blankTrip();
    if (filler) trips = [filler];
    pack = trips[Math.min(i, trips.length - 1)]; pkWx = null; pkWxKey = ""; const ok = saveTrips(); renderPack();
    if (ok) toast(`Deleted "${tripName(t)}"`, "Undo", () => {
      if (filler && trips.length === 1 && trips[0] === filler && !filler.dest && !filler.name && !bagIds(filler).length) trips = [];
      trips.splice(Math.min(i, trips.length), 0, t); pack = t; pkWx = null; pkWxKey = ""; saveTrips(); renderPack();
    });
  });
  // Bag
  $("#bagAdd").addEventListener("click", () => { if (mobile()) bagSheet(true); else $("#bagSearch").focus(); });
  $("#bagDone").addEventListener("click", () => bagSheet(false));
  $("#bagScrim").addEventListener("click", () => bagSheet(false));
  $("#bagSearch").addEventListener("input", e => { bagQ = e.target.value; renderBagPicker(); });
  $("#bagChips").addEventListener("click", e => { const c = e.target.closest(".chip"); if (c) { bagGroup = c.dataset.g; renderBagPicker(); } });
  $("#bagGrid").addEventListener("click", e => { const c = e.target.closest(".card"); if (c) toggleBagItem(c.dataset.id); });
  $("#bagList").addEventListener("click", e => {
    const r = e.target.closest(".bag-row"); if (!r) return; const id = r.dataset.id;
    if (e.target.closest("[data-open]")) return PK_BY[id].group === PK_GEAR ? openGear(id) : openItem(BY_ID[id].virtual ? BY_ID[id].parent : id);
    const w = e.target.closest("[data-where]");
    if (w) { pack.items[id] = w.dataset.where; saveTrips(); renderBagListOnly(); renderBagPicker(); return; }
    if (e.target.closest("[data-rm]")) { toggleBagItem(id); }
  });
  $("#extraForm").addEventListener("submit", e => {
    e.preventDefault(); const inp = $("#extraInput"), text = inp.value.trim().slice(0, 80); if (!text) return;
    pack.extras.push({id: newId("x"), text}); inp.value = ""; saveTrips(); renderBagListOnly();
  });
  $("#extraList").addEventListener("click", e => {
    const b = e.target.closest("[data-rmx]"); if (!b) return;
    pack.extras = pack.extras.filter(x => x.id !== b.dataset.rmx); delete pack.packed[`x:${b.dataset.rmx}`]; saveTrips(); renderBagListOnly();
  });
  $("#bagCopy").addEventListener("click", async () => {
    const url = bagLink();
    try { await navigator.clipboard.writeText(url); toast("Bag link copied. Open it on another device"); } catch (e) { prompt("Copy this link:", url); }
  });
  $("#bagClear").addEventListener("click", () => {
    const keep = {items: pack.items, extras: pack.extras, packed: pack.packed}, t = pack;
    pack.items = {}; pack.extras = []; pack.packed = {}; const ok = saveTrips(); renderBag();
    if (ok) toast("Bag emptied", "Undo", () => { Object.assign(t, keep); saveTrips(); renderPack(); });
  });
  // Checklist
  $("#ckList").addEventListener("change", e => {
    const cb = e.target.closest("input[data-k]"); if (!cb) return;
    if (cb.checked) pack.packed[cb.dataset.k] = true; else delete pack.packed[cb.dataset.k];
    saveTrips(); renderChecklist();
  });
  $("#ckList").addEventListener("click", e => { const g = e.target.closest("[data-goto]"); if (g) { pkStep = g.dataset.goto; renderPack(); } });
  $("#ckReset").addEventListener("click", () => {
    const keep = pack.packed, t = pack; pack.packed = {}; const ok = saveTrips(); renderChecklist();
    if (ok) toast("Unchecked everything", "Undo", () => { t.packed = keep; saveTrips(); renderPack(); });
  });
}

/* ---------- activewear ----------
   Separate from the closet: gear lives in data/activewear.json and is never added to ITEMS, so the builder,
   Surprise me, Insights and style checks can't see it. Types and the kit logic are in active.js. */
const ACT = window.WardrobeActive, KITS_KEY = "wardrobe.kits.v1", RUNS_KEY = "wardrobe.runsWarm.v1";
const AW_SWATCH = {red: "#b3262e", orange: "#e0762c", yellow: "#e8c93a", pink: "#e29ab0", purple: "#6a4c93", multi: "linear-gradient(135deg,#d9534f,#f0ad4e,#5cb85c,#4d7ab3)"};
let GEAR = [], GEAR_BY = {}, awData = null;
const aw = {tab: "wear", activity: "All", cat: "All", showAll: false, q: "", plan: null, loc: null, forecast: null, picks: {}, result: null, status: "", run: 0, kits: []};
const awSw = i => `<span class="swatch" style="background:${i.hex || AW_SWATCH[i.colorFamily] || SWATCH[i.colorFamily] || "#ccc"}"></span>`;
const deg = n => `${Math.round(n)}°`;
const clock = hm => { const [h, m] = hm.split(":").map(Number); return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`; };
const localISO = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dayName = iso => { const t = localISO(); return iso === t ? "Today" : iso === ACT.addDays(t, 1) ? "Tomorrow" : new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", {weekday: "long"}); };
const runsWarm = () => { try { const v = localStorage.getItem(RUNS_KEY); if (v !== null) return +v; } catch (e) {} return awData?.prefs?.runsWarm ?? 0; };
const usesMiles = a => a === "run" || a === "bike";

function loadActive(d) {
  awData = d;
  GEAR = d ? ACT.gear(d, BY_ID) : [];
  GEAR_BY = Object.fromEntries(GEAR.map(i => [i.id, i]));
  aw.plan = {activity: "run", miles: 5, minutes: null, effort: "easy", date: ACT.addDays(localISO(), 1), time: "06:30"};
  aw.loc = {...getLoc()};
  try { aw.kits = JSON.parse(localStorage.getItem(KITS_KEY)) || []; } catch (e) { aw.kits = []; }
}
async function awForecast() {
  const L = aw.loc, key = L.q + (L.lat ?? "");
  if (aw.forecast && aw.forecast.key === key && Date.now() - aw.forecast.at < 1800000) return aw.forecast.data;
  if (L.lat == null) Object.assign(L, await geocode(L.q));
  const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${L.lat}&longitude=${L.lon}&hourly=temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,wind_speed_10m,cloud_cover&daily=sunrise,sunset&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timezone=auto&forecast_days=8`);
  if (!r.ok) throw new Error("network");
  const data = await r.json();
  aw.forecast = {key: L.q + L.lat, at: Date.now(), data};
  return data;
}
async function awRecommend() {
  const n = ++aw.run; aw.picks = {}; aw.result = null; aw.status = "Checking the hourly forecast…"; renderWear();
  let status = "", result = null;
  try {
    const forecast = aw.plan.activity === "gym" ? null : await awForecast();
    result = ACT.recommend({plan: aw.plan, forecast, items: GEAR, prefs: {...awData.prefs, runsWarm: runsWarm()}});
    if (!result) status = "That time isn't in the 8-day forecast. Pick another day or time.";
  } catch (e) { status = e.message === "not found" ? `Couldn't find "${aw.loc.q}". Try City, ST.` : "Couldn't get the forecast. Check your connection and try again."; }
  if (n !== aw.run) return;   // a newer request has started
  aw.result = result; aw.status = status; renderWear();
}
const awItem = s => { const p = aw.picks[s.slot]; return p === "none" ? null : p ? GEAR_BY[p] : s.item; };
const gearThumb = i => i.photo ? img(i) : `<div class="ph">No photo yet</div>`;
const gearName = i => [i.brand, i.name].filter(Boolean).join(" ");
function planLine(p = aw.plan) {
  const size = usesMiles(p.activity) && p.miles ? `${p.miles} mi` : p.activity === "gym" ? "" : `${ACT.duration(p)} min`;
  const effort = p.activity === "run" || p.activity === "bike" ? `, ${ACT.EFFORTS[p.effort].toLowerCase()}` : "";
  return `${[size, ACT.ACTIVITIES[p.activity].replace(/^(Run|Bike|Ski|Kickball)$/, w => size ? w.toLowerCase() : w)].filter(Boolean).join(" ")}${effort} · ${dayName(p.date)} ${clock(p.time)}`;
}
function weatherLine(c) {
  if (!c) return "Indoors, so this is your standard class kit.";
  const bits = [Math.abs(c.temp0 - c.temp1) < 1.5 ? `${deg(c.temp0)} the whole time` : `${deg(c.temp0)} at the start, ${deg(c.temp1)} by the finish`];
  if (Math.abs(c.feels - (c.temp0 + c.temp1) / 2) >= 3) bits.push(`feels like ${deg(c.feels)}`);
  bits.push(`wind ${Math.round(c.wind)} mph`, c.snow ? "snow likely" : `${Math.round(c.chance)}% chance of rain`);
  if (c.dark >= 10) bits.push(c.dark >= c.minutes - 1 ? "dark the whole time" : `dark for the ${c.darkFirst ? "first" : "last"} ${c.dark} min`);
  return bits.join(" · ");
}
function renderWorkoutPlan() {
  const p = aw.plan, seg = (attr, opts, cur) => Object.entries(opts).map(([k, l]) => `<button type="button" data-${attr}="${k}" class="${String(cur) === k ? "on" : ""}">${l}</button>`).join("");
  $("#awActivity").innerHTML = seg("act", {...ACT.ACTIVITIES, gym: "OTF / gym"}, p.activity);
  $("#awEffort").innerHTML = seg("effort", ACT.EFFORTS, p.effort);
  $("#awRuns").innerHTML = [[-5, "Cold"], [0, "Average"], [5, "Hot"]].map(([v, l]) => `<button type="button" data-runs="${v}" class="${runsWarm() === v ? "on" : ""}">${l}</button>`).join("");
  const days = Array.from({length: 7}, (_, n) => ACT.addDays(localISO(), n));
  if (!days.includes(p.date)) days.push(p.date);
  $("#awDate").innerHTML = days.map(d => `<option value="${d}" ${d === p.date ? "selected" : ""}>${dayName(d)}</option>`).join("");
  $("#awTime").value = p.time; $("#awLoc").value = aw.loc.q;
  const miles = usesMiles(p.activity) && !p.minutes;
  $("#awSizeLab").textContent = miles ? "Miles" : "Minutes";
  $("#awSize").value = miles ? p.miles || "" : ACT.duration(p);
  $("#awSizeRow").hidden = p.activity === "gym"; $("#awEffortRow").hidden = !usesMiles(p.activity);
  $("#awWhereRow").hidden = p.activity === "gym"; $("#awRunsRow").hidden = p.activity === "gym";
}
// One line of weather for the summary. Saved kits and the AI prompt use the fuller weatherLine().
function weatherBits(c) {
  const bits = [], mid = (c.temp0 + c.temp1) / 2;
  if (Math.abs(c.feels - mid) >= 3) bits.push(`Feels like ${deg(c.feels)}`);
  bits.push(c.snow ? "Snow likely" : c.wet ? `Rain likely (${Math.round(c.chance)}%)` : c.chance >= 20 ? `${Math.round(c.chance)}% chance of rain` : "Dry");
  if (c.wind >= 10) bits.push(`Wind ${Math.round(c.wind)} mph`);
  if (c.dark >= 10) bits.push(c.dark >= c.minutes - 1 ? "Dark the whole time" : `Dark ${c.darkFirst ? "first" : "last"} ${c.dark} min`);
  return bits.join(" · ");
}
// Things you carry or strap on, shown in a compact row under the clothes. Everything else gets a photo card.
const ACCESSORY = new Set(["Watch", "Carry", "Water", "Heart rate", "Bag", "Light", "Lights", "Skis"]);
const shortGear = i => i.short || i.name.replace(/\s*\([^)]*\)/g, "");
function renderWear() {
  renderWorkoutPlan();
  const r = aw.result, c = r?.conditions;
  const adjust = `<button class="btn aw-adjust" id="awAdjust" aria-controls="awPlan" aria-expanded="${!$("#awPlan").hidden}">Adjust</button>`;
  const span = c && (Math.abs(c.temp0 - c.temp1) < 1.5 ? `${deg(c.temp0)}F` : `${deg(c.temp0)} → ${deg(c.temp1)}F`);
  $("#awSum").innerHTML = `<div class="aw-head"><h2>${esc(planLine())}</h2>${adjust}
      ${!r ? `<p>${esc(aw.status)}</p>` : c ? `<p><b>${span}</b> <span>${esc(weatherBits(c))}</span></p><p>Dress for ${deg(r.dress)}${aw.plan.activity === "run" ? " once you're warmed up" : ""}.</p>` : `<p>Indoors, so weather doesn't matter.</p>`}</div>`;
  if (!r) { $("#awResult").innerHTML = ""; return; }
  const shown = r.slots.filter(s => awItem(s)), missing = r.slots.filter(s => !awItem(s) && !s.optional && aw.picks[s.slot] !== "none");
  const off = r.slots.filter(s => !awItem(s) && (s.item || aw.picks[s.slot] === "none"));
  const core = shown.filter(s => !ACCESSORY.has(s.slot)), extra = shown.filter(s => ACCESSORY.has(s.slot));
  const row = (label, html) => `<div class="aw-line"><b>${label}</b><div>${html}</div></div>`;
  $("#awResult").innerHTML = `${core.length ? `<div class="aw-kit" style="--n:${core.length > 7 ? Math.ceil(core.length / 2) : core.length}">${core.map(s => {
      const i = awItem(s), color = (i.color || "").split(" / ")[0];
      return `<button class="aw-card" data-slot="${esc(s.slot)}" aria-label="${esc(`${s.slot}: ${gearName(i)}${i.color ? `, ${i.color}` : ""}. Swap`)}"><span class="aw-img">${gearThumb(i)}</span>
        <span class="aw-nm">${esc(shortGear(i))}</span><span class="aw-why">${esc([color, s.optional && "optional"].filter(Boolean).join(" · "))}</span></button>`;
    }).join("")}</div>` : `<p class="empty">Nothing in your gear fits this workout yet.</p>`}
    ${extra.length ? row("Also bring", extra.map(s => `<button class="aw-pill" data-slot="${esc(s.slot)}"><span class="aw-mini">${gearThumb(awItem(s))}</span>${esc(shortGear(awItem(s)))}</button>`).join("")) : ""}
    ${missing.length ? row("Missing gear", missing.map(s => `<button class="aw-miss" data-slot="${esc(s.slot)}" title="${esc(s.why || "")}">${esc(ACT.label(s.types[0]))}</button>`).join("")) : ""}
    ${off.length ? row("Left off", off.map(s => `<button class="aw-miss" data-restore="${esc(s.slot)}" aria-label="Put back: ${esc(s.slot)}">${esc(s.slot)} +</button>`).join("")) : ""}
    ${shown.length ? `<div class="aw-acts"><button class="btn primary" id="awSave">Save kit</button>
      <button class="btn" id="awPrompt" title="Copy a prompt for an image model to show this kit on you">Copy AI prompt</button></div>
    <p class="aw-note">Tap any piece to swap it, leave it off or see why it's here.</p>` : ""}`;
}
function openSwap(slot) {
  const s = aw.result?.slots.find(x => x.slot === slot); if (!s) return;
  const cats = new Set(s.types.map(ACT.category)), cur = awItem(s);
  const best = ACT.options(s, GEAR, aw.result.conditions, aw.plan), rest = GEAR.filter(i => cats.has(ACT.category(i.type)) && !best.includes(i));
  const card = i => gearCard(i, "swap", cur && cur.id === i.id ? "sel" : "");
  const d = $("#itemDialog");
  d.innerHTML = `<button class="close-x" aria-label="Close">×</button><div class="aw-swap" data-swap-slot="${esc(slot)}"><h2>${esc(slot)}</h2>${s.why ? `<p class="aw-reason">${esc(s.why)}</p>` : ""}
    ${best.length ? `<div class="picker-grid">${best.map(card).join("")}</div>` : `<p class="picker-hint">Nothing in your gear fits this yet. Looking for: ${esc(s.types.map(ACT.label).join(", ").toLowerCase())}.</p>`}
    ${rest.length ? `<h3 class="sub-title">Other ${esc([...cats].join(" and ").toLowerCase())}</h3><div class="picker-grid">${rest.map(card).join("")}</div>` : ""}
    <div class="sheet-actions"><button class="btn" data-swap="none">Leave it off</button></div></div>`;
  d.showModal();
}
function gearCard(i, attr = "gear", cls = "") {
  return `<button class="card ${cls}" data-${attr}="${i.id}"><div class="thumb">${gearThumb(i)}${i.qty ? `<span class="badge">×${i.qty}</span>` : ""}</div>
    <div class="meta"><div class="brand">${esc(i.brand || ACT.label(i.type))}</div><div class="nm">${esc(i.name)}</div><div class="cl">${i.color ? awSw(i) + esc(i.color) : ""}${i.size ? ` · ${esc(i.size)}` : ""}</div></div></button>`;
}
function renderGear() {
  const types = Object.keys(ACT.TYPES), cat = i => ACT.category(i.type), byShade = (a, b) => shade(b) - shade(a);
  const acts = {All: "All", ...ACT.ACTIVITIES, gym: "OTF / gym"};
  $("#awFilter").innerHTML = Object.entries(acts).map(([a, l]) => `<button data-awact="${a}" class="${aw.activity === a ? "on" : ""}">${esc(l)}</button>`).join("");
  $("#awFilterOn").hidden = aw.activity === "All";
  $("#awSort").value = state.sort === "versatile" ? "default" : state.sort; $("#awSub").checked = state.subgroups;
  renderBrowser({base: "#active?gear&c", nav: "#awNav", grid: "#awGear", groups: ACT.CATEGORIES.filter(c => GEAR.some(i => cat(i) === c)), groupOf: cat, group: aw.cat, showAll: aw.showAll, q: aw.q,
    pool: GEAR.filter(i => (aw.activity === "All" || i.activities.includes(aw.activity)) && matchesSearch({...i, sub: ACT.label(i.type), group: cat(i)}, aw.q)),
    card: i => gearCard(i),
    sort: l => ["brand", "color", "color-light"].includes(state.sort) ? sortItems(l) : [...l].sort((a, b) => types.indexOf(a.type) - types.indexOf(b.type) || byShade(a, b)),
    subs: l => types.map(t => [ACT.label(t), l.filter(i => i.type === t)]).filter(([, x]) => x.length),
    cover: l => { const plain = l.filter(i => !i.shared), L = [...(plain.length ? plain : l)].sort(byShade); return L[Math.floor(L.length / 2)]; }});
}
function openGear(id) {
  const i = GEAR_BY[id]; if (!i) return;
  const d = $("#itemDialog");
  d.innerHTML = `<button class="close-x" aria-label="Close">×</button><div class="sheet-body"><div class="sheet-img">${i.photo ? `<img src="${esc(i.photo)}" alt="${esc(gearName(i))}">` : `<div class="ph">No photo yet</div>`}</div>
    <div class="sheet-info"><div><div class="meta" style="padding:0"><div class="brand">${esc(ACT.category(i.type))} · ${esc(ACT.label(i.type))}</div></div><h2>${esc(gearName(i))}</h2></div>
    <dl class="kv"><dt>Id</dt><dd><code>${esc(i.id)}</code></dd>${i.color ? `<dt>Color</dt><dd>${awSw(i)}${esc(i.color)}</dd>` : ""}${i.size ? `<dt>Size</dt><dd>${esc(i.size)}</dd>` : ""}${i.qty ? `<dt>Have</dt><dd>${i.qty}</dd>` : ""}
      ${i.use?.length ? `<dt>For</dt><dd>${esc(i.use.map(u => ACT.SHOE_USES[u]).join(", "))}</dd>` : ""}${i.temp ? `<dt>Best at</dt><dd>${i.temp[0]}–${i.temp[1]}°F</dd>` : ""}${i.fabric ? `<dt>Fabric</dt><dd>${esc(i.fabric)}</dd>` : ""}</dl>
    <div class="tags">${i.activities.map(a => `<span class="tag">${esc(ACT.ACTIVITIES[a])}</span>`).join("")}${i.rain ? `<span class="tag season">Rain</span>` : ""}${i.reflective ? `<span class="tag season">Reflective</span>` : ""}</div>
    ${i.note ? `<div class="note">${esc(i.note)}</div>` : ""}${i.shared && !i.activeOnly ? `<div class="note">Also in your main closet.</div>` : ""}</div></div>`;
  d.showModal();
}
function renderKits() {
  $("#awKits").innerHTML = aw.kits.length ? `<div class="outfit-grid">${aw.kits.map(k => {
    const items = k.items.map(x => GEAR_BY[x.id]).filter(Boolean);
    return `<article class="ocard"><div class="collage">${items.slice(0, 6).map(i => `<div>${gearThumb(i)}</div>`).join("")}</div><div class="ocard-body"><h3>${esc(k.name)}</h3>
      <div class="list">${esc(k.weather)}</div><div class="list">${esc(items.map(gearName).join(", "))}</div>
      <div class="ocard-actions"><button class="btn" data-kit-prompt="${esc(k.id)}">Copy AI prompt</button><button class="btn ghost" data-kit-rename="${esc(k.id)}">Rename</button><button class="btn ghost danger" data-kit-del="${esc(k.id)}">Delete</button></div></div></article>`;
  }).join("")}</div>` : `<p class="empty">No saved kits yet. Get a suggestion, then tap Save kit.</p>`;
}
const setKits = list => { if (!store(KITS_KEY, list)) return false; aw.kits = list; return true; };
// The kit on screen, with any swaps, as a saved kit stores it.
function currentKit() {
  const r = aw.result, items = r.slots.map(s => ({slot: s.slot, id: awItem(s)?.id})).filter(x => x.id);
  const p = aw.plan, c = r.conditions, size = usesMiles(p.activity) && p.miles ? `${p.miles} mi ` : "";
  return {id: `k${Date.now().toString(36)}`, name: `${size}${size ? ACT.ACTIVITIES[p.activity].toLowerCase() : ACT.ACTIVITIES[p.activity]}${c ? ` at ${deg(c.feels)}` : ""}`, weather: c ? weatherLine(c) : "Indoors", activity: p.activity, items};
}
function saveKit() { if (setKits([currentKit(), ...aw.kits])) toast("Kit saved"); }
// AI image prompt for a workout kit (suggested or saved). Same wording as the outfit prompt, with gear photos and a workout setting.
const KIT_ORDER = ["Head", "Helmet", "Eyes", "Neck", "Jacket", "Layer", "Midlayer", "Arms", "Top", "Base layer", "Hands", "Over shorts", "Pants", "Bottoms", "Base bottoms", "Socks", "Shoes", "Boots"];
const KIT_SETTING = {run: "a paved greenway trail", gym: "a bright, modern fitness studio", bike: "a quiet road beside his bike", kickball: "a grass kickball field", ski: "a snowy ski slope"};
function kitPrompt(k) {
  const at = s => { const n = KIT_ORDER.indexOf(s); return n < 0 ? 99 : n; };
  const list = k.items.filter(x => GEAR_BY[x.id]).sort((a, b) => at(a.slot) - at(b.slot));
  if (!list.length) return "";
  const lines = list.map(({slot, id}) => { const i = GEAR_BY[id], type = ACT.label(i.type), len = (i.note || "").match(/(full|cropped) length[^.]*/i);   // tights: where they end
    return `- ${slot}${type.toLowerCase() === slot.toLowerCase() ? "" : ` (${type.toLowerCase()})`}: ${piece(i)}${len ? `, ${len[0].toLowerCase()}` : ""}`; });
  const dark = /dark the whole time/.test(k.weather), indoors = k.activity === "gym";
  return imagePrompt({kind: "activewear mockup", name: k.name, order: "listed from head to toe, with outer layers before the layers under them", lines,
    context: `Activity: ${ACT.ACTIVITIES[k.activity] || "Workout"}. Conditions: ${k.weather}.`,
    style: "modern, athletic performance fit, close to the body without looking painted on. Wear each piece the way it's used: belts and vests fastened, the watch on his wrist, lights and reflective gear on. Where one layer covers another, leave enough showing (an open zip, a collar, a hem) to see both",
    noun: "clothing, gear", light: `Relaxed standing pose, ${indoors ? "clean indoor light" : dark ? "early-morning low light but bright enough to see every piece" : "soft natural light"}`,
    setting: KIT_SETTING[k.activity] || "a neutral setting"});
}
async function copyKitPrompt(k) {
  const t = kitPrompt(k); if (!t) return toast("No gear in this kit yet");
  try { await navigator.clipboard.writeText(t); toast("Prompt copied"); } catch (e) { prompt("Copy this prompt:", t); }
}
function renderActive() {
  if (!awData) { $("#awStats").hidden = false; $("#awStats").textContent = "Couldn't load your activewear. Refresh to try again."; $$(".aw-pane").forEach(p => p.hidden = true); return; }
  const own = GEAR.filter(i => !i.shared).length, sh = GEAR.length - own;
  $("#awStats").textContent = !own ? `${sh} pieces from your main inventory so far` : `${GEAR.length} pieces${sh ? ` · ${sh} from your main inventory` : ""}`;
  $("#awStats").hidden = aw.tab !== "gear";
  $$("#awTabs button").forEach(b => b.classList.toggle("on", b.dataset.aw === aw.tab));
  $$(".aw-pane").forEach(p => p.hidden = p.dataset.pane !== aw.tab);
  if (aw.tab === "wear") { if (aw.result) renderWear(); else awRecommend(); }
  if (aw.tab === "gear") renderGear();
  if (aw.tab === "kits") renderKits();
}
function bindActive() {
  const set = patch => { Object.assign(aw.plan, patch); awRecommend(); };
  $("#awTabs").addEventListener("click", e => { const b = e.target.closest("button"); if (b && b.dataset.aw !== aw.tab) { history.pushState(null, "", `#active${b.dataset.aw === "wear" ? "" : `?${b.dataset.aw}`}`); route(); } });
  $("#awAsk").addEventListener("submit", e => {
    e.preventDefault(); const q = $("#awText").value.trim(); if (!q) return;
    const got = ACT.parse(q, localISO());
    if (!Object.keys(got).length) return toast("Try: 8 mile run tomorrow at 6:30am");
    const next = {...aw.plan, ...got}, act = got.activity;
    if (act && act !== aw.plan.activity) { if (!got.effort) next.effort = "easy"; if (!got.miles) next.miles = act === "run" ? 5 : act === "bike" ? 15 : null; }
    next.minutes = got.minutes || null; if (got.minutes && !got.miles) next.miles = null;
    if (!next.miles && !next.minutes && usesMiles(next.activity)) next.miles = next.activity === "run" ? 5 : 15;
    next.trail = /\btrails?\b|umstead/i.test(q);
    aw.plan = next; $("#awText").blur(); awRecommend();
  });
  $("#awActivity").addEventListener("click", e => { const b = e.target.closest("button"); if (b && b.dataset.act !== aw.plan.activity) set({activity: b.dataset.act, minutes: null, trail: false, effort: "easy", time: b.dataset.act === "ski" ? "09:00" : aw.plan.time, miles: {run: 5, bike: 15}[b.dataset.act] || null}); });
  $("#awEffort").addEventListener("click", e => { const b = e.target.closest("button"); if (b) set({effort: b.dataset.effort}); });
  $("#awRuns").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; try { localStorage.setItem(RUNS_KEY, b.dataset.runs); } catch (err) { awData.prefs.runsWarm = +b.dataset.runs; } awRecommend(); });
  $("#awDate").addEventListener("change", e => set({date: e.target.value}));
  $("#awTime").addEventListener("change", e => { if (e.target.value) set({time: e.target.value}); });
  $("#awSize").addEventListener("change", e => {
    const v = +e.target.value, miles = usesMiles(aw.plan.activity) && !aw.plan.minutes;
    if (!(v > 0) || v > (miles ? 150 : 720)) { renderWorkoutPlan(); return toast(miles ? "Enter a distance up to 150 miles" : "Enter up to 720 minutes"); }
    set(miles ? {miles: v} : {minutes: v});
  });
  $("#awLoc").addEventListener("change", e => { const q = e.target.value.trim(); if (q && q !== aw.loc.q) { aw.loc = {q}; awRecommend(); } });
  $("#awForm").addEventListener("submit", e => { e.preventDefault(); if (document.activeElement) document.activeElement.blur(); });
  $("#awSum").addEventListener("click", e => {
    const b = e.target.closest("#awAdjust"); if (!b) return;
    const p = $("#awPlan"); p.hidden = !p.hidden; b.setAttribute("aria-expanded", !p.hidden);
  });
  $("#awResult").addEventListener("click", e => {
    if (e.target.closest("#awSave")) return saveKit();
    if (e.target.closest("#awPrompt")) return copyKitPrompt(currentKit());
    const r = e.target.closest("[data-restore]"); if (r) { delete aw.picks[r.dataset.restore]; return renderWear(); }
    const c = e.target.closest("[data-slot]"); if (c) openSwap(c.dataset.slot);
  });
  $("#awFilter").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { aw.activity = b.dataset.awact; renderGear(); } });
  $("#awSearch").addEventListener("input", e => { aw.q = e.target.value; renderGear(); });
  $("#awGear").addEventListener("click", e => {
    const b = e.target.closest("[data-gear]"); if (b) return openGear(b.dataset.gear);
    if (e.target.closest("[data-clear]")) { aw.q = $("#awSearch").value = ""; aw.activity = "All"; renderGear(); }
  });
  $("#awKits").addEventListener("click", e => {
    const pr = e.target.closest("[data-kit-prompt]"); if (pr) return copyKitPrompt(aw.kits.find(k => k.id === pr.dataset.kitPrompt));
    const del = e.target.closest("[data-kit-del]"), ren = e.target.closest("[data-kit-rename]");
    if (del) { const old = aw.kits; if (setKits(old.filter(k => k.id !== del.dataset.kitDel))) { renderKits(); toast("Kit deleted", "Undo", () => { if (setKits(old)) renderKits(); }); } }
    if (ren) { const k = aw.kits.find(x => x.id === ren.dataset.kitRename), n = prompt("Kit name", k.name); if (n && n.trim()) { if (setKits(aw.kits.map(x => x === k ? {...k, name: n.trim()} : x))) renderKits(); } }
  });
  $("#itemDialog").addEventListener("click", e => {
    const b = e.target.closest("[data-swap]"); if (!b) return;
    aw.picks[b.closest("[data-swap-slot]").dataset.swapSlot] = b.dataset.swap; $("#itemDialog").close(); renderWear();
  });
}

/* ---------- backup & restore: everything this browser has saved, in one file ----------
   File: {app: "wardrobe", backup: 1, exported, outfits, trips, kits, careEdits, settings}. Old exports (a plain list of outfits) still load.
   Restoring only adds or updates. It never deletes anything, and if any write fails it puts everything back. */
const SETTINGS = [MODE_KEY, "wardrobe.sort.v2", "wardrobe.subgroups.v2", UNIT_KEY, LOC_KEY, RUNS_KEY];
const isObj = x => !!x && typeof x === "object" && !Array.isArray(x);
const cleanId = x => typeof x === "string" && /^[\w:-]{1,60}$/.test(x);
const tripUsed = t => !!(t.name || t.dest || t.start || t.end || t.notes || t.acts.length || Object.keys(t.items).length || t.extras.length);
function makeBackup() {
  const settings = {};
  for (const k of SETTINGS) { const v = localStorage.getItem(k); if (v !== null) settings[k] = v; }
  return {app: "wardrobe", backup: 1, exported: new Date().toISOString(), outfits, trips: trips.filter(tripUsed), kits: aw.kits, careEdits, settings};
}
function downloadBackup() {
  let data; try { data = makeBackup(); } catch (e) { return toast("Can't read this browser's storage"); }
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], {type: "application/json"}));
  Object.assign(document.createElement("a"), {href: url, download: `wardrobe-backup-${localISO()}.json`}).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
// Checks a file and returns only the parts that are safe to load, or null if it isn't one of ours.
function readBackup(d) {
  if (Array.isArray(d)) d = {outfits: d};
  else if (!isObj(d) || d.app !== "wardrobe" || d.backup !== 1) return null;
  const list = x => Array.isArray(x) ? x.filter(isObj) : [];
  const okItems = items => Object.fromEntries(Object.entries(items).map(([k, v]) => [k, Array.isArray(v) ? v.filter(cleanId) : v])
    .filter(([k, v]) => SLOTS.some(s => s.key === k) && (Array.isArray(v) ? k === "extra" && v.length : cleanId(v))));
  const out = {
    outfits: list(d.outfits).filter(o => isObj(o.items)).map(o => {
      const r = {...o, id: cleanId(o.id) ? o.id : newId("o"), name: String(o.name || "Untitled outfit").slice(0, 60), occ: LEVEL[o.occ] !== undefined ? o.occ : "casual", items: okItems(o.items)};
      if (!SEASONS.includes(r.season)) delete r.season;
      if (!WEATHER.includes(r.weather)) delete r.weather;
      if (!Number.isFinite(r.temp)) delete r.temp;
      return r;
    }),
    trips: list(d.trips).filter(t => cleanId(t.id)).map(t => {
      const r = normTrip(t);
      for (const k of ["name", "dest", "start", "end", "notes"]) r[k] = String(r[k] ?? "");
      for (const k of ["dress", "travel", "bag", "laundry"]) if (!PK_OPTS[k].some(([v]) => v === r[k])) r[k] = PK_DEFAULT[k];
      r.items = Object.fromEntries(Object.entries(isObj(r.items) ? r.items : {}).filter(([id, w]) => cleanId(id) && (w === "bag" || w === "wear")));
      r.extras = list(r.extras).filter(x => cleanId(x.id)).map(x => ({...x, text: String(x.text || "").slice(0, 80)}));
      if (!isObj(r.packed)) r.packed = {};
      return r;
    }).filter(tripUsed),
    kits: list(d.kits).filter(k => cleanId(k.id) && Array.isArray(k.items)).map(k => ({...k, name: String(k.name || "Kit"), weather: String(k.weather || ""), items: list(k.items).filter(x => cleanId(x.id))})),
    careEdits: Object.fromEntries(Object.entries(isObj(d.careEdits) ? d.careEdits : {}).filter(([id, e]) => {
      if (!BY_ID[id] || !isObj(e) || !("care" in e)) return false;
      if (e.care === null) return true;
      const bad = []; try { CARE.validate(e.care, id, m => bad.push(m)); } catch (x) { return false; }
      return !bad.length;
    })),
    settings: Object.fromEntries(Object.entries(isObj(d.settings) ? d.settings : {}).filter(([k, v]) => SETTINGS.includes(k) && typeof v === "string" && v.length < 400)),
  };
  if (LOC_KEY in out.settings) { try { const l = JSON.parse(out.settings[LOC_KEY]); if (!isObj(l) || !(l.q || l.name)) throw 0; } catch (e) { delete out.settings[LOC_KEY]; } }
  if (RUNS_KEY in out.settings && !["-5", "0", "5"].includes(out.settings[RUNS_KEY])) delete out.settings[RUNS_KEY];
  return out;
}
// Same content, whatever order the keys are in.
const stable = x => JSON.stringify(x, (k, v) => isObj(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : 1)) : v);
function planRestore(b) {
  const plan = {add: {}, differ: {}, data: b};
  for (const [k, cur] of [["outfits", outfits], ["trips", trips], ["kits", aw.kits]]) {
    const have = new Map(cur.map(x => [x.id, x]));
    plan.add[k] = b[k].filter(x => !have.has(x.id)).length;
    plan.differ[k] = b[k].filter(x => have.has(x.id) && stable(have.get(x.id)) !== stable(x)).length;
  }
  plan.add.careEdits = Object.keys(b.careEdits).filter(id => !(id in careEdits)).length;
  plan.differ.careEdits = Object.keys(b.careEdits).filter(id => id in careEdits && stable(careEdits[id]) !== stable(b.careEdits[id])).length;
  const now = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  plan.add.settings = Object.keys(b.settings).filter(k => now(k) === null).length;
  plan.differ.settings = Object.keys(b.settings).filter(k => now(k) !== null && now(k) !== b.settings[k]).length;
  return plan;
}
const KIND = {outfits: ["outfit", "outfits"], trips: ["trip", "trips"], kits: ["workout kit", "workout kits"], careEdits: ["care edit", "care edits"], settings: ["setting", "settings"]};
const tally = o => Object.entries(o).filter(([, n]) => n).map(([k, n]) => `${n} ${KIND[k][n === 1 ? 0 : 1]}`).join(", ");
let restoring = null;
function openRestore(b) {
  const p = restoring = planRestore(b), add = tally(p.add), diff = tally(p.differ), d = $("#itemDialog");
  if (!add && !diff) { restoring = null; return toast("Everything in that file is already here"); }
  d.innerHTML = `<button class="close-x" aria-label="Close">×</button><div class="restore"><h2>Restore backup</h2>
    ${add ? `<p><b>New here:</b> ${add}</p>` : ""}${diff ? `<p><b>Different from what's here:</b> ${diff}. Which version do you want to keep?</p>` : ""}
    <p class="muted">Nothing on this device gets deleted.</p>
    <div class="sheet-actions">${diff ? `<button class="btn primary" data-restore-go="file">Use the backup's version</button><button class="btn" data-restore-go="mine">Keep this device's version</button>`
      : `<button class="btn primary" data-restore-go="mine">Restore</button>`}<button class="btn ghost" data-restore-go="">Cancel</button></div></div>`;
  d.showModal();
}
function applyRestore(useFile) {
  const b = restoring.data;
  const merge = (cur, inc) => {
    const ids = new Set(cur.map(x => x.id)), next = new Map(inc.map(x => [x.id, x]));
    return [...[...next.values()].filter(x => !ids.has(x.id)), ...cur.map(x => useFile && next.has(x.id) ? next.get(x.id) : x)];
  };
  const writes = {[LS_KEY]: JSON.stringify(merge(outfits, b.outfits)), [KITS_KEY]: JSON.stringify(merge(aw.kits, b.kits)),
    [CE_KEY]: JSON.stringify(useFile ? {...careEdits, ...b.careEdits} : {...b.careEdits, ...careEdits})};
  if (b.trips.length) writes[TRIPS_KEY] = JSON.stringify(merge(trips.filter(tripUsed), b.trips));
  const before = {};
  try {
    for (const [k, v] of Object.entries(b.settings)) if (useFile || localStorage.getItem(k) === null) writes[k] = v;
    for (const k of Object.keys(writes)) before[k] = localStorage.getItem(k);
    for (const [k, v] of Object.entries(writes)) localStorage.setItem(k, v);
  } catch (e) {
    for (const [k, v] of Object.entries(before)) try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (x) {}
    return toast("Not restored. This browser's storage is full or turned off.");
  }
  try { sessionStorage.setItem("wardrobe.restored", "1"); } catch (e) {}
  location.reload();   // every page re-reads its saved data
}
/* ---------- sync (sync.js does the work; this connects it to the site's data and the Sync & backup page) ---------- */
let seedOutfits = [], redrawLater = false;
const savesOnly = d => { const c = readBackup(d); return c && {outfits: c.outfits, trips: c.trips, kits: c.kits, careEdits: c.careEdits}; };
// Re-reads everything saved in this browser (after a sync, or a change in another tab) and redraws the open page.
function refreshSaved() {
  const get = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  outfits = loadOutfits(seedOutfits); careEdits = get(CE_KEY) || {}; if (awData) aw.kits = get(KITS_KEY) || [];
  const id = pack.id, fresh = (get(TRIPS_KEY) || []).filter(x => x && x.id).map(normTrip);
  if (!tripUsed(pack) && !fresh.some(t => t.id === id)) fresh.push(pack);   // keep the blank trip you're on
  trips = fresh.length ? fresh : [blankTrip()]; pack = trips.find(t => t.id === id) || trips[0];
  redrawSaved();
}
function redrawSaved() {
  const f = document.activeElement;
  if (f && f.matches("main input:not([type=checkbox]), main textarea, main select")) { redrawLater = true; return; }   // don't redraw under your typing
  redrawLater = false; renderSavedCount();
  const on = v => !$(`#view-${v}`).hidden;
  if (on("outfits")) renderOutfits(); if (on("build")) renderBuilder(); if (on("laundry")) renderLaundry(); if (on("pack")) renderPack();
  if (on("active") && aw.tab === "kits") renderKits(); if (on("backup")) renderBackup();
}
// Writes several keys together: if one fails, all go back. null removes a key.
function writeAll(values) {
  const before = {};
  try {
    for (const k of Object.keys(values)) before[k] = localStorage.getItem(k);
    for (const [k, v] of Object.entries(values)) if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v);
    return true;
  } catch (e) {
    for (const [k, v] of Object.entries(before)) try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (x) {}
    return false;
  }
}
function startSync() {
  const S = window.WardrobeSync;
  S.start({
    clean: savesOnly,
    // What's saved here now. A key that's missing means "no changes", not "everything was deleted".
    read: base => {
      const get = (k, fallback) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? fallback; } catch (e) { return fallback; } };
      return savesOnly({app: "wardrobe", backup: 1, outfits: get(LS_KEY, base.outfits.length ? base.outfits : seedOutfits), trips: get(TRIPS_KEY, base.trips), kits: get(KITS_KEY, base.kits), careEdits: get(CE_KEY, base.careEdits)});
    },
    // A device joining an existing sync: untouched starter outfits don't count as new.
    firstBase: () => ({outfits: savesOnly({app: "wardrobe", backup: 1, outfits: seedOutfits}).outfits, trips: [], kits: [], careEdits: {}}),
    write: (d, extra) => {
      const w = Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, v === null ? null : JSON.stringify(v)]));
      if (d) Object.assign(w, {[LS_KEY]: JSON.stringify(d.outfits), [TRIPS_KEY]: JSON.stringify(d.trips), [KITS_KEY]: JSON.stringify(d.kits), [CE_KEY]: JSON.stringify(d.careEdits)});
      const ok = writeAll(w); if (ok && d) refreshSaved(); return ok;
    },
    status: showSync,
  });
  window.addEventListener("storage", e => { if (e.key === null || SYNCED.has(e.key)) refreshSaved(); });   // another tab saved something
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") refreshSaved(); });
  document.addEventListener("focusout", () => setTimeout(() => { if (redrawLater) redrawSaved(); }));
  setInterval(() => { if (!$("#view-backup").hidden) showSync(S.status()); }, 20000);
}
function showSync(s) {
  const on = s.state !== "off", cfg = on && window.WardrobeSync.config(), bad = s.state === "error";
  $("#moreBtn").classList.toggle("alert", bad); $("#syncHint").textContent = bad ? "Sync needs attention" : on ? "Sync is on" : "Sync your devices or save a file";
  $("#syncOff").hidden = on && !bad; $("#syncOn").hidden = !on; if (!on) return;   // with a bad key, the form comes back to take a new one
  const mins = s.at ? Math.floor((Date.now() - s.at) / 60000) : null, ago = mins === null ? "" : mins < 1 ? "just now" : mins < 60 ? `${mins} min ago` : "over an hour ago";
  $("#syncState").textContent = s.state === "busy" ? "Syncing…" : s.state === "ok" ? `Synced ${ago}` : s.message;
  $("#syncState").classList.toggle("bad", bad); $("#syncRepo").textContent = cfg ? cfg.repo : "";
}
function bindSync() {
  const S = window.WardrobeSync, owner = location.hostname.endsWith(".github.io") ? location.hostname.split(".")[0] : "";
  const key = new URLSearchParams({name: "Wardrobe sync", description: "Lets the wardrobe site keep saved outfits in sync", expires_in: "366", contents: "write"});
  $("#syncKeyLink").href = `https://github.com/settings/personal-access-tokens/new?${key}`;
  if (owner) $("#syncRepoIn").value = `${owner}/wardrobe-saves`;
  $("#syncForm").addEventListener("submit", async e => {
    e.preventDefault(); const b = $("#syncForm button"), m = $("#syncMsg"); b.disabled = true; m.textContent = "Connecting…";
    try { await S.connect($("#syncRepoIn").value, $("#syncKeyIn").value); m.textContent = ""; $("#syncKeyIn").value = ""; toast("Sync is on"); }
    catch (err) { m.textContent = err.code ? err.message : "Couldn't connect. Try again."; }
    b.disabled = false;
  });
  $("#syncNow").addEventListener("click", () => S.run());
  $("#syncStop").addEventListener("click", () => { if (confirm("Turn off sync on this device? Everything saved here stays here.")) { S.disconnect(); toast("Sync is off on this device"); } });
}
function renderBackup() {
  const n = {outfits: outfits.length, trips: trips.filter(tripUsed).length, kits: aw.kits.length, careEdits: Object.keys(careEdits).length, settings: 0};
  $("#backupSum").textContent = `On this device: ${tally(n) || "nothing saved yet"}, plus your settings. The file includes your weather location, so keep it to yourself.`;
}
function bindBackup() {
  bindSync();
  $("#backupSave").addEventListener("click", downloadBackup);
  $("#backupLoad").addEventListener("change", async e => {
    const f = e.target.files[0]; if (!f) return;
    let b = null; try { b = readBackup(JSON.parse(await f.text())); } catch (err) {}
    e.target.value = "";
    if (b) openRestore(b); else toast("That file isn't a wardrobe backup");
  });
  $("#itemDialog").addEventListener("click", e => {
    const x = e.target.closest("[data-restore-go]"); if (!x) return;
    $("#itemDialog").close();
    if (x.dataset.restoreGo && restoring) applyRestore(x.dataset.restoreGo === "file");
    restoring = null;
  });
  try { if (sessionStorage.getItem("wardrobe.restored")) { sessionStorage.removeItem("wardrobe.restored"); toast("Backup restored"); } } catch (e) {}
}

/* ---------- boot ---------- */
const loadWardrobe = () => fetch(`data/wardrobe.json?t=${Date.now()}`, {cache: "no-store"}).then(r => r.json());
Promise.all([loadWardrobe(), fetch(`data/outfits.json?v=${VERSION}`).then(r => r.json()).catch(() => []),
    fetch(`data/measurements.json?t=${Date.now()}`, {cache: "no-store"}).then(r => r.json()).catch(() => null),
    fetch(`data/activewear.json?t=${Date.now()}`, {cache: "no-store"}).then(r => r.json()).catch(() => null)])
  .then(([w, seed, meas, active]) => {
    MEAS = meas;
    ITEMS = w.items; ITEMS.forEach(i => BY_ID[i.id] = i);
    removed = new Set(ITEMS.filter(i => i.removed).map(i => i.id));
    // Suits marked "separates" also offer their jacket on its own, as a sport coat, in the builder.
    // The jacket is a virtual item (id = suit id + "j"): not in wardrobe.json and not shown twice in the closet.
    ITEMS.filter(i => i.slot === "suit" && i.separates && !i.removed).forEach(st => {
      const j = {...st, id: `${st.id}j`, slot: "jacket", sub: "Sport Coats", name: `${st.name} jacket`, virtual: true, parent: st.id,
        warmth: Math.max(1.5, (st.warmth || 2) - 1), note: "The suit's jacket worn on its own as a sport coat"};
      delete j.separates; ITEMS.push(j); BY_ID[j.id] = j;
    });
    seedOutfits = seed; outfits = loadOutfits(seed);
    const bySeed = Object.fromEntries(seed.map(o => [o.id, o]));
    let changed = false;
    outfits = outfits.map(o => {
      const sd = bySeed[o.id];
      if (!sd) return o;
      const add = {};
      for (const k of ["temp", "season", "weather"]) if (o[k] == null && sd[k] != null) add[k] = sd[k];
      if (Object.keys(add).length) { changed = true; return {...o, ...add}; }
      return o;
    });
    if (changed) setOutfits(outfits);
    loadActive(active); loadPackGear();
    bind(); bindPack(); bindBag(); bindActive(); bindBackup(); bindNav(); route(); startSync();
    (window.requestIdleCallback || (f => setTimeout(f, 1500)))(() => versatility());   // warm the Insights cache when the page is idle
    loadWeather({...getLoc()});
  })
  .catch(() => { document.querySelector("main").innerHTML = `<p class="empty">Couldn't load wardrobe data.</p>`; });
})();
