// node --test tests/test-ufc-credentials-display.mjs
// Credentials programme on fighter profiles (owner handover, 30 Nov 2026): the reader copies, slug resolution and the
// one chip/section design. Offline.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {buildAll, displayRecord, headline, outputs, trainingOnly, OUT_DIR, PROFILE_OVERRIDES} from '../scripts/build-ufc-credentials-display.mjs';
import {DATA_DIRS} from '../scripts/build-site.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const {files, report} = buildAll(root);
const read = rel => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));

function page() {
  const window = {};
  const ctx = {window, fetch: () => Promise.reject(new Error('offline'))};
  vm.runInNewContext(fs.readFileSync(path.join(root, 'assets/amateur-credentials.js'), 'utf8'), ctx);
  vm.runInNewContext(fs.readFileSync(path.join(root, 'assets/fighter-credentials.js'), 'utf8'), ctx);
  return window.BEFNCredentials;
}
const amateurData = read('data/ufc-amateur-credentials.json').fighters;
const CR = page();

test('committed reader copies match the research files', () => {
  const want = outputs(files);
  const dir = path.join(root, OUT_DIR);
  const have = fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort();
  assert.deepEqual(have, [...want.keys()].sort());
  for (const [f, text] of want) assert.equal(fs.readFileSync(path.join(dir, f), 'utf8'), text, f + ' is stale: run node scripts/build-ufc-credentials-display.mjs');
});

test('every one of the 783 research files is accounted for, and every copy resolves to a profile', () => {
  assert.equal(report.sourceFiles, 783);
  assert.deepEqual(report.invalid, []);
  assert.deepEqual(report.unresolved, []);
  assert.equal(report.shown + report.nothingToShow + report.notShown.length, 783);
  const profiles = new Set(fs.readdirSync(path.join(root, 'data/ufc-stats/fighters')).map(f => f.replace(/\.json$/, '')));
  for (const slug of files.keys()) assert.ok(profiles.has(slug), slug);
  const slots = Object.values(report.slots).reduce((a, b) => a + b, 0);
  assert.equal(slots, 783 * 7);
});

test('slug variants resolve to the right profile', () => {
  assert.equal(files.get('lone-er-kavanagh')?.name, "Lone'er Kavanagh");
  assert.ok(!files.has('loneer-kavanagh'));
  // The flyweight "Bulldog" owns the bruno-silva profile; the Blindado file goes to bruno-silva-blindado.
  assert.equal(files.get('bruno-silva')?.name, 'Bruno Gustavo da Silva');
  assert.equal(files.get('bruno-silva-blindado')?.name, 'Bruno Silva');
  assert.equal(PROFILE_OVERRIDES['carlos-hernandez-7'], null, 'the unclear duplicate is never shown');
  assert.equal(files.get('carlos-hernandez')?.name, 'Carlos Hernandez');
  assert.ok(DATA_DIRS.includes(OUT_DIR), 'the copies are published with the site');
  assert.ok(!DATA_DIRS.includes('data/ufc-credentials'), 'the research files are not');
});

test('a fighter with all seven disciplines unknown gets no file and draws nothing', () => {
  const yizha = read('data/ufc-credentials/yizha.json');
  assert.ok(Object.values(yizha.disciplines).every(d => d.status === 'unknown'));
  assert.ok(!files.has('yizha'));
  assert.ok(!read(OUT_DIR + '/index.json').slugs.includes('yizha'));
  assert.equal(CR.sectionHTML(null), '');
  assert.equal(CR.heroHTML(null, [], 'yizha'), '');
});

