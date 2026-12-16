/* Sync: keeps saved outfits, trips, workout kits and care edits the same on every device, through one JSON file
   (saves.json) in the owner's PRIVATE GitHub repo. Loaded before app.js, which supplies the hooks at the bottom.

   How it stays safe:
   - Every sync is a three-way merge of this device, the file on GitHub, and what both looked like last time (the "base").
     A change made on either side survives. If one device edits something the other deleted, the edit wins.
   - A missing, unreadable or unreachable file never deletes anything here.
   - Local data and the base are written together or not at all.
   - The access key stays in this browser (KEY below). It never goes into a backup, a link or a log. */
(root => {
const KEY = "wardrobe.sync.v1", BASE = "wardrobe.syncBase.v1", FILE = "saves.json", LISTS = ["outfits", "trips", "kits"];
const isObj = x => !!x && typeof x === "object" && !Array.isArray(x);
const stable = x => JSON.stringify(x, (k, v) => isObj(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : 1)) : v);
const same = (a, b) => stable(a) === stable(b);
const empty = () => ({outfits: [], trips: [], kits: [], careEdits: {}});

/* ---------- merge (no storage or network here, so it's easy to test) ---------- */
const hasIds = a => Array.isArray(a) && a.every(x => isObj(x) && x.id);
// base, local, remote. undefined means "not there".
function merge3(b, l, r) {
  if (same(l, r) || same(r, b)) return l;
  if (same(l, b)) return r;
  if (l === undefined) return r;   // deleted on one side, edited on the other: keep the edit
  if (r === undefined) return l;
  if (isObj(l) && isObj(r)) {
    const out = {}, B = isObj(b) ? b : {};
    for (const k of new Set([...Object.keys(r), ...Object.keys(l)])) { const v = merge3(B[k], l[k], r[k]); if (v !== undefined) out[k] = v; }
    return out;
  }
  if (hasIds(l) && hasIds(r) && (l.length || r.length)) return mergeList(hasIds(b) ? b : [], l, r, merge3);
  return l;
}
function mergeList(b, l, r, each) {
  const by = a => new Map(a.map(x => [x.id, x])), B = by(b), L = by(l), R = by(r), keep = [];
  for (const id of new Set([...l.filter(x => !R.has(x.id)).map(x => x.id), ...r.map(x => x.id)])) {   // new ones first, then the shared order
    const v = each(B.get(id), L.get(id), R.get(id)); if (v !== undefined) keep.push(v);
  }
  return keep;
}
// An outfit is one look, so two different edits aren't blended: the later one wins.
const whole = (b, l, r) => l && r && !same(l, r) && !same(l, b) && !same(r, b) ? ((r.updated || 0) > (l.updated || 0) ? r : l) : merge3(b, l, r);
function merge(b, l, r) {
  const care = {};
  for (const id of new Set([...Object.keys(r.careEdits), ...Object.keys(l.careEdits)])) { const v = whole(b.careEdits[id], l.careEdits[id], r.careEdits[id]); if (v !== undefined) care[id] = v; }
  return {outfits: mergeList(b.outfits, l.outfits, r.outfits, whole), trips: mergeList(b.trips, l.trips, r.trips, merge3), kits: mergeList(b.kits, l.kits, r.kits, merge3), careEdits: care};
}

/* ---------- GitHub ---------- */
const fail = (code, message) => Object.assign(new Error(message), {code});
const encode = s => { let out = ""; for (const b of new TextEncoder().encode(s)) out += String.fromCharCode(b); return btoa(out); };
const decode = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, "")), c => c.charCodeAt(0)));
async function api(cfg, path, opts = {}) {
  let r;
  try { r = await fetch(`https://api.github.com/repos/${cfg.repo}${path}`, {cache: "no-store", ...opts, headers: {Accept: "application/vnd.github+json", Authorization: `Bearer ${cfg.key}`}}); }
  catch (e) { throw fail("offline", "Can't reach GitHub right now. Your saves are safe here and will sync later."); }
  if (r.status === 401) throw fail("key", "GitHub didn't accept the access key. It may have expired or been deleted.");
  if (r.status === 403 || r.status === 429) {
    const limited = r.status === 429 || r.headers.get("x-ratelimit-remaining") === "0" || /rate limit/i.test(await r.text().catch(() => ""));
    throw limited ? fail("offline", "GitHub is busy. This will try again shortly.") : fail("key", "The access key can't change this repo. Give it Contents: Read and write.");
  }
  if (r.status >= 500) throw fail("offline", "GitHub is having trouble. This will try again shortly.");
  return r;
}
async function checkRepo(cfg) {
  const r = await api(cfg, "");
  if (r.status === 404) throw fail("key", `Can't open ${cfg.repo}. Check the name, and that the key was given access to that repo.`);
  if (!r.ok) throw fail("offline", "GitHub gave an unexpected answer. Try again in a minute.");
  if ((await r.json()).private !== true) throw fail("public", `${cfg.repo} is public, so anyone could read your saves. Make it private first.`);
}

