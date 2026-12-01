// Honours pictures on fighter profiles: the medal and belt "shine" mask must load (no assets/assets/... 404).
// The mask url() sits in a custom property used inside assets/*.css, so a relative path doubled "assets/".
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

(async () => {
  const browser = await chromium.launch();
  const failures = [];
  // Ilia Topuria: current champion (belt with shine). Amanda Ribas: amateur gold medal.
  for (const [width, slug] of [[390, 'ufc--ilia-topuria'], [1280, 'ufc--ilia-topuria'], [390, 'ufc--amanda-ribas'], [1280, 'ufc--amanda-ribas']]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
    const page = await ctx.newPage();
    const missing = [];
    const honours = new Set();
    await page.route('https://befn.test/**', route => {
      const u = new URL(route.request().url());
      let p = decodeURIComponent(u.pathname);
      if (p === '/') p = '/index.html';
      const file = path.join(root, p);
      if (/honours\//.test(p)) honours.add(p);
      if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        missing.push(p);
        return route.fulfill({ status: 404, body: '' });
      }
      return route.fulfill({ status: 200, body: fs.readFileSync(file), contentType: types[path.extname(file)] || 'application/octet-stream' });
    });
    await page.route(/^https?:\/\/(?!befn\.test)/, route => route.abort());
    await page.goto('https://befn.test/#fighter/' + slug, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.befn-hon-pic, .befn-cred-place.is-medal', { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(2500);
    const masks = await page.$$eval('[style*="--hon-mask"]', els => els.map(e => getComputedStyle(e).getPropertyValue('--hon-mask')));
    const doubled = missing.filter(p => p.includes('/assets/assets/'));
    console.log(width, slug, { masks: masks.length, honours: [...honours], doubled });
    if (doubled.length) failures.push(`${width} ${slug}: ${doubled.join(', ')}`);
    if (!masks.length) failures.push(`${width} ${slug}: no honours picture with a mask rendered`);
    for (const m of masks) if (/url\(\s*["']?assets\//.test(m)) failures.push(`${width} ${slug}: relative mask ${m}`);
    await ctx.close();
  }
  await browser.close();
  assert.deepStrictEqual(failures, []);
  console.log('Honours mask paths: passed');
})().catch(e => { console.error(e); process.exit(1); });
