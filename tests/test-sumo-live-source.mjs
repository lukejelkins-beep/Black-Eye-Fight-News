/* Live Sumo data from GitHub (owner, 28 Dec 2026): window.SUMO_FETCH in sumo.html. */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const html = readFileSync('sumo.html', 'utf8');
const source = html.match(/<script>(window\.SUMO_FETCH=[\s\S]*?)<\/script>/)[1];
const LIVE = ['rikishi-index', 'preview-details', 'career-history', 'division-stats', 'api-trusted-status', 'prediction-log'];
const RAW = 'https://raw.githubusercontent.com/lukejelkins-beep/Black-Eye-Fight-News/main/';
const reply = from => ({ ok: true, status: 200, json: async () => ({ from }) });

function load({ hostname = 'blackeyefightnews.com.au', github = async () => reply('github') } = {}) {
  const asked = [], window = {};
  const fetch = (url, options) => { asked.push(url); return url.startsWith('https:') ? github(url, options) : Promise.resolve(reply('site')); };
  // The 5 second limit runs out after 5 ms here.
  vm.runInNewContext(source, { window, fetch, location: { hostname }, AbortController, setTimeout: (f, ms) => setTimeout(f, ms / 1000), clearTimeout, Promise, Error });
  return { window, asked, read: async name => (await (await window.SUMO_FETCH(`data/sumo/${name}.json`)).json()).from };
}

test('files a basho changes come from GitHub on every public hostname', async () => {
  for (const hostname of ['blackeyefightnews.com.au', 'www.blackeyefightnews.com.au', 'black-eye-fight-news.onrender.com']) {
    const page = load({ hostname });
    for (const name of LIVE) {
      assert(existsSync(`data/sumo/${name}.json`), name);
      assert.equal(await page.read(name), 'github', `${hostname} ${name}`);
    }
    assert.deepEqual(page.asked, LIVE.map(name => `${RAW}data/sumo/${name}.json`));
  }
});

test('photos, registers and saved tournaments stay on the site', async () => {
  const page = load();
  for (const name of ['approved-photos', 'cutouts', 'research-h2h-summary', 'basho-archive/202611']) assert.equal(await page.read(name), 'site', name);
});

test('local, preview and look-alike addresses never ask GitHub', async () => {
  for (const hostname of ['127.0.0.1', 'localhost', 'black-eye-fight-news-pr-9.onrender.com', 'notblackeyefightnews.com.au']) {
    const page = load({ hostname });
    assert.equal(await page.read('preview-details'), 'site', hostname);
    assert.equal(page.asked.length, 1);
  }
});

test('the site copy is used when GitHub fails, refuses, sends a broken file or hangs', async () => {
  const hang = (url, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
  const cases = {
    offline: async () => { throw new Error('offline'); },
    refused: async () => ({ ok: false, status: 429 }),
    broken: async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('cut off'); } }),
    'broken connection mid-file': async (url, { signal }) => ({ ok: true, status: 200, json: () => hang(url, { signal }) }),
    hang,
  };
  for (const [name, github] of Object.entries(cases)) assert.equal(await load({ github }).read('preview-details'), 'site', name);
});

test('SUMO_LIVE_OFF keeps every file on the site, and sumo.js retries once with it', async () => {
  const page = load();
  page.window.SUMO_LIVE_OFF = true;
  assert.equal(await page.read('preview-details'), 'site');
  const app = readFileSync('assets/sumo.js', 'utf8');
  assert.match(app, /if\(window\.SUMO_FETCH&&!window\.SUMO_LIVE_OFF\)\{window\.SUMO_LIVE_OFF=true;window\.SUMO_EARLY_DATA=\{\};return init\(\);\}/);
  assert.match(html, /var p=window\.SUMO_FETCH\(u\)/);
});