/* ---------- engine ---------- */
let hooks = null, timer = 0, last = 0, status = {state: "off", message: ""};
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const config = () => { const c = read(KEY); return c && c.repo && c.key ? c : null; };
const setStatus = (state, message = "") => { status = {state, message, at: state === "ok" ? Date.now() : status.at}; hooks?.status(status); };
const exclusive = fn => navigator.locks ? navigator.locks.request("wardrobe-sync", fn) : fn();   // one tab at a time

async function pass(cfg) {
  for (let n = 0; n < 5; n++) {
    let base = read(BASE); if (base && base.repo !== cfg.repo) base = null;
    const res = await api(cfg, `/contents/${FILE}`);
    let sha = null, remote = null;
    if (res.status === 404) { await checkRepo(cfg); base = null; }   // a new or emptied repo: upload, never delete
    else if (!res.ok) throw fail("offline", "GitHub gave an unexpected answer. Your saves are safe here.");
    else {
      const f = await res.json(); sha = f.sha;
      // GitHub can briefly serve an older copy right after a save. Ignore those.
      if (base?.old?.some(o => o.sha === sha && Date.now() - o.t < 120000)) { await new Promise(r => setTimeout(r, 1500)); continue; }
      if (f.encoding !== "base64" || !f.content) throw fail("file", `${FILE} on GitHub is empty or too large to read. Nothing was changed.`);
      try { remote = hooks.clean(JSON.parse(decode(f.content))); } catch (e) { remote = null; }
      if (!remote) throw fail("file", `${FILE} on GitHub isn't readable. Nothing was changed. Restore an earlier version of it on GitHub.`);
    }
    if (config()?.key !== cfg.key) return;   // turned off meanwhile
    // No await between reading local data and writing the result, so nothing saved in between can be lost.
    const start = base ? base.data : remote ? hooks.firstBase() : empty(), local = hooks.read(start);
    const merged = remote ? merge(start, local, remote) : local;
    const old = (base?.old || []).filter(o => Date.now() - o.t < 120000 && o.sha !== sha);
    if (!hooks.write(same(merged, local) ? null : merged, {[BASE]: remote ? {repo: cfg.repo, data: remote, old} : null})) throw fail("storage", "This browser's storage is full or turned off.");
    if (remote && same(merged, remote)) return;
    const put = await api(cfg, `/contents/${FILE}`, {method: "PUT", body: JSON.stringify({message: "Update saves", content: encode(JSON.stringify({app: "wardrobe", backup: 1, ...merged}, null, 1)), ...(sha ? {sha} : {})})});
    if (put.status === 409 || put.status === 422) continue;   // another device saved first: merge again
    if (put.status === 404) throw fail("key", "The access key can't change this repo. Give it Contents: Read and write.");
    if (!put.ok) throw fail("offline", "GitHub gave an unexpected answer. Your saves are safe here.");
    if (config()?.key !== cfg.key) return;
    hooks.write(null, {[BASE]: {repo: cfg.repo, data: merged, old: sha ? [...old, {sha, t: Date.now()}] : old}});
    return;
  }
  throw fail("offline", "Another device is saving right now. This will try again shortly.");
}
async function run() {
  const cfg = config(); if (!cfg) return setStatus("off");
  clearTimeout(timer); timer = 0; last = Date.now(); setStatus("busy");
  try { await exclusive(() => pass(cfg)); setStatus(config() ? "ok" : "off"); }
  catch (e) { setStatus(e.code === "offline" ? "offline" : "error", e.code ? e.message : "Sync hit a problem. Your saves are safe here."); if (!e.code) console.error(e); }
  return status;
}
// After a save: wait a moment for more changes, then sync.
const queue = () => { if (!config()) return; clearTimeout(timer); timer = setTimeout(run, 2500); };
async function connect(repo, key) {
  repo = repo.trim().replace(/^https:\/\/github\.com\//, "").replace(/(\.git)?\/*$/, ""); key = key.trim();
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw fail("input", "Enter the repo as username/name.");
  if (!/^github_pat_\w+$/.test(key)) throw fail("input", "Use a fine-grained key (it starts with github_pat_), limited to this one repo.");
  await checkRepo({repo, key});
  const before = config(), base = read(BASE);   // replacing an expired key for the same repo keeps its sync history
  if (!hooks.write(null, {[KEY]: {repo, key}, ...(base?.repo === repo ? {} : {[BASE]: null})})) throw fail("storage", "This browser's storage is full or turned off.");
  const s = await run();
  if (s.state !== "ok") { if (before) hooks.write(null, {[KEY]: before}); else disconnect(); throw fail("sync", s.message); }
}
function disconnect() { clearTimeout(timer); timer = 0; hooks.write(null, {[KEY]: null, [BASE]: null}); setStatus("off"); }
function start(h) {
  hooks = h;
  const wake = () => { if (document.visibilityState === "visible") { if (Date.now() - last > 15000) run(); } else if (timer) run(); };
  document.addEventListener("visibilitychange", wake);
  window.addEventListener("online", () => config() && run());
  setInterval(() => { if (config() && status.state !== "error" && document.visibilityState === "visible" && Date.now() - last > 60000) run(); }, 15000);
  run();
}
root.WardrobeSync = {start, queue, run, connect, disconnect, config, merge, status: () => status};
})(typeof window !== "undefined" ? window : globalThis);
