/* There is no all-sports page (owner, 2 Dec 2026: the front page is retired; replaces the 28 Nov "front page only"
   rule). Opening the site lands on the reader's last sport's Overview, MMA on a first visit. */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function load(store, search = "", hash = "#home") {
  const replaced = [];
  const ctx = { localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } },
    location: { search, hash, href: "https://x/" + search + hash, pathname: "/", replace: u => replaced.push(u) },
    history: { replaceState: () => {} }, URL, URLSearchParams, setTimeout: () => {}, CustomEvent: class { constructor(t, i) { this.type = t; this.detail = i && i.detail; } },
    document: { addEventListener: () => {}, dispatchEvent: () => {}, querySelectorAll: () => [], body: null, documentElement: { dataset: {}, style: {} } }, addEventListener: () => {} };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync("assets/global-sport-v1.0.3.js", "utf8"), ctx);
  return { S: ctx.BEFNSport, replaced, html: ctx.document.documentElement };
}
// First visit, with no route, "#home" or the installed app's start address: MMA's Overview, never "all".
for (const hash of ["", "#", "#home"]) {
  const store = {}, b = load(store, "", hash);
  assert.equal(b.S.get(), "mma", "first visit opens MMA (" + JSON.stringify(hash) + ")");
  assert.equal(store["befn-last-sport-v1"], "mma");
  assert.deepEqual(b.replaced, [], "no redirect on a first visit");
  assert.equal(b.html.dataset.befnArea, "mma", "the area is set in <head>, before anything is drawn");
}
assert.ok(!load({}).S.options.includes("all"), "no all-sports choice is left");
// A returning boxing reader lands on Boxing, from "/" and from an old "#home" link.
for (const hash of ["", "#home"]) assert.equal(load({ "befn-last-sport-v1": "boxing" }, "", hash).S.get(), "boxing");
// An old saved "all" (the retired front page) is no choice: the last sport, else MMA.
assert.equal(load({ "befn-selected-sport-v1.0.3": "all", "befn-last-sport-v1": "boxing" }).S.get(), "boxing");
assert.equal(load({ "befn-selected-sport-v1.0.3": "all" }).S.get(), "mma");
assert.equal(load({}, "?sport=all").S.get(), "mma", "an old ?sport=all link opens the last sport");
// Choosing a sport is remembered as the last sport.
let store = {}, b = load(store);
b.S.set("boxing");
assert.equal(b.S.last(), "boxing"); assert.equal(load(store).S.get(), "boxing", "kept across visits");
// A shared ?sport=boxing link sets both.
store = {}; b = load(store, "?sport=boxing");
assert.equal(b.S.get(), "boxing"); assert.equal(b.S.last(), "boxing");
// Sumo as the last sport (recorded by assets/sumo-site-nav.js): opening the site goes to Sumo's Overview.
for (const hash of ["", "#home"]) assert.deepEqual(load({ "befn-last-sport-v1": "sumo" }, "", hash).replaced, ["sumo.html#home"]);
// ...but not for a section link or an explicit sport, and Sumo news keeps Sumo as the last sport.
assert.deepEqual(load({ "befn-last-sport-v1": "sumo" }, "", "#fights").replaced, []);
assert.deepEqual(load({ "befn-last-sport-v1": "sumo" }, "?sport=mma", "#home").replaced, []);
store = { "befn-last-sport-v1": "sumo", "befn-selected-sport-v1.0.3": "boxing" };
b = load(store, "", "#news/sumo");
assert.equal(b.S.get(), "boxing"); assert.equal(store["befn-last-sport-v1"], "sumo");
const sumoNav = fs.readFileSync("assets/sumo-site-nav.js", "utf8");
assert.match(sumoNav, /localStorage\.setItem\('befn-last-sport-v1', 'sumo'\)/, "Sumo pages record Sumo as the last sport");
// The router has no all-sports branch left.
const app = fs.readFileSync("assets/app-inline-2.js", "utf8");
assert.ok(!/activeSport\(\)==='all'&&window\.BEFNSport|key==='home'&&activeSport\(\)==='all'/.test(app), "no all-sports branch in the router");
assert.ok(!/buildFront|heroOrder|befn-front-hero|BEFNLanding\.build|data\/fight-film\.json|data\/sumo\/cutouts\.json|approved-photos/.test(app), "no front-page builder or front-page-only data");
assert.ok(/const activeSport=\(\)=>window\.BEFNSport\?\.get\(\)\|\|'mma';/.test(app), "without the sport script the page falls back to MMA, not an all-sports view");
// The logo opens the current sport's Overview: "#home" on the main site (no all-sports data-area), Sumo's on Sumo pages.
const index = fs.readFileSync("index.html", "utf8");
assert.match(index, /<a href="#home" class="sh-brand" data-home aria-label="[^"]+">/);
assert.doesNotMatch(index, /data-area="all"|All sports|Front page|data-section-label/);
for (const f of ["sumo.html", "sumo-stables.html", "sumo-stories.html"]) {
  const page = fs.readFileSync(f, "utf8");
  assert.match(page, /<a href="sumo\.html#home" class="sh-brand" data-home /, f + ": the logo opens the Sumo Overview");
  assert.doesNotMatch(page, /data-area="all"|all sports/i, f);
}
const phone = fs.readFileSync("assets/phone-nav.js", "utf8");
assert.match(phone, /home\.href = brand \? brand\.getAttribute\('href'\) : '#home'; home\.dataset\.home = '';/, "the phone bar's BEFN follows the logo");
assert.doesNotMatch(phone, /dataset\.area = 'all'|all sports/);
// The installed app starts at the site itself, which routes as above.
const manifest = JSON.parse(fs.readFileSync("manifest.webmanifest", "utf8"));
assert.equal(manifest.start_url, "/"); assert.equal(manifest.id, "/", "the app id is unchanged, so installed apps stay the same app");
console.log("sport-first navigation: ok");
