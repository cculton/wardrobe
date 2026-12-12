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
const REMOVED_KEY = "wardrobe.removed.v1";   // legacy: list of ids removed on this device only
const PENDING_RM_KEY = "wardrobe.pendingRemoved.v1"; // id -> true/false changes not yet saved to GitHub
let removed = new Set(), pendingRm = {};
try { pendingRm = JSON.parse(localStorage.getItem(PENDING_RM_KEY)) || {}; } catch (e) {}
try { (JSON.parse(localStorage.getItem(REMOVED_KEY)) || []).forEach(id => { if (!(id in pendingRm)) pendingRm[id] = true; }); localStorage.removeItem(REMOVED_KEY); } catch (e) {}
const live = () => ITEMS.filter(i => !removed.has(i.id));
const CUSTOM_KEY = "wardrobe.custom.v1";
let custom = [];
try { custom = JSON.parse(localStorage.getItem(CUSTOM_KEY)) || []; } catch (e) {}
const CATS = [
  // label, group, sub, slot, kind, warmth, occasions, extra
  ["T-shirt","Shirts","T-Shirts","top","tee",1,["casual"]],
  ["Polo","Shirts","Polos","top","polo",1,["casual","work"]],
  ["Oxford button-down (OCBD)","Shirts","Long-Sleeve Casual","top","ocbd",1.6,["casual","work","dressy"],{collared:true}],
  ["Dress shirt","Shirts","Dress Shirts","top","dress",1.5,["work","dressy"],{collared:true}],
  ["Casual long-sleeve shirt","Shirts","Long-Sleeve Casual","top","casual-ls",1.8,["casual","work"],{collared:true}],
  ["Short-sleeve shirt","Shirts","Short-Sleeve Casual","top","ss",0.8,["casual"]],
  ["Chinos / casual pants","Pants","Chinos & Trousers","bottom","chino",2,["casual","work"]],
  ["Dress trousers","Pants","Chinos & Trousers","bottom","trouser",2.2,["work","dressy"]],
  ["Joggers / sweatpants","Pants","Sweatpants / Joggers","bottom","jogger",2.5,["casual"]],
  ["Shorts","Shorts","Shorts","bottom","shorts",0,["casual"]],
  ["Sweater","Sweaters","Sweaters","mid",undefined,3,["casual","work"]],
  ["Hoodie","Outerwear","Hoodies","mid","hoodie",3.5,["casual"]],
  ["Light jacket","Outerwear","Lightweight Jackets","outer",undefined,3,["casual"]],
  ["Heavy coat / puffer","Outerwear","Coats","outer",undefined,7,["casual"]],
  ["Rain jacket","Outerwear","Functional","outer",undefined,1.5,["casual"],{weatherproof:["rain"]}],
  ["Blazer / sport coat","Tailoring","Blazers","jacket",undefined,2,["work","dressy"]],
  ["Suit","Tailoring","Suits","suit",undefined,4,["work","dressy"]],
  ["Dress shoes","Footwear","Dress / Smart Casual","shoes","dress",0,["work","dressy"]],
  ["Sneakers","Footwear","Casual Sneakers","shoes","sneaker",0,["casual"]],
  ["Boots","Footwear","Boots","shoes","boot",0.5,["casual","work"]],
  ["Belt","Belts","Leather","belt",undefined,0,["casual","work","dressy"]],
  ["Tie","Ties","Ties","tie",undefined,0,["work","dressy"]],
  ["Watch","Accessories","Watches","watch",undefined,0,["casual","work","dressy"]],
  ["Pocket square","Accessories","Pocket Squares","extra",undefined,0,["work","dressy"],{square:true}],
  ["Sunglasses","Accessories","Sunglasses","extra",undefined,0,["casual"]],
  ["Socks","Socks","Socks","socks",undefined,0,["casual","work","dressy"]],
];
function saveCustom() { try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(custom)); return true; } catch (e) { toast("Browser storage is full. Try a smaller photo."); return false; } }
async function shrinkPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    const k = Math.min(1, 600 / Math.max(img.width, img.height));
    const c = Object.assign(document.createElement("canvas"), {width: Math.round(img.width * k), height: Math.round(img.height * k)});
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    let out = c.toDataURL("image/webp", .8);
    if (!out.startsWith("data:image/webp")) out = c.toDataURL("image/jpeg", .82);
    return out;
  } finally { URL.revokeObjectURL(url); }
}
function savePending() { try { localStorage.setItem(PENDING_RM_KEY, JSON.stringify(pendingRm)); } catch (e) { toast("Couldn't save in this browser"); } }
const pendingCount = () => custom.length + Object.keys(pendingRm).length;

