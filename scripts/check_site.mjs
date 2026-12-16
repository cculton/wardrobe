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
const server = createServer(async (req, res) => {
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
  const ready = async () => { if (!await until(() => document.readyState === "complete" && !!document.querySelector(".tabs a.on"))) throw new Error("The site didn't start"); await sleep(250); };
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
const PAGES = {closet: "#closetGrid .card", build: "#slots .slot", outfits: "#outfitGrid .ocard", insights: "#insLineup > *", laundry: "#laundryBody .lrow", fit: "#fitBody > *", pack: "#pkActs button", active: "#awResult .aw-card"};
const packPlan = p => p.run(() => ({acts: document.querySelectorAll("#pkActs button").length, groups: ["pkDress", "pkTravel", "pkBag", "pkLaundry"].map(id => document.querySelectorAll(`#${id} button`).length)}));

for (const width of [390, 1280]) await check(`All eight pages load at ${width}px`, async () => {
  const p = await open("", {width});
  for (const [tab, sel] of Object.entries(PAGES)) {
    await p.click(`.tabs a[data-tab=${tab}]`);
    is(await p.until((t, s) => !document.querySelector(`#view-${t}`).hidden && document.querySelector(s)?.offsetParent != null, tab, sel), `${tab} shows its content`);
    is(await p.run(() => document.documentElement.scrollWidth <= window.innerWidth), `${tab} fits the screen width`);
  }
  is(!p.errors.length, "no script errors", p.errors);
  await p.close();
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

/* ---------- done ---------- */
ws.close(); server.close(); server.closeAllConnections?.();
await new Promise(r => { chrome.once("exit", r); chrome.kill(); });
await rm(profile, {recursive: true, force: true, maxRetries: 5}).catch(() => {});
console.log(failed ? `\n${failed} check(s) failed. Don't push until they pass.` : `\nOK (${passed} checks)`);
process.exit(failed ? 1 : 0);