test('spot checks: Tokkos, Belgaroui, Duben, Reese', () => {
  const tuco = files.get('tuco-tokkos').disciplines.find(d => d.key === 'bjj');
  assert.equal(tuco.status, 'verified');
  assert.equal(tuco.headline, 'BJJ black belt');
  assert.ok(tuco.conflict, 'the file flags a conflict on the belt (stale brown belt)');

  const yb = files.get('yousri-belgaroui').disciplines.find(d => d.key === 'kickboxing');
  assert.ok(yb.conflict && yb.claims.length === 4);
  const ybHTML = CR.sectionHTML(files.get('yousri-belgaroui'));
  assert.ok(ybHTML.includes('Sources disagree'));
  for (const c of yb.claims) assert.ok(ybHTML.includes(c.url.replace(/&/g, '&amp;')), 'both sides stay visible: ' + c.source);
  assert.equal(CR.heroChips(files.get('yousri-belgaroui'), []).length, 0, 'a disputed discipline is not a header chip');

  const yd = files.get('yuneisy-duben');
  assert.deepEqual(yd.disciplines.map(d => [d.key, d.status, d.singleSource]),
    [['wrestling', 'claimed', true], ['bjj', 'claimed', true], ['grappling', 'claimed', true]]);
  assert.match(yd.disciplines.find(d => d.key === 'grappling').claims[0].text, /luta livre/i);
  // Owner, 5 Dec 2026: no "Single source" tag; the one source link beside each line shows it.
  const ydHTML = CR.sectionHTML(yd);
  assert.ok(!ydHTML.includes('Single source'));
  for (const row of ydHTML.split('<li class="befn-cred-row').slice(1))
    assert.match(row, /class="befn-cred-srcs"><a href="https:\/\//, 'each line links its source');

  const zr = files.get('zach-reese').disciplines[0];
  assert.deepEqual([zr.key, zr.status, zr.headline, zr.singleSource], ['bjj', 'verified', 'BJJ brown belt', false]);
  assert.deepEqual(zr.claims.map(c => c.source).sort(), ['Dynes Pressbox', 'UFC']);
  const chip = CR.heroChips(files.get('zach-reese'), [])[0];
  assert.ok(chip.includes('BJJ brown belt') && !chip.includes('is-claimed'));
});

test('statuses render honestly', () => {
  const rec = displayRecord({name: 'Test', identity: {status: 'confirmed'}, flags: [], disciplines: {
    wrestling: {status: 'verified', levels: ['ncaa_d1'], note: '', claims: [
      {text: 'NCAA D-I All-American.', source_url: 'https://ncaa.com/x', source_name: 'NCAA', tier: 'A', year: 2015, level: 'ncaa_d1'}]},
    judo: {status: 'claimed', levels: ['other'], note: '', claims: [
      {text: 'Won a regional judo title as a teenager.', source_url: 'https://en.wikipedia.org/wiki/T', source_name: 'Wikipedia', tier: 'C', year: null, level: 'other'}]},
    boxing: {status: 'unknown', levels: [], claims: []},
    sambo: {status: 'none_found', levels: [], claims: []},
  }}, 'test');
  assert.deepEqual(rec.disciplines.map(d => [d.key, d.status]), [['wrestling', 'verified'], ['judo', 'claimed']]);
  const html = CR.sectionHTML(rec);
  assert.ok(html.includes('is-verified">Verified') && html.includes('>Claimed<'));
  assert.ok(html.includes('<small>Wrestling</small><b>NCAA Division I</b>') && html.includes('<b>Judo</b>'), 'discipline above its level, or alone');
  // Owner, 5 Dec 2026 ("reduce the words"): the Claimed tag says it once per line, not "claimed by this source" per outlet.
  assert.ok(!html.includes('claimed by this source'));
  assert.match(html, /data-cred-discipline="judo" data-cred-status="claimed"[\s\S]*?>Claimed</, 'a Tier C claim is tagged Claimed');
  assert.match(html, /class="befn-cred-srcs"><a href="https:\/\/en\.wikipedia\.org\/wiki\/T"[^>]*>Wikipedia<\/a>/, 'quick link to the source');
  assert.ok(!/boxing|sambo/i.test(html.replace(/Brazilian/g, '')), 'unknown and none-found draw nothing');
  assert.ok(!/no credential|unknown|none found/i.test(html));
  const chips = CR.heroChips(rec, []);
  assert.equal(chips.length, 2);
  assert.ok(chips[0].includes('Wrestling · NCAA D-I') && !chips[0].includes('is-claimed'));
  assert.ok(chips[1].includes('is-claimed') && chips[1].includes('<small>claimed</small>'));
});

test('record-level flags that no discipline note places stay on the whole record', () => {
  const base = {name: 'T', identity: {status: 'confirmed'}, disciplines: {bjj: {status: 'verified', levels: ['belt_black'], note: 'Black belt.',
    claims: [{text: 'Black belt.', source_url: 'https://ibjjf.com/x', source_name: 'IBJJF', tier: 'A', year: null, level: 'belt_black'}]}}};
  const r = displayRecord({...base, flags: ['conflict', 'needs_escalation']}, 't');
  assert.ok(r.conflict && r.underReview && !r.disciplines[0].conflict);
  const html = CR.sectionHTML(r);
  assert.ok(html.includes('Sources disagree on part of this record.') && html.includes('still being checked'));
  assert.ok(CR.heroChips(r, [])[0].includes('is-claimed'), 'an unsettled record is never a confident chip');
  const unclear = displayRecord({...base, flags: ['identity_unclear'], identity: {status: 'unclear'}}, 't');
  assert.ok(unclear.identityUnclear);
  assert.equal(CR.heroChips(unclear, []).length, 0);
  assert.ok(CR.sectionHTML(unclear).includes('identity is not fully confirmed'));
});

test('headlines name the belt for jiu-jitsu and the strongest level elsewhere', () => {
  assert.equal(headline('bjj', ['world_medal', 'belt_black']), 'BJJ black belt');
  assert.equal(headline('wrestling', ['high_school', 'ncaa_d1']), 'Wrestling · NCAA D-I');
  assert.equal(headline('judo', ['olympic', 'national_champion']), 'Judo · Olympian');
  assert.equal(headline('kickboxing', ['other']), 'Kickboxing');
});

test('text is escaped and only https sources are linked', () => {
  const rec = {slug: 'x', disciplines: [{key: 'boxing', label: 'Boxing', status: 'claimed', headline: '<b>x</b>', levels: [], singleSource: true,
    conflict: false, underReview: false, claims: [{text: '<img src=x onerror=alert(1)>', url: 'javascript:alert(1)', source: 'S', tier: 'B', year: null}]}]};
  const html = CR.sectionHTML(rec);
  assert.ok(!html.includes('<img') && html.includes('&lt;img') && !html.includes('javascript:') && !html.includes('<b>x</b>'));
});

test('older credentials use the same chip, with words and no icons', () => {
  const kinds = [{kind: 'bjj', belt: 'black'}, {kind: 'ncaa', division: 'I', medal: 'gold'}, {kind: 'olympic-judo', participated: true, medal: 'bronze', medalCount: 2},
    {kind: 'adcc', medal: 'silver'}, {kind: 'sambo', medal: 'gold'}, {kind: 'golden-gloves', level: 'national'}, {kind: 'olympics', medal: 'bronze'}, {kind: 'champion'}];
  const html = CR.legacyListHTML(kinds);
  assert.equal((html.match(/class="befn-cred"/g) || []).length, kinds.length);
  assert.ok(!/\p{Extended_Pictographic}/u.test(html), 'no emoji');
  assert.deepEqual(kinds.map(CR.legacyLabel), ['BJJ black belt', 'Wrestling · NCAA D-I · Gold medal', 'Judo · Olympian · Bronze medal ×2',
    'ADCC · Silver medal', 'Sambo · Gold medal', 'Golden Gloves · National', 'Olympic boxing · Bronze medal', 'Former world champion']);
  // The programme takes precedence per discipline; older credentials fill the disciplines it has nothing on.
  const rec = files.get('zach-reese');
  const chips = CR.heroChips(rec, [{kind: 'bjj', belt: 'purple'}, {kind: 'ncaa', division: 'II'}]);
  assert.equal(chips.length, 2);
  assert.ok(chips[0].includes('BJJ brown belt') && chips[1].includes('NCAA D-II'));
});

test('display only: no rating code reads the programme, and the page never writes fighter credentials', () => {
  for (const f of ['assets/fighter-power-index.js', 'assets/form-rule.js']) {
    const code = fs.readFileSync(path.join(root, f), 'utf8');
    assert.ok(!/BEFNCredentials|ufc-credentials/.test(code), f);
  }
  const page = fs.readFileSync(path.join(root, 'assets/fighter-credentials.js'), 'utf8');
  assert.ok(!/\.credentials\s*=/.test(page));
  for (const rec of files.values()) assert.ok(!('note' in rec) && rec.disciplines.every(d => !('note' in d) && !('sources_checked' in d)));
});

test('one design: the retired credential tiles and metallic medals are gone from the stylesheets and scripts', () => {
  const assets = path.join(root, 'assets');
  for (const f of fs.readdirSync(assets).filter(f => /\.(css|js)$/.test(f))) {
    const text = fs.readFileSync(path.join(assets, f), 'utf8');
    assert.ok(!/befn-credential-list|class="befn-credential"|\.befn-credential\[|befn-belt\b|befn-am-medal|befn-am-sheen|befn-am-belt/.test(text), f);
  }
  const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(index.includes('assets/fighter-credentials.js') && index.includes('assets/fighter-credentials.css'));
  assert.ok(index.indexOf('assets/fighter-credentials.js') < index.indexOf('assets/amateur-credentials.js'), 'chips are defined before the amateur badges use them');
});

// ---- Owner follow-up, 30 Nov 2026: "move it to overview - remove repetition and make it clear", open rulings ----
test('training-only claims are not shown; competing, ranks and results are', () => {
  for (const t of ['Began Greco-Roman wrestling at a local school around age seven.', 'Started training at a kickboxing gym at age 12.',
    'He has a background in sambo, which shaped his grappling.', 'Silva says he boxed while growing up.'.replace('boxed', 'grew up boxing')])
    assert.ok(trainingOnly(t), t);
  for (const t of ['UFC profile says Reed started fighting at 15 in kickboxing.', 'Took two professional boxing matches before MMA.',
    'Trained judo and won a national title.', 'Brown belt in BJJ.', 'Wrestled for the University of Tennessee at Chattanooga.'])
    assert.ok(!trainingOnly(t), t);
  assert.ok(!files.get('islam-makhachev').disciplines.some(d => d.key === 'wrestling'), 'a youth-training line alone is not a credential');
  for (const rec of files.values()) for (const d of rec.disciplines) assert.ok(d.claims.every(c => !trainingOnly(c.text)), rec.slug);
});

test('one header chip per discipline: an official result replaces the programme line for the same sport', () => {
  const rec = files.get('islam-makhachev'), am = amateurData['islam-makhachev'];
  const chips = CR.heroChips(rec, [], am);
  const text = chips.map(c => c.replace(/<[^>]+>/g, ''));
  assert.ok(text[0] === 'Combat sambo · World champion', text.join(' | '));
  assert.equal(text.filter(t => /sambo/i.test(t)).length, 1, 'sambo once');
  assert.ok(!text.some(t => /^World champion$|national team$/.test(t)), 'no chip without its sport');
  for (const [slug, entry] of Object.entries(amateurData)) {
    const keys = CR.heroChips(files.get(slug) || null, [], entry).map(c => /data-kind="([^"]+)"/.exec(c)?.[1]);
    assert.equal(new Set(keys).size, keys.length, slug + ': ' + keys.join(','));
    assert.ok(keys.length <= 3);
  }
});

test('official results sit inside their discipline card: one card per discipline, nothing shown twice', () => {
  const pico = CR.sectionHTML(files.get('aaron-pico'), amateurData['aaron-pico']);
  assert.equal((pico.match(/data-cred-discipline="wrestling"/g) || []).length, 1);
  assert.ok(pico.includes('Official results') && pico.includes('Reported by'));
  assert.ok(!pico.includes('Amateur career') && !pico.includes('befn-am-card'), 'no second list');
  for (const [slug, entry] of Object.entries(amateurData)) {
    const html = CR.sectionHTML(files.get(slug) || null, entry);
    const keys = [...html.matchAll(/data-cred-discipline="([^"]+)"/g)].map(m => m[1]);
    assert.equal(new Set(keys).size, keys.length, slug);
    assert.equal((html.match(/class="befn-am-row"/g) || []).length, entry.rows.length, slug + ': every official result once');
  }
  // Rulings: Muay Thai and Sanda count as kickboxing; amateur MMA and other sports get their own cards.
  const m = CR.model(null, {rows: [{sport: 'Muay Thai'}, {sport: 'Wushu'}, {sport: 'Amateur MMA'}, {sport: 'Taekwondo'}], badges: []});
  assert.deepEqual([...m.cards.keys()].sort(), ['kickboxing', 'mma', 'other:taekwondo']);
  assert.equal(m.cards.get('kickboxing').results.length, 2);
  assert.equal(m.cards.get('other:taekwondo').label, 'Taekwondo');
});

test('the Credentials section is on the Overview, in its own slot that a redraw leaves alone', () => {
  const pa = fs.readFileSync(path.join(root, 'assets/fighter-profile-a.js'), 'utf8');
  assert.match(pa, /data-pa-ov>'\+overviewHTML\(m,h\)\+'<\/div>'\+\s*'<div class="befn-pa-creds" data-befn-credentials-slot><\/div>/);
  assert.ok(!pa.includes('data-befn-amateur-slot'), 'no separate Stats-tab slot');
  assert.ok(!fs.readFileSync(path.join(root, 'assets/app-inline-2.js'), 'utf8').includes('BEFNAmateur?.decorate'));
});

// ---- Transfer of 30 Nov 2026: rulings applied in the files, other_titles (Ruling 1) ----
test('other_titles reach the reader copies with their source, and a title-only fighter gets a file', () => {
  let n = 0;
  for (const f of fs.readdirSync(path.join(root, 'data/ufc-credentials')).filter(f => f.endsWith('.json'))) {
    const raw = read('data/ufc-credentials/' + f);
    if (!raw.other_titles?.length) continue;
    const slug = PROFILE_OVERRIDES[f.slice(0, -5)] ?? f.slice(0, -5);
    const rec = files.get(slug);
    assert.ok(rec?.otherTitles?.length, slug);
    for (const t of rec.otherTitles) assert.ok(/^https?:\/\//.test(t.url) && t.source && t.title, slug);
    n += rec.otherTitles.length;
  }
  assert.ok(n >= 20, 'the 24 titles filed on 30 Nov reach profiles: ' + n);
});

test('a title with no discipline sits in its own sport card, reported, never Verified on its own', () => {
  const rec = files.get('aaron-pico');
  const m = CR.model(rec, null);
  const pk = m.cards.get('other:pankration');
  assert.ok(pk && pk.label === 'Pankration' && pk.status === 'claimed' && pk.claims.length >= 2);
  const kuniev = CR.model(files.get('rizvan-kuniev'), null).cards.get('mma');
  assert.ok(kuniev && kuniev.label === 'Amateur MMA' && kuniev.claims.some(c => /amateur MMA/i.test(c.text)));
  // Official results and reported titles for the same sport share one card.
  const pico = CR.model(rec, amateurData['aaron-pico']);
  assert.equal([...pico.cards.keys()].filter(k => k === 'other:pankration').length, 1);
  const html = CR.sectionHTML(rec, amateurData['aaron-pico']);
  assert.equal((html.match(/data-cred-discipline="other:pankration"/g) || []).length, 1);
  assert.ok(!CR.heroChips(rec, [], null).some(c => /pankration/i.test(c)), 'a reported title is never a header chip');
});

test('early header chips are redrawn once every source has arrived', () => {
  // fighter-insights draws the header with whatever has loaded; only decorate() marks it complete, so the official
  // results arriving before the programme file can no longer freeze a one-chip header (seen at 1280 px, 30 Nov 2026).
  CR._records.set('zach-reese', files.get('zach-reese'));
  const early = CR.topHTML({statsSlug: 'zach-reese', sport: 'MMA', name: 'Zach Reese'});
  assert.ok(early.includes('<b>Brown belt</b>') && !early.includes('data-cred-full'));
  assert.ok(CR.heroHTML(files.get('zach-reese'), [], 'zach-reese', null).includes('data-cred-full'));
  CR._records.delete('zach-reese');
});

test('the light sweep: the strongest header chip and medal places only, and never with reduced motion', () => {
  const am = amateurData['islam-makhachev'];
  const chips = CR.heroChips(files.get('islam-makhachev'), [], am);
  assert.ok(chips[0].includes('is-shine') && chips[0].includes('World champion'), 'an official gold leads and shines');
  assert.equal(chips.filter(c => c.includes('is-shine')).length, 1, 'one chip at most');
  for (const [slug, entry] of Object.entries(amateurData)) {
    const shone = CR.heroChips(files.get(slug) || null, [], entry).filter(c => c.includes('is-shine')).length;
    assert.ok(shone <= 1, slug);
    if (shone) assert.ok(entry.badges.some(b => b.medal === 'gold'), slug + ': only a gold shines');
  }
  assert.ok(!CR.heroChips(files.get('zach-reese'), [], null).some(c => c.includes('is-shine')), 'a programme claim never shines');
  const css = fs.readFileSync(path.join(root, 'assets/fighter-credentials.css'), 'utf8');
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)\{[^}]*is-shine::after[^}]*animation:none/);
  assert.ok(!/#ffd23f|#e3955a|#b0622a/i.test(css), 'steel palette: no gold or bronze hues');
});