/* ---------- GitHub sync ---------- */
const GH = {owner: "cculton", repo: "wardrobe", branch: "main"};
const GH_KEY = "wardrobe.gh.v1";
let ghToken = null;
try { ghToken = localStorage.getItem(GH_KEY) || null; } catch (e) {}
async function ghApi(path, opts = {}) {
  const r = await fetch(`https://api.github.com/repos/${GH.owner}/${GH.repo}${path ? "/" + path : ""}`, {
    ...opts, cache: "no-store",
    headers: {Authorization: `Bearer ${ghToken}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", ...(opts.body ? {"Content-Type": "application/json"} : {})},
  });
  if (!r.ok) { const e = new Error(`GitHub ${r.status}`); e.status = r.status; throw e; }
  return r.status === 204 ? null : r.json();
}
const b64bytes = bytes => { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); };
const b64utf8 = str => b64bytes(new TextEncoder().encode(str));
const utf8b64 = b64 => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, "")), c => c.charCodeAt(0)));
async function ghGetJSON(path) { const f = await ghApi(`contents/${path}?ref=${GH.branch}`); return {sha: f.sha, data: JSON.parse(utf8b64(f.content))}; }
async function ghPut(path, b64, message, sha) {
  const body = sha => JSON.stringify({message, content: b64, branch: GH.branch, ...(sha ? {sha} : {})});
  try { return await ghApi(`contents/${path}`, {method: "PUT", body: body(sha)}); }
  catch (e) {
    if (e.status !== 422 || sha) throw e;            // file already exists: overwrite it
    const cur = await ghApi(`contents/${path}?ref=${GH.branch}`);
    return ghApi(`contents/${path}`, {method: "PUT", body: body(cur.sha)});
  }
}
async function updateWardrobe(mutate, message) {
  for (let a = 0; ; a++) {
    const {sha, data} = await ghGetJSON("data/wardrobe.json");
    mutate(data); data.updated = new Date().toISOString().slice(0, 10);
    try { return await ghPut("data/wardrobe.json", b64utf8(JSON.stringify(data, null, 1) + "\n"), message, sha); }
    catch (e) { if (![409, 422].includes(e.status) || a >= 2) throw e; }
  }
}
async function syncAdd(it) {
  const rec = {...it}; delete rec.custom;
  if (it.photo?.startsWith("data:")) {
    const [meta, b64] = it.photo.split(",");
    const path = `images/${it.id}.${meta.includes("webp") ? "webp" : meta.includes("png") ? "png" : "jpg"}`;
    await ghPut(path, b64, `Add photo: ${title(it)}`);
    rec.photo = path;
  }
  rec.added = new Date().toISOString().slice(0, 10);
  await updateWardrobe(d => { if (!d.items.some(x => x.id === rec.id)) d.items.push(rec); }, `Add ${title(it)}`);
}
async function syncRemoved(id, val) {
  await updateWardrobe(d => { const x = d.items.find(i => i.id === id); if (x) { if (val) x.removed = true; else delete x.removed; } },
    `${val ? "Remove" : "Restore"} ${BY_ID[id] ? title(BY_ID[id]) : id}`);
}
function ghFailed(e) {
  if (e?.status === 401) return "GitHub rejected the token (expired or revoked). Reconnect to keep syncing.";
  if (e?.status === 403 || e?.status === 404) return "The token can't write to the wardrobe repo. Check its permissions.";
  return "Couldn't reach GitHub.";
}
async function setRemoved(id, val) {
  if (val) removed.add(id); else removed.delete(id);
  const bi = state.build.items;
  if (val) for (const k of Object.keys(bi)) { if (Array.isArray(bi[k])) { bi[k] = bi[k].filter(x => x !== id); if (!bi[k].length) delete bi[k]; } else if (bi[k] === id) delete bi[k]; }
  renderCloset();
  const local = custom.find(c => c.id === id);
  if (ghToken && !local) {
    setSync("saving");
    try { await syncRemoved(id, val); delete pendingRm[id]; savePending(); setSync("saved"); return true; }
    catch (e) { pendingRm[id] = val; savePending(); setSync("error", ghFailed(e)); return false; }
  }
  if (local) { if (val) { custom = custom.filter(c => c.id !== id); saveCustom(); local._trashed = true; } else if (local._trashed) { delete local._trashed; custom.push(local); saveCustom(); } }
  else { pendingRm[id] = val; savePending(); }
  setSync();
  return null;
}
async function pushPending() {
  let n = 0;
  for (const it of [...custom]) { await syncAdd(it); custom = custom.filter(c => c.id !== it.id); saveCustom(); n++; }
  for (const [id, val] of Object.entries(pendingRm)) { await syncRemoved(id, val); delete pendingRm[id]; savePending(); n++; }
  return n;
}
let syncState = {s: "idle"};
function setSync(s = "idle", msg = "") { syncState = {s, msg}; renderSync(); }
function renderSync() {
  const el = $("#syncStatus"); if (!el) return;
  const p = pendingCount();
  const {s, msg} = syncState;
  if (!ghToken) el.innerHTML = `<span class="dot off"></span>Changes save on this device only${p ? ` (${p} unsynced)` : ""} · <button type="button" data-gh="connect">Connect GitHub</button> to update the site`;
  else if (s === "saving") el.innerHTML = `<span class="dot busy"></span>Saving to your site…`;
  else if (s === "error") el.innerHTML = `<span class="dot err"></span>${esc(msg)}${p ? ` ${p} change${p > 1 ? "s" : ""} waiting.` : ""} <button type="button" data-gh="retry">Retry</button> · <button type="button" data-gh="connect">Reconnect</button>`;
  else el.innerHTML = `<span class="dot on"></span>Saving to your site${s === "saved" ? ": saved. Other devices update in about a minute" : ""}${p ? ` · ${p} unsynced <button type="button" data-gh="retry">Sync now</button>` : ""} · <button type="button" data-gh="disconnect">Disconnect</button>`;
  $("#exportChanges").hidden = !p;
}
const state = {
  group: "All", use: "all", q: "",
  build: {name:"", occ:"casual", temp:65, season: seasonNow(), weather: "clear", items:{}, editingId:null},
  weatherTouched: false,
  tempTouched: false, wx: null,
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
  return it.photo ? `<img src="${esc(it.photo)}" alt="${esc(title(it))}" loading="lazy" class="${cls}"${it.photo.startsWith("images/") ? ` onerror="if(!this.dataset.r){this.dataset.r=1;this.src='https://raw.githubusercontent.com/${GH.owner}/${GH.repo}/${GH.branch}/'+this.getAttribute('src')}"` : ""}>`
                  : `<div class="ph">No photo yet</div>`;
}
function toast(msg, action, fn) {
  const t = $("#toast"); t.textContent = msg;
  if (action) { const b = document.createElement("button"); b.textContent = action; b.onclick = () => { fn(); t.classList.remove("show"); }; t.append(b); }
  t.classList.toggle("actionable", !!action); t.classList.add("show");
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), action ? 5000 : 1800);
}
function usedIn(id) { return outfits.filter(o => Object.values(o.items).flat().includes(id)).length; }
function itemsOf(o) { const r = {}; for (const [k, v] of Object.entries(o.items)) r[k] = Array.isArray(v) ? v.map(i => BY_ID[i]).filter(Boolean) : BY_ID[v]; return r; }
function cardHTML(it, extra = "") {
  return `<button class="card ${extra}" data-id="${it.id}">
    <div class="thumb">${img(it)}</div>
    <div class="meta"><div class="brand">${esc(it.brand || it.sub)}</div><div class="nm">${esc(it.name)}</div>
    <div class="cl">${sw(it)}${esc(it.color)}${it.size ? ` · ${esc(it.size)}` : ""}</div></div></button>`;
}

/* ---------- routing ---------- */
function route() {
  const [tab, qs] = (location.hash.slice(1) || "closet").split("?");
  const view = ["closet","build","outfits","fit"].includes(tab) ? tab : "closet";
  if (view === "build" && qs) { loadFromQuery(new URLSearchParams(qs)); history.replaceState(null, "", "#build"); }
  sheet(false);
  $$(".view").forEach(v => v.hidden = v.id !== `view-${view}`);
  $$(".tabs a").forEach(a => a.classList.toggle("on", a.dataset.tab === view));
  if (view === "closet") renderCloset();
  if (view === "build") renderBuilder();
  if (view === "outfits") renderOutfits();
  if (view === "fit") renderFit();
  window.scrollTo(0, 0);
}

/* ---------- closet ---------- */
function renderCloset() {
  const counts = {casual:0, work:0, dressy:0};
  live().forEach(i => i.formality.forEach(f => counts[f]++));
  renderSync();
  $("#stats").textContent = `${live().length} pieces · ${counts.casual} casual · ${counts.work} work · ${counts.dressy} dressy`;

  const q = state.q.trim().toLowerCase();
  const match = i => (state.use === "all" || i.formality.includes(state.use)) &&
    (!q || [i.brand, i.name, i.color, i.sub, i.group].join(" ").toLowerCase().includes(q));
  const pool = (state.group === "Removed" ? ITEMS.filter(i => removed.has(i.id)) : live()).filter(match);

  const chips = ["All", ...GROUPS, ...(removed.size ? ["Removed"] : [])];
  $("#groupChips").innerHTML = chips.map(g => {
    const n = g === "Removed" ? removed.size : g === "All" ? live().filter(match).length : pool.filter(i => i.group === g).length;
    return `<button class="chip ${state.group === g ? "on" : ""}" data-g="${g}">${g}<span class="n">${n}</span></button>`;
  }).join("");

  if (state.group === "Removed" && !removed.size) state.group = "All";
  const groups = state.group === "All" || state.group === "Removed" ? GROUPS : [state.group];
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
      ${removed.has(it.id) ? `<div class="note"><b>Removed</b> from your wardrobe in this browser. It won't show up in the closet, builder or Surprise me.</div>` : ""}
      <dl class="kv"><dt>Color</dt><dd>${sw(it)}${esc(it.color)}</dd>
        ${it.size ? `<dt>Size</dt><dd>${esc(it.size)}</dd>` : ""}
        <dt>Outfits</dt><dd>${n ? `In ${n} saved outfit${n > 1 ? "s" : ""}` : "Not in any outfit yet"}</dd></dl>
      <div class="tags">${it.custom ? `<span class="tag custom">Added by you</span>` : ""}${it.formality.map(f => `<span class="tag">${cap(f)}</span>`).join("")}${(it.seasons || []).length === 4 ? `<span class="tag season">Year-round</span>` : (it.seasons || []).map(x => `<span class="tag season">${cap(x)}</span>`).join("")}</div>
      ${it.note ? `<div class="note">${esc(it.note)}</div>` : ""}
      ${!it.photo ? `<div class="note">No reference photo found yet.</div>` : ""}
      <div class="sheet-actions">
        ${removed.has(it.id) ? `<button class="btn primary" data-restore="${it.id}">Restore to wardrobe</button>` :
          `<button class="btn primary" data-build="${it.id}">Build with this</button>
        <button class="btn ghost danger" data-remove="${it.id}">Remove from wardrobe</button>`}
        ${it.source && !it.custom ? `<a class="btn ghost" href="${esc(it.source)}" target="_blank" rel="noopener">Photo source ↗</a>` : ""}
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
  $$("#season button").forEach(x => x.classList.toggle("on", x.dataset.season === b.season));
  $$("#weather button").forEach(x => x.classList.toggle("on", x.dataset.wx === (b.weather || "clear")));
  const [rlo, rhi] = seasonRange();
  b.temp = clampT(b.temp);
  Object.assign($("#tempRange"), {min: rlo, max: rhi}); $("#tempRange").value = b.temp; $("#tempOut").textContent = `${b.temp}°F`;
  renderWx();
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
  const sea = state.build.season;
  const list = live().filter(i => s.accept.includes(i.slot) && (!fit || (i.formality.includes(occ) && (!sea || i.seasons.includes(sea)))));
  const cur = [state.build.items[s.key]].flat();
  $("#pickerGrid").innerHTML = list.length ? list.map(i => cardHTML(i, cur.includes(i.id) ? "sel" : "")).join("")
    : `<p class="picker-hint">Nothing in this slot fits a ${sea} ${occ} outfit. Untick "Fits occasion" to see everything.</p>`;
}

/* ---------- temperature ---------- */
const VERSION = "16";
const WEATHER = ["clear","rain","snow"];
const wxFromCode = c => c == null ? "clear" : ((c >= 71 && c <= 77) || c === 85 || c === 86) ? "snow" : ((c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95) ? "rain" : "clear";
const proof = (i, w) => !!i?.weatherproof?.includes(w);
const CLIMATE_KEY = "wardrobe.climate.v1:";
const seasonRange = (season = state.build.season) => {
  const r = state.climate?.[season];
  return r ? [Math.max(10, r.lo), Math.min(100, r.hi)] : [10, 100];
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
function hasCore(I) { const suit = I.jacket?.slot === "suit"; return !!((I.top || suit) && (I.bottom || suit)); }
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
  if (jacket && bottom?.kind === "jogger") warn("Tailored jacket with joggers: switch to chinos or trousers.");
  if (jacket && I.mid?.kind === "hoodie") tip("A hoodie under a tailored jacket fights the structure. A merino sweater layers cleaner.");
  if (jacket && I.outer && I.outer.id !== "070") tip(`A ${suit ? "suit" : "sport coat"} belongs under the overcoat, not a ${shortName(I.outer).toLowerCase()}.`);
  if (belt && bottom?.kind === "jogger") tip("Joggers don't take a belt.");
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
  const core = (top || suit) && (bottom || suit) && shoes;
  if (!core) out.push(["tip", `Add ${[!top && "a shirt", !(bottom || suit) && "pants", !shoes && "shoes"].filter(Boolean).join(", ")} for a full check.`]);
  else if (!out.some(([l]) => l === "warn" || l === "tip")) good("Clean. Nothing clashing.");
  return out;
}
function renderChecks() {
  renderWarmth();
  const ic = {warn:"!", tip:"•", good:"✓"};
  $("#checks").innerHTML = checks().map(([l, t]) => `<div class="check ${l}"><span class="ic">${ic[l]}</span><span>${t}</span></div>`).join("");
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
    const shortsP = occ !== "casual" || T < 68 ? 0 : T >= 80 ? .65 : .3;
    if (!chance(shortsP)) bots = bots.filter(b => b.kind !== "shorts");
    it.bottom = rnd(bots).id;
  }
  const bottom = get("bottom");
  // shoes
  if (!has("shoes")) {
    let shoes = pool("shoes");
    if (wx !== "clear") shoes = shoes.filter(s => !s.suede);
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
  const b = state.build;
  b.occ = rnd(["casual","casual","work","dressy"]);
  b.season = rnd(SEASONS);
  const [lo, hi] = seasonRange(b.season);
  b.temp = clampT(lo + Math.random() * (hi - lo), b.season);
  b.weather = b.temp <= 36 && chance(.35) ? "snow" : chance(.25) ? "rain" : "clear";
  state.tempTouched = state.weatherTouched = true;
}
function surprise(anything = false) {
  if (anything) { randomConditions(); state.build.items = {}; state.build.auto = []; }
  const b = state.build;
  const auto = new Set(b.auto || []);
  const kept = {};
  for (const [k, v] of Object.entries(b.items)) if (!auto.has(k)) kept[k] = v;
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
  toast(anything ? `${cap(b.season)} · ${b.temp}°F · ${b.weather} · ${b.occ}` : keptNames.length ? `Built around: ${keptNames.join(", ")}` : "Fresh outfit");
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
    if (!state.weatherTouched && state.build.season === seasonNow()) state.build.weather = state.wx.cond;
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
    const [k, v] = pair.split(".");
    if (!SLOTS.some(s => s.key === k) || !v) return;
    items[k] = k === "extra" ? v.split("-").filter(id => BY_ID[id]) : (BY_ID[v] ? v : undefined);
    if (!items[k] || (Array.isArray(items[k]) && !items[k].length)) delete items[k];
  });
  const t = parseInt(p.get("t"), 10);
  if (!isNaN(t)) state.tempTouched = true;
  state.build = {name: p.get("n") || "", occ: LEVEL[p.get("o")] !== undefined ? p.get("o") : "casual", temp: isNaN(t) ? state.build.temp : clampT(t), season: SEASONS.includes(p.get("s")) ? p.get("s") : state.build.season, weather: WEATHER.includes(p.get("w")) ? p.get("w") : state.build.weather, items, editingId: null, auto: Object.keys(items)};
  state.active = nextEmpty(items) || "top";
}
function editOutfit(o, copy = false) {
  if (o.temp != null) state.tempTouched = true;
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
    return `<div class="fit-card"><h3>${label}</h3><div class="size-list">${list.map(r => `<div class="size-row">
      <div class="size-head"><b>${esc(r.brand)}</b><span class="size-pill">${esc(r.size)}</span></div>
      <div class="size-items">${r.items.map(i => `<a href="#closet" data-open="${i.id}">${esc(shortName(i))}</a>${i.note && i.note.length <= 24 ? ` <span class="muted">(${esc(i.note.toLowerCase())})</span>` : ""}`).join(" · ")}</div></div>`).join("")}</div></div>`;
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
function renderFit() {
  $$("#unitToggle button").forEach(b => b.classList.toggle("on", b.dataset.unit === units));
  if (!MEAS) { $("#fitBody").innerHTML = `<p class="empty">Couldn't load measurements.</p>`; return; }
  const M = MEAS;
  $("#fitStats").textContent = `Updated ${monthYear(M.updated)}`;
  const f = M.feet, pc = M.properCloth;
  $("#fitBody").innerHTML = `
    ${M.notes?.length ? `<div class="fit-notes">${M.notes.map(n => `<p>${esc(n)}</p>`).join("")}</div>` : ""}
    <h2 class="fit-h">Body</h2>
    <div class="fit-grid">${measureCard(M.body.title, M.body.rows, esc(M.body.source))}
      ${M.fitRules?.length ? `<div class="fit-card"><h3>How things should fit</h3><ul class="rules">${M.fitRules.map(r => `<li>${esc(r)}</li>`).join("")}</ul></div>` : ""}</div>
    <h2 class="fit-h">Garment measurements <span>laid flat, what fits well</span></h2>
    <div class="fit-grid">${M.garments.map(g => measureCard(g.title, g.rows)).join("")}</div>
    <h2 class="fit-h">Sizes that fit <span>from your closet</span></h2>
    <div class="fit-grid wide">${sizeTable()}</div>
    ${f ? `<h2 class="fit-h">Feet <span>${esc(f.source)} · ${monthYear(f.date)}</span></h2>
    <div class="fit-grid">
      <div class="fit-card"><h3>Scanned size</h3><div class="foot-size"><div><b>${esc(f.size.left)}</b><span>Left</span></div><div><b>${esc(f.size.right)}</b><span>Right</span></div></div>
        <p class="fit-sub">US men's. Your shoes run from ${(() => { const s = live().filter(i => i.slot === "shoes" && i.size).map(i => parseFloat(i.size)).filter(n => !isNaN(n)); return s.length ? `${Math.min(...s)} to ${Math.max(...s)}` : "n/a"; })()} depending on the brand.</p></div>
      <div class="fit-card span2"><h3>Shape <span class="legend"><i class="mk l">L</i> left <i class="mk r">R</i> right</span></h3>${f.traits.map(traitBar).join("")}</div>
    </div>` : ""}
    ${pc ? `<h2 class="fit-h">Proper Cloth profile <span>${monthYear(pc.date)}</span></h2>
    <div class="fit-grid">${measureCard("Saved sizes", pc.sizes)}${measureCard("Estimated body measurements", pc.estimated, "Proper Cloth's estimates from the sizes above")}</div>` : ""}`;
}

/* ---------- events ---------- */
function bind() {
  window.addEventListener("hashchange", route);
  $("#search").addEventListener("input", e => { state.q = e.target.value; renderCloset(); });
  $("#useFilter").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    state.use = b.dataset.use; $$("#useFilter button").forEach(x => x.classList.toggle("on", x === b)); renderCloset();
  });
  const addDlg = $("#addDialog"), form = $("#addForm");
  form.cat.innerHTML = `<option value="">Choose…</option>` + CATS.map((c, i) => `<option value="${i}">${c[0]}</option>`).join("");
  form.fam.innerHTML = Object.keys(SWATCH).map(k => `<option value="${k}">${k === "lightblue" ? "Light blue" : cap(k)}</option>`).join("");
  form.cat.addEventListener("change", () => {
    const c = CATS[form.cat.value]; if (!c) return;
    $$("input[name=occ]", form).forEach(x => x.checked = c[6].includes(x.value));
    const lea = ["shoes", "belt", "watch"].includes(c[3]);
    $(".leather-f", form).hidden = !lea; $(".suede-ck", form).hidden = !["shoes", "belt"].includes(c[3]);
    if (c[3] === "shoes" && c[4] === "boot") { form.rain.checked = form.snow.checked = true; }
  });
  $("#addPiece").addEventListener("click", () => { form.reset(); $("#addErr").textContent = ""; $(".leather-f", form).hidden = $(".suede-ck", form).hidden = true; addDlg.showModal(); });
  addDlg.addEventListener("click", e => { if (e.target === addDlg || e.target.closest("[data-close]")) addDlg.close(); });
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const c = CATS[form.cat.value], err = $("#addErr");
    const occ = $$("input[name=occ]:checked", form).map(x => x.value), sea = $$("input[name=sea]:checked", form).map(x => x.value);
    if (!c) return err.textContent = "Pick a category.";
    if (!form.name.value.trim()) return err.textContent = "Give it a name.";
    if (!occ.length) return err.textContent = "Pick at least one occasion.";
    if (!sea.length) return err.textContent = "Pick at least one season.";
    const fam = form.fam.value;
    const it = {id: `c${Date.now().toString(36)}`, custom: true, group: c[1], sub: c[2], brand: form.brand.value.trim(), name: form.name.value.trim(),
      color: form.color.value.trim() || (fam === "lightblue" ? "Light blue" : cap(fam)), colorFamily: fam, size: form.size.value.trim(),
      slot: c[3], formality: occ, seasons: SEASONS.filter(x => sea.includes(x)), warmth: c[5], ...(c[7] || {})};
    if (c[4]) it.kind = c[4];
    if (form.note.value.trim()) it.note = form.note.value.trim();
    if (form.pattern.checked) it.pattern = true;
    if (["burgundy","salmon","coral","gold"].includes(fam) && c[3] !== "bottom") it.accent = true;
    const wp = [form.rain.checked && "rain", form.snow.checked && "snow"].filter(Boolean);
    if (wp.length) it.weatherproof = wp; else delete it.weatherproof;
    if (["shoes", "belt", "watch"].includes(c[3]) && form.leather.value) { const [l, t] = form.leather.value.split("-"); it.leather = l; if (c[3] !== "watch") it.tone = +t; }
    if (form.suede.checked && ["shoes", "belt"].includes(c[3])) it.suede = true;
    const file = form.photo.files[0];
    it.photo = null;
    if (file) { try { it.photo = await shrinkPhoto(file); } catch (x) { return err.textContent = "Couldn't read that photo. Try a JPG or PNG."; } }
    if (ghToken) {
      const btn = $("[type=submit]", form); btn.disabled = true; btn.textContent = "Saving…"; setSync("saving");
      try { await syncAdd(it); setSync("saved"); }
      catch (x) {
        custom.push(it);
        if (!saveCustom()) { custom.pop(); btn.disabled = false; btn.textContent = "Add to wardrobe"; setSync("error", ghFailed(x)); return err.textContent = `${ghFailed(x)} And browser storage is full, so it couldn't be saved locally either.`; }
        setSync("error", ghFailed(x));
      }
      btn.disabled = false; btn.textContent = "Add to wardrobe";
    } else {
      custom.push(it);
      if (!saveCustom()) { custom.pop(); return err.textContent = "Browser storage is full. Try a smaller photo or none."; }
    }
    ITEMS.push(it); BY_ID[it.id] = it;
    addDlg.close(); state.group = "All"; renderCloset(); renderSync(); toast(`Added ${shortName(it)}`);
  });
  const ghDlg = $("#ghDialog");
  $("#syncStatus").addEventListener("click", async e => {
    const a = e.target.closest("[data-gh]")?.dataset.gh; if (!a) return;
    if (a === "connect") { $("#ghToken").value = ""; $("#ghErr").textContent = ""; ghDlg.showModal(); }
    if (a === "disconnect") { ghToken = null; try { localStorage.removeItem(GH_KEY); } catch (x) {} setSync(); toast("Disconnected. Changes will stay on this device."); }
    if (a === "retry") { setSync("saving"); try { const n = await pushPending(); setSync("saved"); toast(n ? `Synced ${n} change${n > 1 ? "s" : ""}` : "All synced"); } catch (x) { setSync("error", ghFailed(x)); } }
  });
  ghDlg.addEventListener("click", e => { if (e.target === ghDlg || e.target.closest("[data-close]")) ghDlg.close(); });
  $("#ghForm").addEventListener("submit", async e => {
    e.preventDefault();
    const tok = $("#ghToken").value.trim(), err = $("#ghErr"), btn = $("[type=submit]", e.target);
    if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(tok)) return err.textContent = "That doesn't look like a GitHub token. It should start with github_pat_.";
    const prev = ghToken; ghToken = tok; btn.disabled = true; btn.textContent = "Checking…";
    try {
      const repo = await ghApi("");
      if (repo.permissions && !repo.permissions.push) throw Object.assign(new Error("no push"), {status: 403});
      await ghApi(`contents/data/wardrobe.json?ref=${GH.branch}`);
      try { localStorage.setItem(GH_KEY, tok); } catch (x) {}
      ghDlg.close(); setSync("saving");
      const n = await pushPending().catch(x => { setSync("error", ghFailed(x)); return -1; });
      if (n >= 0) { setSync("saved"); toast(n ? `Connected. Synced ${n} change${n > 1 ? "s" : ""} to your site.` : "Connected. Changes now update your site."); }
    } catch (x) {
      ghToken = prev; err.textContent = x.status === 401 ? "GitHub didn't accept that token." : x.status === 403 || x.status === 404 ? "That token can't write to cculton/wardrobe. Give it Contents: Read and write on that repo." : "Couldn't reach GitHub. Try again.";
    }
    btn.disabled = false; btn.textContent = "Connect";
  });
  $("#exportChanges").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify({exported: new Date().toISOString(), added: custom, removed: Object.entries(pendingRm).filter(([, v]) => v).map(([id]) => ({id, name: BY_ID[id] ? title(BY_ID[id]) : id})), restored: Object.entries(pendingRm).filter(([, v]) => !v).map(([id]) => id)}, null, 1)], {type: "application/json"});
    const a = Object.assign(document.createElement("a"), {href: URL.createObjectURL(blob), download: "wardrobe-changes.json"});
    a.click(); URL.revokeObjectURL(a.href);
  });
  $("#groupChips").addEventListener("click", e => { const c = e.target.closest(".chip"); if (c) { state.group = c.dataset.g; renderCloset(); } });
  $("#closetGrid").addEventListener("click", e => { const c = e.target.closest(".card"); if (c) openItem(c.dataset.id); });

  const dlg = $("#itemDialog");
  dlg.addEventListener("click", e => {
    if (e.target === dlg || e.target.closest(".close-x")) return dlg.close();
    const rm = e.target.closest("[data-remove]");
    if (rm) {
      if (!rm.dataset.armed) { rm.dataset.armed = 1; rm.textContent = "Confirm remove"; setTimeout(() => { if (rm.isConnected) { delete rm.dataset.armed; rm.textContent = "Remove from wardrobe"; } }, 3000); return; }
      const id = rm.dataset.remove; dlg.close();
      toast(`Removed ${shortName(BY_ID[id])}`, "Undo", () => setRemoved(id, false));
      setRemoved(id, true);
      return;
    }
    const rs = e.target.closest("[data-restore]");
    if (rs) { const id = rs.dataset.restore; dlg.close(); toast(`Restored ${shortName(BY_ID[id])}`); setRemoved(id, false); return; }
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
    b.season = sea;
    if (sea === seasonNow() && state.wx?.avg != null) b.temp = clampT(state.wx.avg);
    else if (state.climate?.[sea]) b.temp = clampT(state.climate[sea].typical);
    else b.temp = clampT(b.temp);
    renderBuilder();
  });
  $("#occasion").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { state.build.occ = b.dataset.occ; renderBuilder(); } });
  $("#outfitName").addEventListener("input", e => state.build.name = e.target.value);
  $("#surprise").addEventListener("click", () => surprise(false));
  $("#surpriseAll").addEventListener("click", () => surprise(true));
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
    state.tempTouched = false; $("#locInput").blur(); loadWeather({q});
  });
  $("#locInput").addEventListener("change", () => $("#locForm").requestSubmit());
  $("#geoBtn").addEventListener("click", () => {
    if (!navigator.geolocation) return toast("Location isn't available in this browser");
    navigator.geolocation.getCurrentPosition(
      p => { state.tempTouched = false; loadWeather({q: "My location", name: "your location", lat: +p.coords.latitude.toFixed(3), lon: +p.coords.longitude.toFixed(3)}); },
      () => toast("Location permission was denied"), {timeout: 10000, maximumAge: 600000});
  });
  $("#clearOutfit").addEventListener("click", () => { state.build = {name:"", occ: state.build.occ, temp: state.build.temp, season: state.build.season, weather: state.build.weather, items:{}, editingId:null}; state.active = "top"; renderBuilder(); });
  $("#shareOutfit").addEventListener("click", () => copyLink(state.build));
  $("#saveOutfit").addEventListener("click", () => {
    const b = state.build;
    if (!Object.keys(b.items).length) return toast("Add some pieces first");
    const rec = {id: b.editingId || `o${Date.now().toString(36)}`, name: b.name.trim() || "Untitled outfit", occ: b.occ, temp: b.temp, season: b.season, weather: b.weather, items: JSON.parse(JSON.stringify(b.items)), updated: new Date().toISOString()};
    const i = outfits.findIndex(o => o.id === rec.id);
    if (i >= 0) outfits[i] = rec; else outfits.unshift(rec);
    b.editingId = rec.id; persist(); renderBuilder(); toast(i >= 0 ? "Outfit updated" : "Outfit saved");
  });

  $("#unitToggle").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; units = b.dataset.unit; try { localStorage.setItem(UNIT_KEY, units); } catch (x) {} renderFit(); });
  $("#fitBody").addEventListener("click", e => { const a = e.target.closest("[data-open]"); if (a) { e.preventDefault(); openItem(a.dataset.open); } });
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
      const add = data.filter(o => o && typeof o === "object" && o.items && typeof o.items === "object" && !Array.isArray(o.items) && !ids.has(o.id))
        .map(o => ({...o, id: String(o.id || `o${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`), name: String(o.name || "Untitled outfit"), occ: LEVEL[o.occ] !== undefined ? o.occ : "casual"}));
      outfits = [...add, ...outfits]; persist(); renderOutfits(); toast(`Imported ${add.length} outfit${add.length === 1 ? "" : "s"}`);
    } catch (err) { toast("That file isn't an outfits export"); }
    e.target.value = "";
  });
}

