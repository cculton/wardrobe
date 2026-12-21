#!/usr/bin/env node
// Opens the site in headless Chrome and checks that every page and the main workflows really work.
// The validator only checks data; this catches bugs in the site code (blank pages, broken buttons).
// Usage: node scripts/check_site.mjs        (Node 22+, Chrome or Chromium, no installs)
//        CHROME=/path/to/chrome node scripts/check_site.mjs
// Weather is faked, so it needs no network and gives the same answer every time.
import {createServer} from "node:http";
import {readFile, mkdtemp, rm} from "node:fs/promises";
import {existsSync} from "node:fs";
import {spawn} from "node:child_process";
import {fileURLToPath} from "node:url";
import {dirname, join, normalize, extname, sep} from "node:path";
import {tmpdir} from "node:os";

if (typeof WebSocket === "undefined") { console.error("check_site.mjs needs Node 22 or newer."); process.exit(2); }
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CHROME = [process.env.CHROME, "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find(p => p && existsSync(p));
if (!CHROME) { console.error("Chrome not found. Set CHROME=/path/to/chrome."); process.exit(2); }

/* ---------- local server ---------- */
const MIME = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg"};
// A stand-in for GitHub's API, so sync can be tested with two "devices" and no real account.
const gh = {reset() { Object.assign(this, {private: true, file: null, n: 0, key: "github_pat_test", down: false, writes: 0, stale: null}); }}; gh.reset();
async function fakeGitHub(req, res) {
  const path = req.url.slice("/__gh/repos/me/saves".length), send = (code, o) => res.writeHead(code, {"content-type": "application/json"}).end(JSON.stringify(o));
  if (gh.down) return send(503, {});
  if (req.headers.authorization !== `Bearer ${gh.key}`) return send(401, {});
  if (!req.url.startsWith("/__gh/repos/me/saves")) return send(404, {});
  if (!path) return send(200, {private: gh.private});
  if (req.method === "GET") { const f = gh.stale || gh.file; gh.stale = null; return f ? send(200, {encoding: "base64", ...f}) : send(404, {}); }
  let body = ""; for await (const c of req) body += c; const b = JSON.parse(body);
  if ((gh.file?.sha || undefined) !== b.sha) return send(409, {});
  gh.file = {sha: `s${++gh.n}`, content: b.content}; gh.writes++; send(200, {content: {sha: gh.file.sha}});
}
const server = createServer(async (req, res) => {
  if (req.url.startsWith("/__gh/")) return fakeGitHub(req, res);
  const path = normalize(join(ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname)));
  if (path !== ROOT && !path.startsWith(ROOT + sep) && path !== ROOT + sep) { res.writeHead(403).end(); return; }
  try { const f = path.endsWith(sep) ? join(path, "index.html") : path, body = await readFile(f); res.writeHead(200, {"content-type": MIME[extname(f)] || "application/octet-stream"}).end(body); }
  catch (e) { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const URL_ = `http://127.0.0.1:${server.address().port}/`;

/* ---------- Chrome over the DevTools protocol ---------- */
const profile = await mkdtemp(join(tmpdir(), "wardrobe-check-"));
const chrome = spawn(CHROME, ["--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], {stdio: ["ignore", "ignore", "pipe"]});
const wsUrl = await new Promise((ok, no) => {
  let s = ""; const t = setTimeout(() => no(new Error("Chrome didn't start:\n" + s)), 30000);
  chrome.stderr.on("data", d => { s += d; const m = s.match(/ws:\/\/\S+/); if (m) { clearTimeout(t); ok(m[0]); } });
});
const ws = new WebSocket(wsUrl);
await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
let seq = 0; const waiting = new Map(), listeners = new Map();
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.no(new Error(m.error.message)) : w.ok(m.result); }
  else listeners.get(m.sessionId)?.(m);
};
const send = (method, params = {}, sessionId) => new Promise((ok, no) => { const id = ++seq; waiting.set(id, {ok, no}); ws.send(JSON.stringify({id, method, params, sessionId})); });
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Fake Open-Meteo: 50°F clear today; winters top out in the 50s, summers in the 90s.
const FAKE_WEATHER = `(() => {
  const real = window.fetch, json = o => Promise.resolve(new Response(JSON.stringify(o), {status: 200}));
  const iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const days = Array.from({length: 16}, (_, n) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); });
  const fill = v => days.map(() => v), hours = v => days.flatMap(() => Array(24).fill(v));
  window.fetch = (u, o) => {
    u = String(u);
    if (u.startsWith("https://api.github.com/")) return real(location.origin + "/__gh/" + u.slice(23), o);
    if (!u.includes("open-meteo.com")) return real(u, o);
    if (u.includes("geocoding")) return json({results: [{name: "Raleigh", admin1: "North Carolina", country: "United States", country_code: "US", latitude: 35.78, longitude: -78.64}]});
    if (u.includes("archive")) {
      const hi = [52, 56, 64, 73, 80, 88, 91, 90, 84, 74, 63, 54], time = hi.flatMap((_, m) => [1, 10, 20].map(d => "2025-" + String(m + 1).padStart(2, "0") + "-" + String(d).padStart(2, "0")));
      const t = time.map(x => hi[+x.slice(5, 7) - 1]);
      return json({daily: {time, temperature_2m_max: t, temperature_2m_min: t.map(x => x - 20)}});
    }
    return json({utc_offset_seconds: 0,
      daily: {time: days, temperature_2m_max: fill(58), temperature_2m_min: fill(42), weather_code: fill(0), precipitation_probability_max: fill(0), sunrise: days.map(d => d + "T07:15"), sunset: days.map(d => d + "T17:05")},
      hourly: {time: days.flatMap(d => Array.from({length: 24}, (_, h) => d + "T" + String(h).padStart(2, "0") + ":00")), temperature_2m: hours(50), apparent_temperature: hours(50), precipitation_probability: hours(0), precipitation: hours(0), weather_code: hours(0), wind_speed_10m: hours(3), cloud_cover: hours(10)}});
  };
})();`;

// A fresh browser (empty storage) on the given page.
async function open(hash = "", {width = 1280, init = ""} = {}) {
  const {browserContextId} = await send("Target.createBrowserContext");
  const {targetId} = await send("Target.createTarget", {url: "about:blank", browserContextId});
  const {sessionId} = await send("Target.attachToTarget", {targetId, flatten: true});
  const cmd = (m, p) => send(m, p, sessionId), errors = [];
  listeners.set(sessionId, m => { if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); });
  await cmd("Runtime.enable"); await cmd("Page.enable"); await cmd("Network.enable");
  await cmd("Network.setBlockedURLs", {urls: ["*fonts.googleapis.com*", "*fonts.gstatic.com*", "*raw.githubusercontent.com*"]});
  await cmd("Emulation.setDeviceMetricsOverride", {width, height: 850, deviceScaleFactor: 1, mobile: width < 700});
  await cmd("Page.addScriptToEvaluateOnNewDocument", {source: FAKE_WEATHER + init});
  const run = async (fn, ...args) => {
    const r = await cmd("Runtime.evaluate", {expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true, userGesture: true});
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const until = async (fn, ...args) => { for (let n = 0; n < 60; n++) { if (await run(fn, ...args).catch(() => false)) return true; await sleep(100); } return false; };
  const p = {run, until, errors,
    click: s => run(s => { const e = document.querySelector(s); if (!e) throw new Error("No " + s); e.click(); }, s),
    text: s => run(s => document.querySelector(s)?.innerText ?? "", s),
    count: s => run(s => document.querySelectorAll(s).length, s),
    type: (s, v) => run((s, v) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event("input", {bubbles: true})); }, s, v),
    go: async h => { await run(h => { location.hash = h; }, h); await sleep(150); },
    reload: async () => { await cmd("Page.reload"); await sleep(300); await ready(); },
    close: () => send("Target.disposeBrowserContext", {browserContextId})};
  const ready = async () => { if (!await until(() => document.readyState === "complete" && !!document.querySelector(".tabs .on"))) throw new Error("The site didn't start"); await sleep(250); };
  await cmd("Page.navigate", {url: URL_ + hash}); await ready();
  return p;
}

/* ---------- checks ---------- */
let failed = 0, passed = 0;
const is = (ok, what, got) => { if (ok) passed++; else { failed++; console.log(`  FAIL  ${what}${got !== undefined ? ` (got ${JSON.stringify(got)})` : ""}`); } };
async function check(name, fn) {
  const before = failed;
  try { await fn(); } catch (e) { failed++; console.log(`  FAIL  ${name}: ${e.message}`); }
  console.log(`${failed === before ? "ok  " : "FAIL"}  ${name}`);
}

// What each page must show once it has loaded.
const PAGES = {closet: "#closetGrid .card, #closetGrid .cat", build: "#slots .slot", active: "#awResult .aw-card", pack: "#pkActs button", outfits: "#outfitGrid .ocard", laundry: "#laundryBody .load", fit: "#size-footwear", insights: "#insLineup > *", backup: "#backupSave"};
const packPlan = p => p.run(() => ({acts: document.querySelectorAll("#pkActs button").length, groups: ["pkDress", "pkTravel", "pkBag", "pkLaundry"].map(id => document.querySelectorAll(`#${id} button`).length)}));

for (const width of [390, 1280]) await check(`Every page loads at ${width}px`, async () => {
  const p = await open("", {width});
  for (const [tab, sel] of Object.entries(PAGES)) {
    await p.click(tab === "outfits" ? '#view-build .subnav [href="#outfits"]' : `[data-tab=${tab}]`);
    if (tab === "closet") await p.go("#closet");
    is(await p.until((t, s) => !document.querySelector(`#view-${t}`).hidden && [...document.querySelectorAll(s)].some(e => e.getClientRects().length), tab, sel), `${tab} shows its content`);
    is(await p.run(() => document.querySelectorAll(".tabs .on").length === 1), `${tab} highlights one tab`);
    is(await p.run(() => document.documentElement.scrollWidth <= window.innerWidth), `${tab} fits the screen width`);
  }
  is(!p.errors.length, "no script errors", p.errors);
  await p.close();
});

await check("Pack includes activewear in the picker, bag links, checklist and AI prompt", async () => {
  const p = await open("#pack"), items = () => p.run(() => JSON.parse(localStorage.getItem("wardrobe.trips.v1"))[0].items);
  const text = () => p.run(() => document.querySelector("#pkText").value);
  is((await text()).includes("data/activewear.json") && /only if my activities/.test(await text()), "the prompt links the activewear and makes it conditional");
  await p.click('#pkActs [data-v="workout"]'); is(/a kit for each workout/.test(await text()), "choosing workouts asks for kits");
  await p.click('#pkSteps [data-step="bag"]');
  is(await p.count('#bagGrid .card[data-id="a012"]') === 1 && await p.count('#bagGrid .card[data-id="067"]') === 1, "All lists gear, and shared pieces once");
  await p.click('#bagChips [data-g="Activewear"]');
  is(await p.count('#bagGrid .card[data-id="118"]') === 1 && await p.count('#bagGrid .card[data-id="067"]') === 1 && await p.count('#bagGrid .card[data-id="048"]') === 0, "the Activewear chip shows gear and shared pieces only");
  is(await p.count('#bagGrid .card[data-id="a011"]') === 0, "removed gear isn't offered");
  is(await p.run(() => { const x = [...document.querySelectorAll("#bagGrid .card")].map(c => c.dataset.id); return x.indexOf("a036") < x.indexOf("a012") && x.indexOf("a012") < x.indexOf("118"); }), "gear runs head to toe");
  await p.click('#bagGrid .card[data-id="a012"]'); is((await items()).a012 === "bag" && /Training tee/.test(await p.text("#bagList")), "gear goes in the bag", await items());
  await p.click('#bagList [data-id="a012"] [data-open]'); is(/Training tee/.test(await p.text("#itemDialog")), "gear details open from the bag");
  await p.run(() => document.querySelector("#itemDialog").close());
  await p.go("#pack?n=Run%20trip&bag=048,a012,A033,a999&wear=a017"); const got = await items();
  is(got["048"] === "bag" && got.a012 === "bag" && got.a033 === "bag" && got.a017 === "wear" && !got.a999, "a bag link loads closet and gear ids", got);
  await p.click('#pkSteps [data-step="check"]'); is(await p.count("#ckList .ck-row") === 4, "all four pieces are on the checklist", await p.count("#ckList .ck-row"));
  await p.click('#ckList input[data-k="a012"]'); await p.reload(); is(/1 of 4/.test(await p.text("#ckCount")) || (await p.run(() => JSON.parse(localStorage.getItem("wardrobe.trips.v1"))[0].packed.a012)) === true, "ticks on gear are remembered");
  is(!p.errors.length, "no errors", p.errors); await p.close();
});
await check("Pack's Plan step works, before and after visiting Active", async () => {
  const p = await open("#pack");
  for (const when of ["first visit", "after Active"]) {
    const g = await packPlan(p);
    is(g.acts === 13, `${when}: 13 activities`, g.acts);
    is(g.groups.every(n => n >= 2), `${when}: dress, travel, luggage and laundry choices`, g.groups);
    if (when === "first visit") { await p.go("#active"); await p.until(() => !!document.querySelector("#awResult .aw-card")); await p.go("#pack"); }
  }
  await p.click("#pkActs button"); await p.run(() => { const d = document.querySelector("#pkDest"); d.value = "Denver, CO"; d.dispatchEvent(new Event("input", {bubbles: true})); d.dispatchEvent(new Event("change", {bubbles: true})); });
  is((await p.run(() => document.querySelector("#pkText").value)).includes("Denver"), "the prompt includes the destination");
  is(!p.errors.length, "no script errors", p.errors);
  await p.close();
});

// Opens the builder, picks #048 (olive chinos) by hand.
const pickChinos = async (mode, hash = "#build") => {
  const p = await open(hash, {init: `try { localStorage.setItem("wardrobe.mode.v1", "${mode}"); } catch (e) {}`});
  await p.click('#slots [data-slot="bottom"]'); await p.click('#pickerGrid [data-id="048"]');
  return p;
};
await check("Surprise me keeps the pieces you picked", async () => {
  for (const [mode, btn] of [["open", "#surpriseAll"], ["guided", "#surprise"]]) {
    const p = await pickChinos(mode); let kept = 0; const N = 12;
    for (let n = 0; n < N; n++) { await p.click(btn); if (await p.run(() => !!document.querySelector('#slots [data-slot="bottom"] img[src*="048"]'))) kept++; }
    is(kept === N, `${mode} mode keeps the chinos every time`, kept);
    is(await p.run(() => !!document.querySelector('#slots [data-slot="top"].filled') && !!document.querySelector('#slots [data-slot="shoes"].filled')), `${mode} mode fills in the rest`);
    is(!p.errors.length, "no script errors", p.errors);
    await p.close();
  }
});

await check("Share links keep their own temperature and weather", async () => {
  const guided = 'try { localStorage.setItem("wardrobe.mode.v1", "guided"); } catch (e) {}';
  const cond = p => p.run(() => [document.querySelector("#tempRange").value, document.querySelector("#weather .on")?.dataset.wx, document.querySelector("#season .on")?.dataset.season].join(" "));
  const cases = [["#build?o=casual&s=summer&t=88&w=clear&i=top.028,bottom.048", "88 clear summer"], ["#build?o=casual&s=winter&t=40&w=rain&i=top.028,bottom.048", "40 rain winter"],
    ["#build?o=casual&s=summer&t=100&w=clear&i=top.028,bottom.048", "100 clear summer"], ["#build?o=casual&s=fall&t=20&w=snow&i=top.028,bottom.048", "20 snow fall"]];
  for (const [hash, want] of cases) {
    let p = await open("#build", {init: guided}); await sleep(400); await p.go(hash);
    let got = await cond(p); is(got === want, `site already open: ${want}`, got); await p.close();
    p = await open(hash, {init: guided}); await sleep(600);
    got = await cond(p); is(got === want, `fresh page: ${want}`, got);
    await p.click('#season [data-season="winter"]'); await p.click('#season [data-season="spring"]');
    is(+(await cond(p)).split(" ")[0] <= 90, "changing the season goes back to local temperatures", await cond(p));
    await p.close();
  }
});

await check("A failed save never claims it worked", async () => {
  const full = `Storage.prototype.setItem = function () { throw new DOMException("full", "QuotaExceededError"); };`;
  const toast = p => p.text("#toast"), bad = async (p, what) => is(/^Not saved/.test(await toast(p)), what, await toast(p));
  const p = await open("#build?o=work&s=fall&t=60&w=clear&i=top.028,bottom.048,shoes.002", {init: full});
  await p.click("#saveOutfit"); await bad(p, "saving an outfit");
  is(await p.text("#saveOutfit") === "Save outfit", "the outfit still shows as unsaved", await p.text("#saveOutfit"));
  await p.go("#outfits"); const n = await p.count("#outfitGrid .ocard");
  await p.click('#outfitGrid [data-act="del"]'); await p.click('#outfitGrid [data-act="del"]'); await bad(p, "deleting an outfit");
  is(await p.count("#outfitGrid .ocard") === n, "the outfit is still listed");
  await p.go("#pack?n=Trip&bag=048,028"); await bad(p, "opening a bag link");
  await p.click("#bagClear"); await bad(p, "emptying a bag");
  await p.go("#laundry"); await p.click("#laundryBody .lrow"); await p.click("[data-care-edit]");
  await p.run(() => { const f = document.querySelector("[data-care-form]"); f.elements.note.value = "test"; f.requestSubmit(); }); await bad(p, "saving a care edit");
  await p.run(() => document.querySelector("#itemDialog").close());
  await p.go("#active"); await p.until(() => !!document.querySelector("#awSave")); await p.click("#awSave"); await bad(p, "saving a kit");
  await p.click('#awTabs [data-aw="kits"]'); is(await p.count("#awKits .ocard") === 0, "the kit isn't listed as saved");
  is(!p.errors.length, "no script errors", p.errors);
  await p.close();
  const ok = await open("#build?o=work&s=fall&t=60&w=clear&i=top.028,bottom.048,shoes.002");
  await ok.click("#saveOutfit"); is(await toast(ok) === "Outfit saved", "a real save still says so", await toast(ok));
  await ok.reload(); await ok.go("#outfits"); is(await ok.count("#outfitGrid .ocard") === n + 1, "and survives a refresh");
  await ok.close();
});

await check("Closet search finds ids and words in any order", async () => {
  const p = await open("#closet"), ids = () => p.run(() => [...document.querySelectorAll("#closetGrid .card")].map(c => c.dataset.id));
  for (const q of ["048", "#048", "#48"]) { await p.type("#search", q); const got = await ids(); is(got.join() === "048", `"${q}" finds only #048`, got); }
  for (const q of ["olive 770", "770 olive", "olive chinos"]) { await p.type("#search", q); const got = await ids(); is(got.includes("048"), `"${q}" finds #048`, got); }
  await p.type("#search", "zzz"); is(await p.count("#closetGrid .card") === 0, "nonsense finds nothing");
  await p.close();
});

await check("Closet counts real pieces only", async () => {
  const p = await open("#closet");
  const want = await p.run(async () => { const w = await (await fetch("data/wardrobe.json")).json(); return w.items.filter(i => !i.removed && !i.activeOnly && i.group !== "Care").length; });
  is((await p.text("#stats")).startsWith(`${want} pieces`), `says ${want} pieces`, await p.text("#stats"));
  await p.close();
});

await check("An outfit without a shirt isn't called clean", async () => {
  const p = await open("#build?i=jacket.078,shoes.001"), t = await p.text("#checks");
  is(/Add a shirt/.test(t) && !/Clean/.test(t), "a suit and shoes asks for a shirt", t);
  await p.go("#build?i=jacket.078,top.028,shoes.001"); is(!/for a full check/.test(await p.text("#checks")), "with a shirt, nothing is missing");
  await p.close();
});

await check("Workout-only pieces stay out of regular outfits", async () => {
  const p = await open("#build?i=socks.118,top.028,shoes.028");
  is(await p.count("#slots .slot.filled") === 1, "a link can't add running socks, or a shirt as shoes", await p.text("#slots"));
  await p.go("#laundry"); await p.click('#laundryBody .lrow[data-id="118"]');
  is(await p.count("#itemDialog [data-build]") === 0, "no Build button on running socks");
  await p.close();
});

await check("Running shoes are ranked by what they're for", async () => {
  const p = await open("#active");
  const top = await p.run(() => { const c = window.WardrobeActive, shoe = (name, use) => ({id: name, name, type: "run-shoes", activities: ["run"], ...(use ? {use} : {})});
    const items = [shoe("speed", ["speed"]), shoe("any"), shoe("easy", ["easy"])], best = (l, effort) => c.options({types: ["run-shoes"]}, l, null, {activity: "run", effort, miles: 5}).map(i => i.name).join();
    return [best(items, "easy"), best(items, "workout")]; });
  is(top[0] === "easy,any,speed", "easy run: easy shoe, then all-purpose, then speed shoe", top[0]);
  is(top[1].startsWith("speed,any"), "workout: speed shoe first", top[1]);
  await p.close();
});

await check("Backup moves everything to another device", async () => {
  // Catch the download instead of saving a file.
  const grab = `URL.createObjectURL = b => { window.__blob = b; return "#outfits"; };`;
  const backup = async p => { await p.go("#backup"); await p.click("#backupSave"); return p.run(() => window.__blob.text()); };
  const restore = async (p, text, pick) => {
    await p.go("#backup");
    await p.run(t => { const dt = new DataTransfer(); dt.items.add(new File([t], "b.json", {type: "application/json"})); const i = document.querySelector("#backupLoad"); i.files = dt.files; i.dispatchEvent(new Event("change", {bubbles: true})); }, text);
    await sleep(200);
    if (pick === undefined) return;
    await p.click(`[data-restore-go="${pick}"]`); await sleep(500); await p.until(() => !!document.querySelector(".tabs .on")); await sleep(250);
  };
  const saved = p => p.run(() => { const g = k => JSON.parse(localStorage.getItem(k) || "null"); return {outfits: g("wardrobe.outfits.v1") || [], trips: g("wardrobe.trips.v1") || [], kits: g("wardrobe.kits.v1") || [], care: g("wardrobe.careEdits.v1") || {}, units: localStorage.getItem("wardrobe.units.v1")}; });

  const a = await open("#build?n=Office&o=work&s=fall&t=60&w=clear&i=top.028,bottom.048,shoes.002", {init: grab});
  await a.click("#saveOutfit");
  await a.go("#pack?n=LA&d=Los%20Angeles&bag=048,028&wear=002&x=Charger"); await a.click('#pkSteps [data-step="check"]'); await a.click("#ckList input");
  await a.go("#laundry"); await a.click("#laundryBody .lrow"); await a.click("[data-care-edit]");
  await a.run(() => { const f = document.querySelector("[data-care-form]"); f.elements.wash.value = "hand"; f.elements.note.value = "test"; f.requestSubmit(); }); await a.run(() => document.querySelector("#itemDialog").close());
  await a.go("#active"); await a.until(() => !!document.querySelector("#awSave")); await a.click("#awSave");
  await a.go("#fit"); await a.click('#unitToggle [data-unit="cm"]');
  const file = await backup(a), from = await saved(a);

  const b = await open("#outfits", {init: grab, width: 390});
  await restore(b, file, "mine");
  is(await b.text("#toast") === "Backup restored", "says it's restored", await b.text("#toast"));
  let got = await saved(b);
  is(got.outfits.some(o => o.name === "Office"), "outfits came over");
  const trip = got.trips.find(t => t.name === "LA");
  is(got.trips.length === 1 && trip?.items["002"] === "wear" && trip.extras[0]?.text === "Charger" && Object.keys(trip.packed).length === 1, "the trip came over with its bag, extras and ticks", got.trips);
  is(got.kits.length === 1 && Object.keys(got.care).length === 1 && got.units === "cm", "kits, care edits and settings came over", got);
  await restore(b, file); is(/already here/.test(await b.text("#toast")), "the same file again changes nothing", await b.text("#toast"));

  // The same outfit edited on one device: the choice decides which version stays.
  const newer = JSON.parse(file); newer.outfits.find(o => o.name === "Office").name = "Office v2";
  await restore(b, JSON.stringify(newer), "mine"); got = await saved(b); is(got.outfits.some(o => o.name === "Office") && !got.outfits.some(o => o.name === "Office v2"), "keep this device's version");
  await restore(b, JSON.stringify(newer), "file"); got = await saved(b); is(got.outfits.some(o => o.name === "Office v2") && got.outfits.length === from.outfits.length, "use the backup's version, without a duplicate");

  // Old outfit-only exports still load; other files are refused; a failed write changes nothing.
  await restore(b, JSON.stringify([{id: "old1", name: "Old export", occ: "casual", items: {top: "028"}}]), "mine"); is((await saved(b)).outfits.some(o => o.name === "Old export"), "an old outfits export loads");
  await restore(b, '{"hello": 1}'); is(/isn't a wardrobe backup/.test(await b.text("#toast")), "other files are refused");
  const before = JSON.stringify(await saved(b));
  newer.outfits[0].name = "Half written"; newer.kits[0].name = "Half written";
  await b.run(() => { const real = Storage.prototype.setItem; let n = 0; Storage.prototype.setItem = function (k, v) { if (++n === 2) throw new Error("full"); return real.call(this, k, v); }; });
  await restore(b, JSON.stringify(newer), "file");
  is(/^Not restored/.test(await b.text("#toast")) && JSON.stringify(await saved(b)) === before, "a failed restore puts everything back", await b.text("#toast"));
  for (const [tab, sel] of Object.entries(PAGES)) { if (tab === "pack") continue; await b.go(`#${tab}`); is(await b.until(s => [...document.querySelectorAll(s)].some(e => e.getClientRects().length), sel), `${tab} still works with restored data`); }
  is(!a.errors.length && !b.errors.length, "no script errors", [...a.errors, ...b.errors]);
  await a.close(); await b.close();
});

await check("Phone navigation and closet categories", async () => {
  const p = await open("", {width: 390}), vis = s => p.run(s => !!document.querySelector(s)?.getClientRects().length, s);
  is(await p.count("#closetGrid .cat") === 12 && await p.count("#closetGrid .card") === 0, "opens on 12 category tiles");
  is(await p.run(() => document.documentElement.scrollHeight < 2000), "without a long scroll");
  is(await p.run(() => { const r = document.querySelector(".tabs").getBoundingClientRect(); return Math.round(r.bottom) === innerHeight && [...document.querySelectorAll(".tabs a, .tabs button")].every(b => b.getBoundingClientRect().height >= 44); }), "the bar sits at the bottom with 44px targets");
  await p.run(() => scrollTo(0, 300)); await sleep(100);
  await p.click('.cat[href="#closet?c=pants"]'); await sleep(200);
  is(await p.text(".group-title h2") === "Pants" && await p.run(() => scrollY === 0), "a tile opens its category at the top");
  await p.run(() => history.back()); await sleep(300);
  is(await p.count("#closetGrid .cat") === 12 && await p.run(() => Math.abs(scrollY - 300) < 5), "Back returns to the same spot", await p.run(() => scrollY));
  await p.type("#search", "navy"); is(await p.count("#closetGrid .card") > 5, "searching from the tiles shows pieces");
  await p.type("#search", ""); is(await p.count("#closetGrid .cat") === 12, "clearing brings the tiles back");
  await p.go("#closet?c=belts"); await p.type("#search", "polo"); is(/other categories/.test(await p.text("#closetGrid")), "offers matches in other categories");
  await p.type("#search", "zzz"); await p.click("[data-clear]"); is(await p.count("#closetGrid .card") > 0, "clear resets the search");
  is(!await vis("#filters"), "filters start folded"); await p.click("#filterBtn"); is(await vis("#filters"), "and open on tap");
  await p.click("#moreBtn"); is(await vis("#moreMenu"), "More opens"); await p.click('#moreMenu [data-tab="laundry"]'); await sleep(200);
  is(!await vis("#moreMenu") && await vis("#view-laundry"), "and goes to Laundry");
  is(!p.errors.length, "no script errors", p.errors); await p.close();
});

await check("Build moves from suggest to complete to save", async () => {
  const p = await open("#build", {width: 390}), vis = s => p.run(s => !!document.querySelector(s)?.getClientRects().length, s);
  const main = () => p.run(() => [...document.querySelectorAll(".board-actions .primary")].filter(b => b.getClientRects().length).map(b => b.innerText).join());
  is(await p.count("#slots .core .slot") === 3 && await p.text("#slots .slot-adds .chip") === "+ Hat", "three main tiles, with Hat first");
  is(await main() === "Suggest an outfit", "empty: suggest", await main()); is(!await vis("#copyMockup"), "no AI prompt button yet");
  is(await p.run(() => document.querySelector(".picker").inert), "the closed picker can't be reached by keyboard");
  await p.click('#slots [data-slot="bottom"] .s-main'); is(await p.run(() => !document.querySelector(".picker").inert && document.querySelector(".picker").contains(document.activeElement)), "opening it moves focus in");
  await p.run(() => document.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape"}))); is(await p.run(() => !document.querySelector(".picker").classList.contains("open") && !!document.activeElement.closest('[data-slot="bottom"]')), "Escape closes it and focus returns");
  await p.click('#slots [data-slot="bottom"]'); await p.type("#pickerSearch", "olive 770"); is(await p.count("#pickerGrid .card") === 1, "slot search works"); await p.click('#pickerGrid [data-id="048"]');
  is(await main() === "Complete outfit", "started: complete", await main());
  await p.click("#completeOutfit"); is(await main() === "Save outfit" && await p.run(() => !!document.querySelector('#slots [data-slot="bottom"] img[src*="048"]')), "complete keeps the chinos, then offers Save", await main());
  is(await vis("#copyMockup") && await vis("#tryAnother"), "AI prompt and Try another appear");
  await p.click("#tryAnother"); is(await p.run(() => !!document.querySelector('#slots [data-slot="bottom"] img[src*="048"]')), "Try another keeps the chinos");
  await p.click("#saveOutfit"); is(await main() === "Update outfit", "saved: update", await main());
  await p.close();
  const q = await open("#build?i=bottom.048,top.028"); await q.click("#completeOutfit");
  is(await q.run(() => ["048", "028"].every(id => document.querySelector(`#slots img[src*="${id}"]`))), "completing an opened link keeps its pieces"); await q.close();
});

await check("Laundry loads and Fit shortcuts", async () => {
  const p = await open("#laundry", {width: 390}), openLoads = () => p.count("#laundryBody .load[open]");
  is(await openLoads() === 0 && await p.run(() => document.documentElement.scrollHeight < 2200), "loads start folded");
  await p.type("#laundrySearch", "#048"); is(await p.count("#laundryBody .lrow") === 1 && await openLoads() === 1, "search opens the right load");
  await p.type("#laundrySearch", ""); is(await openLoads() === 0, "clearing folds them again");
  await p.go("#fit"); await p.click('[data-jump="size-footwear"]'); await sleep(200);
  is(await p.run(() => { const r = document.querySelector("#size-footwear").getBoundingClientRect(); return r.top >= 0 && r.top < 200; }), "Shoes jumps to shoe sizes");
  await p.click('[data-jump="fit-proper"]'); await sleep(200); is(await p.run(() => document.querySelector("#fit-proper").open), "a reference section opens when you jump to it");
  is(!p.errors.length, "no script errors", p.errors); await p.close();
});

await check("Workout kits have an AI image prompt", async () => {
  const grab = `Object.defineProperty(navigator, "clipboard", {value: {writeText: async t => { window.__copied = t; }}});`;
  const p = await open("#active", {width: 390, init: grab}), copied = () => p.run(() => window.__copied || "");
  await p.until(() => !!document.querySelector("#awPrompt")); await p.click("#awPrompt"); await sleep(100);
  const t = await copied(), gear = await p.run(() => [...document.querySelectorAll("#awResult [data-slot] img")].map(i => i.getAttribute("src")));
  is(gear.length > 3 && gear.every(g => t.includes(g)), "lists every piece in the kit with its photo link", gear);
  is((t.match(/\[ID /g) || []).length === gear.length && !/undefined|null|NaN/.test(t), "and nothing else", t);
  is(/Reference-Photo-Face/.test(t) && /Activity: Run/.test(t), "uses the reference photos and the workout");
  await p.click("#awSave"); await p.run(() => { window.__copied = ""; }); await p.click('#awTabs [data-aw="kits"]'); await p.click("[data-kit-prompt]"); await sleep(100);
  is(await copied() === t, "a saved kit copies the same prompt");
  is(await p.run(() => document.documentElement.scrollWidth <= innerWidth), "fits the phone");
  await p.close();
  const b = await open("#build?n=Office&o=work&s=fall&t=60&w=clear&i=top.028,bottom.048,shoes.002", {init: grab}); await b.click("#copyMockup"); await sleep(100);
  const o = await b.run(() => window.__copied); is(/fashion mockup/.test(o) && /little or no break/.test(o) && (o.match(/\[ID /g) || []).length === 3, "the outfit prompt still works", o); await b.close();
});

await check("Gear is laid out like the Closet", async () => {
  const vis = (p, s) => p.run(s => !!document.querySelector(s)?.getClientRects().length, s);
  const d = await open("#active?gear");
  const total = await d.count("#awGear .card"), links = await d.run(() => [...document.querySelectorAll("#awNav a")].map(a => [a.firstChild.data, +a.querySelector("span").textContent]));
  is(await vis(d, "#awNav") && links[0][1] === total && links.slice(1).reduce((n, l) => n + l[1], 0) === total, "desktop has a sidebar whose counts add up", links);
  is(!await vis(d, "[aria-controls=awFilters]") && await vis(d, "#awFilter"), "desktop shows the filters without a Filters button");
  const box = s => d.run(s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left, r.width].map(Math.round).join(); }, s);
  const gear = await box("#awNav"); await d.go("#closet"); is(gear === await box("#groupNav"), "the sidebar sits where the Closet's does", gear);
  await d.go("#active?gear"); await d.click('#awNav a[href="#active?gear&c=carry-tech"]'); await sleep(200);
  is(await d.text("#awGear .group-title h2") === "Carry & tech" && await d.count("#awGear .group-block") === 1, "a sidebar link shows one category");
  await d.run(() => { const s = document.querySelector("#awSort"); s.value = "brand"; s.dispatchEvent(new Event("change", {bubbles: true})); });
  await d.go("#closet"); is(await d.run(() => document.querySelector("#sortBy").value) === "brand", "sorting carries over to the Closet");
  is(!d.errors.length, "no script errors", d.errors); await d.close();

  const p = await open("#active", {width: 390}); await p.click('#awTabs [data-aw="gear"]');
  is(await p.count("#awGear .cat") > 4 && await p.count("#awGear .card") === 0 && !await vis(p, "#awFilters"), "phones start on photo tiles with filters folded");
  await p.click('#awGear .cat[href$="c=tops"]'); await sleep(200); is(await p.text("#awGear .group-title h2") === "Tops", "a tile opens its category");
  await p.run(() => history.back()); await sleep(300); is(await p.count("#awGear .cat") > 4, "Back returns to the tiles");
  await p.type("#awSearch", "#a009"); is(await p.count("#awGear .card") === 1, "search finds an id");
  await p.type("#awSearch", "running shoes"); is(await p.count("#awGear .card") >= 2, "and a type of gear");
  await p.type("#awSearch", "zzz"); await p.click("#awGear [data-clear]"); is(await p.count("#awGear .cat") > 4, "clear brings the tiles back");
  await p.click("#awFilter [data-awact=bike]"); is(await vis(p, "#awFilterOn"), "a filter shows its dot");
  await p.run(() => history.back()); await sleep(400); is(await vis(p, "#awAsk"), "Back again returns to What to wear");
  is(await p.run(() => document.documentElement.scrollWidth <= innerWidth) && !p.errors.length, "fits the phone, no errors", p.errors); await p.close();
});

await check("What to wear puts the outfit first", async () => {
  const cold = FAKE_WEATHER.replace("temperature_2m: hours(50), apparent_temperature: hours(50)", "temperature_2m: hours(32), apparent_temperature: hours(27)");
  const ask = async width => { const p = await open("#active", {width, init: cold}); await p.until(() => !!document.querySelector(".aw-card"));
    await p.type("#awText", "8 mile run tomorrow at 6:30am"); await p.click("#awAsk .btn"); await p.until(() => /8 mi run/.test(document.querySelector("#awSum h2")?.innerText) && !!document.querySelector(".aw-card")); return p; };
  const p = await ask(390), cards = await p.run(() => [...document.querySelectorAll(".aw-card")].map(c => [c.querySelector("img") ? 1 : 0, c.getBoundingClientRect().bottom]));
  is(cards.length >= 5 && cards.every(c => c[0]), "only pieces you own get a card", cards);
  is(Math.max(...cards.map(c => c[1])) < 760, "the whole outfit fits one phone screen", cards);
  is(/Beanie/.test(await p.text("#awResult")) && await p.count(".aw-miss") >= 2, "missing gear is one line");
  is(await p.count('.aw-card[data-slot="Watch"], .aw-card[data-slot="Carry"]') === 0 && await p.count(".aw-pill") >= 2, "watch and belt sit in the compact row");
  const vis = s => p.run(s => !!document.querySelector(s)?.getClientRects().length, s);
  is(!await vis("#awPlan") && !await vis("#awStats"), "settings start folded"); await p.click("#awAdjust"); is(await vis("#awPlan") && await vis("#awLoc"), "Adjust opens them");
  await p.click("#awEffort [data-effort=workout]"); await p.until(() => !!document.querySelector(".aw-card")); is(await vis("#awPlan"), "and they stay open while you change things");
  await p.click('.aw-card[data-slot="Top"]'); await p.click('#itemDialog [data-swap="none"]'); is(await p.count('.aw-card[data-slot="Top"]') === 0 && await p.count('[data-restore="Top"]') === 1, "leaving a piece off works");
  await p.click('[data-restore="Top"]'); is(await p.count('.aw-card[data-slot="Top"]') === 1, "and putting it back");
  is(!p.errors.length, "no script errors", p.errors); await p.close();
  const d = await ask(1440); is(await d.run(() => new Set([...document.querySelectorAll(".aw-card")].map(c => Math.round(c.getBoundingClientRect().top))).size) === 1, "one row on a computer"); await d.close();
});

await check("Sync keeps two devices the same without losing anything", async () => {
  gh.reset();
  const saves = () => JSON.parse(Buffer.from(gh.file.content, "base64").toString("utf8"));
  const get = p => p.run(() => { const g = k => JSON.parse(localStorage.getItem(k) || "null"); return {outfits: g("wardrobe.outfits.v1"), trips: g("wardrobe.trips.v1") || [], kits: g("wardrobe.kits.v1") || [], care: g("wardrobe.careEdits.v1") || {}}; });
  const names = async p => ((await get(p)).outfits || []).map(o => o.name), sync = p => p.run(() => window.WardrobeSync.run().then(s => s.state));
  const connect = async (p, key = "github_pat_test") => { await p.go("#backup"); await p.run(k => { document.querySelector("#syncRepoIn").value = "me/saves"; document.querySelector("#syncKeyIn").value = k; document.querySelector("#syncForm").requestSubmit(); }, key); await p.until(() => !document.querySelector("#syncForm button").disabled); await sleep(100); };
  const save = async (p, name, items = "top.028,bottom.048,shoes.002") => { await p.go(`#build?n=${encodeURIComponent(name)}&i=${items}`); await p.click("#saveOutfit"); };
  const del = async (p, name) => { await p.go("#outfits"); for (let n = 0; n < 2; n++) await p.run(nm => [...document.querySelectorAll("#outfitGrid .ocard")].find(c => c.querySelector("h3").innerText === nm).querySelector('[data-act="del"]').click(), name); };
  const phone = await open("#backup", {width: 390}), mac = await open("#backup");

  // Connecting: bad keys and public repos are refused and nothing is stored
  await connect(phone, "ghp_classic"); is(/fine-grained/.test(await phone.text("#syncMsg")), "refuses an all-access key", await phone.text("#syncMsg"));
  await connect(phone, "github_pat_wrong"); is(/didn't accept/.test(await phone.text("#syncMsg")), "explains a bad key", await phone.text("#syncMsg"));
  gh.private = false; await connect(phone); is(/public/.test(await phone.text("#syncMsg")) && !gh.file, "refuses a public repo"); gh.private = true;
  is(await phone.run(() => localStorage.getItem("wardrobe.sync.v1") === null), "and keeps no key after a failed try");

  // First device uploads, second device joins; both keep what they had
  await save(phone, "Phone look"); await del(phone, "Office polo"); await save(mac, "Mac look é ″");
  await connect(phone); is(/^Synced/.test(await phone.text("#syncState")) && saves().outfits.some(o => o.name === "Phone look"), "the first device uploads its saves", await phone.text("#syncState"));
  await connect(mac); await sync(phone);
  let a = await names(phone), b = await names(mac);
  is(a.join() === b.join() && a.includes("Phone look") && a.includes("Mac look é ″"), "both devices have both outfits", [a, b]);
  is(!b.includes("Office polo"), "a starter outfit deleted on one stays deleted", b);
  const w = gh.writes; await sync(phone); await sync(mac); await sync(phone); is(gh.writes === w, "nothing is rewritten when nothing changed");

  // Saves go up on their own, and show up without a refresh
  await save(mac, "Auto"); await sleep(3200); is(saves().outfits.some(o => o.name === "Auto"), "a save uploads by itself");
  await phone.go("#outfits"); await sync(phone); is(await phone.run(() => /Auto/.test(document.querySelector("#outfitGrid").innerText)), "and appears on the other device's open page");

  // Deletes travel; changes made at the same moment both survive
  await del(mac, "Auto"); await sync(mac); await sync(phone); is(!(await names(phone)).includes("Auto"), "a delete carries over");
  await save(phone, "At once P"); await save(mac, "At once M"); await Promise.all([sync(phone), sync(mac)]); await sync(phone); await sync(mac); await sync(phone);
  a = await names(phone); b = await names(mac); is(a.join() === b.join() && ["At once P", "At once M"].every(n => a.includes(n)), "two saves at once both survive", [a, b]);

  // One trip, packed on both devices
  await phone.go("#pack?n=LA&d=Los%20Angeles&bag=048,028,002"); await sync(phone); await sync(mac);
  const tick = (p, id) => p.run(id => { const t = JSON.parse(localStorage.getItem("wardrobe.trips.v1")), x = t.find(t => t.name === "LA"); x.packed[id] = true; localStorage.setItem("wardrobe.trips.v1", JSON.stringify(t)); }, id);
  await tick(phone, "048"); await tick(mac, "028"); await sync(phone); await sync(mac); await sync(phone);
  const packed = async p => Object.keys((await get(p)).trips.find(t => t.name === "LA").packed).sort().join(); is(await packed(phone) === "028,048" && await packed(mac) === "028,048", "packing ticks from both devices are combined", [await packed(phone), await packed(mac)]);

  // Trouble never deletes anything
  const before = (await names(phone)).length, count = async () => (await names(phone)).length;
  gh.down = true; await save(phone, "Offline"); is(await sync(phone) === "offline" && await count() === before + 1, "GitHub down: the save stays here"); gh.down = false;
  await sync(phone); is(saves().outfits.some(o => o.name === "Offline"), "and goes up later");
  gh.file = {sha: "x", content: Buffer.from("oops").toString("base64")}; is(await sync(phone) === "error" && await count() === before + 1, "a damaged file changes nothing");
  gh.file = {sha: "y", content: Buffer.from('{"app":"wardrobe","backup":2}').toString("base64")}; is(await sync(phone) === "error" && await count() === before + 1, "nor does an unknown format"); gh.file = null;
  await sync(phone); is(saves().outfits.length === before + 1 && await count() === before + 1, "a missing file is uploaded again");
  await sync(mac); is((await names(mac)).includes("Offline"), "and the other device follows");
  await sync(phone); await save(phone, "Fresh"); const older = gh.file; await sync(phone); gh.stale = older; await sync(phone); is((await names(phone)).includes("Fresh"), "an out-of-date answer from GitHub can't undo a save");
  await phone.run(() => { const real = Storage.prototype.setItem; window.__real = real; Storage.prototype.setItem = function () { throw new Error("full"); }; });
  await save(mac, "While full"); await sync(mac); is(await sync(phone) === "error" && (await names(phone)).includes("Fresh"), "a full browser keeps what it had"); await phone.run(() => { Storage.prototype.setItem = window.__real; }); await sync(phone);

  // Expired key, replaced
  gh.key = "github_pat_new"; await phone.go("#backup"); is(await sync(phone) === "error" && await phone.run(() => document.querySelector("#moreBtn").classList.contains("alert")), "an expired key is flagged"); await connect(phone, "github_pat_new");
  is(/^Synced/.test(await phone.text("#syncState")), "and can be replaced", await phone.text("#syncMsg"));
  is(await phone.run(() => document.documentElement.scrollWidth <= innerWidth), "fits the phone");

  // The key never leaves this browser
  await phone.run(() => { URL.createObjectURL = b => { window.__blob = b; return "#backup"; }; }); await phone.click("#backupSave");
  is(!/github_pat/.test(await phone.run(() => window.__blob.text())) && !/github_pat/.test(JSON.stringify(saves())), "the key isn't in backups or in the synced file");
  const n = await count(); await phone.run(() => { window.confirm = () => true; }); await phone.click("#syncStop"); is(await phone.run(() => localStorage.getItem("wardrobe.sync.v1") === null) && await count() === n, "turning sync off removes the key and keeps the saves");
  is(!phone.errors.length && !mac.errors.length, "no script errors", [...phone.errors, ...mac.errors]);
  await phone.close(); await mac.close();
});

await check("Outfits read top down", async () => {
  const order = "hat,outer,jacket,mid,top,bottom,shoes,tie,belt,socks,watch,extra";
  const p = await open("#build", {width: 390}), slots = () => p.run(() => [...document.querySelectorAll("#slots [data-slot]")].map(e => e.dataset.slot).join());
  is(await slots() === order, "an empty outfit runs from hat to finishing touches", await slots());
  await p.go("#build?n=Layers&i=extra.147,outer.057,jacket.072,mid.074,top.028,tie.081,bottom.048,shoes.005,belt.009,socks.140,watch.094");
  is(await slots() === order && await p.count("#slots .slot.filled") === 11, "so does a full one", await slots());
  const hit = await p.run(() => [...document.querySelectorAll("#slots .slot.filled")].filter(s => { const x = s.querySelector(".rm"); if (!x) return false; const r = document.createRange(); r.selectNodeContents(s.querySelector(".s-lab")); const a = r.getBoundingClientRect(), b = x.getBoundingClientRect(); return a.right > b.left && a.bottom > b.top && a.top < b.bottom; }).map(s => s.dataset.slot));
  is(!hit.length, "labels clear the remove button", hit);
  await p.click("#saveOutfit"); await p.go("#outfits");
  const pics = await p.run(() => [...document.querySelectorAll("#outfitGrid .ocard:first-child .collage img")].map(i => i.getAttribute("src").match(/\/(\w+)\./)[1]).join());
  is(pics === "057,072,074,028,048,005", "a saved outfit shows its six main pieces in the same order", pics);
  is(/^Carolina blue UNC cap/.test(await p.text("#outfitGrid .ocard:first-child .list")), "and lists them from the hat down", await p.text("#outfitGrid .ocard:first-child .list"));
  is(!p.errors.length, "no script errors", p.errors); await p.close();
});

/* ---------- done ---------- */
ws.close(); server.close(); server.closeAllConnections?.();
await new Promise(r => { chrome.once("exit", r); chrome.kill(); });
await rm(profile, {recursive: true, force: true, maxRetries: 5}).catch(() => {});
console.log(failed ? `\n${failed} check(s) failed. Don't push until they pass.` : `\nOK (${passed} checks)`);
process.exit(failed ? 1 : 0);