test('Honours rows: medal pictures for official places, a tick for other verified lines, reported lines apart', () => {
  // Owner, 30 Nov 2026: option C "Honours board" with the belt and medal pictures ("Yep i like it").
  const am = {badges: [{label: 'Olympic champion', medal: 'gold', sport: 'Judo'}, {label: 'World champion', medal: 'gold', sport: 'Judo'}]};
  const html = CR.heroHTML(null, [], 'x', am);
  assert.ok(html.includes('<b>Olympic champion</b>') && html.includes('Judo · <i>verified</i>'));
  assert.equal((html.match(/befn-hon-row/g) || []).length, 1, 'one row per sport');
  assert.ok(html.includes('assets/img/honours/medal-gold.webp') && html.includes('alt="Gold medal"'));
  assert.ok(html.includes('is-shine'), 'the strongest official gold carries the sweep');
  const silver = CR.heroHTML(null, [], 'x', {badges: [{label: 'Junior world medallist', medal: 'silver', sport: 'Wrestling'}]});
  assert.ok(silver.includes('medal-silver.webp') && !silver.includes('is-shine'), 'only a gold shines');
  const team = CR.heroHTML(null, [], 'x', {badges: [{label: 'USA national team', medal: null, sport: 'Judo'}]});
  assert.ok(team.includes('is-tick') && !team.includes('<img'), 'no medal, no medal picture');
  const claimed = CR.heroItems(files.get('zach-reese'), [], null).find(i => i.claimed);
  if (claimed) assert.ok(CR.honoursHTML([claimed]).includes('Reported, not verified'));
  assert.ok(!CR.honoursHTML([{kind: 'x', title: 'T', claimed: true}]).includes('<img'), 'a reported line never gets a medal');
  assert.equal(CR.honoursHTML([]), '');
});