/* ---------- boot ---------- */
async function loadWardrobe() {
  if (ghToken) {
    try { return (await ghGetJSON("data/wardrobe.json")).data; }
    catch (e) { syncState = {s: "error", msg: ghFailed(e)}; }
  }
  return fetch(`data/wardrobe.json?t=${Date.now()}`, {cache: "no-store"}).then(r => r.json());
}
Promise.all([loadWardrobe(), fetch(`data/outfits.json?v=${VERSION}`).then(r => r.json()).catch(() => []),
    fetch(`data/measurements.json?t=${Date.now()}`, {cache: "no-store"}).then(r => r.json()).catch(() => null)])
  .then(([w, seed, meas]) => {
    MEAS = meas;
    const known = new Set(w.items.map(i => i.id));
    custom = custom.filter(c => c && c.id && c.slot && !known.has(c.id));
    ITEMS = [...w.items, ...custom]; ITEMS.forEach(i => BY_ID[i.id] = i);
    removed = new Set(w.items.filter(i => i.removed).map(i => i.id));
    for (const [id, val] of Object.entries(pendingRm)) { if (!BY_ID[id] || !!val === removed.has(id)) { delete pendingRm[id]; continue; } if (val) removed.add(id); else removed.delete(id); }
    savePending();
    outfits = loadOutfits(seed);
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
    if (changed) persist();
    bind(); route();
    loadWeather({...getLoc()});
  })
  .catch(() => { document.querySelector("main").innerHTML = `<p class="empty">Couldn't load wardrobe data.</p>`; });
})();
