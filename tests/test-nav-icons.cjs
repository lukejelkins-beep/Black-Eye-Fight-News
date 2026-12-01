/* One icon set for the phone tab bar on every sport (owner, 1 Dec 2026). */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const ctx = { window: {} };
vm.runInNewContext(read('assets/nav-icons.js'), ctx);
const icons = ctx.window.BEFNNavIcons;
for (const k of ['home', 'news', 'fights', 'fighters', 'analysis', 'social']) {
  assert(icons.svg(k).includes('<path') || icons.svg(k).includes('<rect'), k + ' icon is drawn');
}
assert.notStrictEqual(icons.paths.home, icons.paths.news, 'Overview and News have different icons');

const main = read('assets/mobile-app.js');
const sumo = read('assets/sumo-site-nav.js');
for (const [name, src] of [['mobile-app.js', main], ['sumo-site-nav.js', sumo]]) {
  assert(src.includes('BEFNNavIcons'), name + ' draws its icons from assets/nav-icons.js');
  assert(!/<path d=/.test(src), name + ' keeps no icon copies of its own');
}
assert(/\['overview', 'Overview', 'sumo\.html#home', 'home'\]/.test(sumo), 'Sumo Overview uses the house icon, as on the main site');
assert(/\['news', 'News', 'index\.html#news\/sumo', 'news'\]/.test(sumo), 'Sumo phone tabs include News, as the desktop row does');

for (const f of ['sumo.html', 'sumo-stables.html', 'sumo-stories.html']) {
  const html = read(f);
  const a = html.indexOf('assets/nav-icons.js'), b = html.indexOf('assets/sumo-site-nav.js');
  assert(a > -1 && a < b, f + ' loads the shared icons before the Sumo navigation');
  assert(html.includes('assets/motion-depth.css'), f + ' gets the same top-bar grain as the main site');
}
const index = read('index.html');
assert(index.indexOf('assets/nav-icons.js') > -1 && index.indexOf('assets/nav-icons.js') < index.indexOf('assets/mobile-app.js'), 'index.html loads the shared icons before the tab bar');
assert(!read('assets/site-header.css').includes('border-radius:22px'), 'header controls use 8 px corners on every sport, no full pills');
console.log('nav icons: ok');
