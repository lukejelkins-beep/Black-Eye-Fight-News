/* Fight film wall (owner, design A, 24 Nov 2026): title tidier, shorts filter,
   feature choice, tags, in-page YouTube play and staff text only inside "About this film". */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const F = require('../assets/fight-film.js');
const src = fs.readFileSync(path.join(__dirname, '..', 'assets', 'fight-film.js'), 'utf8');

// Title tidier: emojis, hashtags and shouting go; the "X vs Y" part leads; the hook is a subtitle.
let t = F.tidyTitle('15 SECOND KO ⏰ 😨 | Adam Cullen VS El Hadji Ndiaye | CW 215 Free Fight');
assert.deepStrictEqual([t.main, t.hook], ['Adam Cullen vs El Hadji Ndiaye', '15 Second KO']);
assert.strictEqual(t.original, '15 SECOND KO ⏰ 😨 | Adam Cullen VS El Hadji Ndiaye | CW 215 Free Fight');
t = F.tidyTitle("JAPAN'S NEW THREAT! | Sergio Pettis v Jōji Gotō | Full Fight | PFL Dubai");
assert.deepStrictEqual([t.main, t.hook], ['Sergio Pettis v Jōji Gotō', "Japan's New Threat!"]);
t = F.tidyTitle('Aleksandre Topuria vs Bekzat Almakhan | FULL FIGHT | UFC Qatar');
assert.deepStrictEqual([t.main, t.hook], ['Aleksandre Topuria vs Bekzat Almakhan', 'UFC Qatar'], 'boilerplate "FULL FIGHT" is not a hook');
t = F.tidyTitle('BEAUTIFUL KNEE KNOCKOUT #ufcqatar');
assert.deepStrictEqual([t.main, t.hook], ['Beautiful Knee Knockout', '']);
t = F.tidyTitle('Joshua Pacio 🇵🇭 vs. Mansur Malachiev 🇷🇺 II | MMA Full Fight');
assert.deepStrictEqual([t.main, t.hook], ['Joshua Pacio vs. Mansur Malachiev II', '']);
t = F.tidyTitle('WHAT A FINISH 😳 Jarred Brooks and Mansur Malachiev clash');
assert.strictEqual(t.main, 'What a Finish Jarred Brooks and Mansur Malachiev clash');
t = F.tidyTitle('ABSOLUTE VIOLENCE🩸 🏴󠁧󠁢󠁥󠁮󠁧󠁿 | Ollie Sarwa vs. Ieuan Mackenzie | CW 213 London Fight Highlights');
assert.deepStrictEqual([t.main, t.hook], ['Ollie Sarwa vs. Ieuan Mackenzie', 'Absolute Violence']);
assert(!/[\u{1F000}-\u{1FFFF}]|#/u.test(t.main + t.hook), 'no emoji or hashtag left');
t = F.tidyTitle('Vadim Nemkov v Sergei Bilostenniy - Fight Highlights | CLASH OF RUSSIAN TITANS!');
assert.deepStrictEqual([t.main, t.hook], ['Vadim Nemkov v Sergei Bilostenniy', 'Clash of Russian Titans!']);
assert.strictEqual(F.tidyTitle('ERMIL XHAFERI vs. YAN BLASCO | 3RD ROUND TKO').hook, '3rd Round TKO', 'acronyms stay, ordinals are not mangled');

// Shorts never show.
assert(F.isShort({ title: 'Reakcja na nokaut #shorts #ksw123' }));
assert(F.isShort({ title: 'x', kind: 'Short' }));
assert(F.isShort({ title: 'x', url: 'https://www.youtube.com/shorts/AbCdEf12345' }));
assert(!F.isShort({ title: 'Short notice KO | A vs B' }));

// Tags: Finish, Full fight, Highlights.
assert.strictEqual(F.tagOf({ title: 'A vs B', isFinish: true }), 'finish');
assert.strictEqual(F.tagOf({ title: 'A vs B', kind: 'TKO · R2 4:39' }), 'finish');
assert.strictEqual(F.tagOf({ title: 'CLINICAL RD 1 FINISH | A VS B | CW 215 FREE FIGHT' }), 'finish');
assert.strictEqual(F.tagOf({ title: 'A vs B | FULL FIGHT | UFC Qatar' }), 'full');
assert.strictEqual(F.tagOf({ title: 'HIGHLIGHTS | A vs. B' }), 'highlights');
assert.strictEqual(F.isShort({ title: 'WHAT A FINISH Jarred Brooks and Mansur Malachiev', url: 'https://www.youtube.com/watch?v=mUKBT9jY--w', isShort: true }), true, 'A Short marked by the collector is a Short even without #shorts');
assert.strictEqual(F.isShort({ title: 'A vs B', url: 'https://www.youtube.com/watch?v=08tvCDKpPRo', isShort: false }), false);
// Owner, 24 Nov 2026: compilations are not fight finishes.
for (const t of ['AND NEW! 5 CRAZY Knockouts That Won Championships | HIGHLIGHTS', '4 Forgotten Knockouts, Do You Remember Them?', 'Every Knockout & Submission From UFC Qatar | UFC Highlights', "PFL's Most Dominant Performances | Full Fight Compilation", 'AND THE CROWD WAS STUNNED! | 100 Knockouts In PFL MMA!'])
  assert.strictEqual(F.tagOf({ title: t }), 'highlights', t);
assert.strictEqual(F.tagOf({ title: 'Alex Pereira vs Sergei Pavlovich | Full Fight Marathon' }), 'full');
assert.strictEqual(F.tagOf({ title: 'INSANE KNOCKOUT | Jordan Vucenic VS Daniel Konrad | CW 215 FREE FIGHT' }), 'finish');
assert.strictEqual(F.tagOf({ title: "I'M BACK FOR FINISHES! | UFC 334 Media Day" }), 'highlights', 'media day is not a finish');

// YouTube ids.
assert.strictEqual(F.youtubeId('https://www.youtube.com/watch?v=mUKBT9jY--w'), 'mUKBT9jY--w');
assert.strictEqual(F.youtubeId('https://youtu.be/mUKBT9jY--w'), 'mUKBT9jY--w');
assert.strictEqual(F.youtubeId('https://www.ufc.com/video/161720'), '');

// Fixture feed.
const now = Date.parse('2026-11-24T12:00:00Z');
const checked = '2026-11-24T06:00:00Z';
let n = 0;
const yt = (date, title, extra = {}) => {
  const id = ('vid' + String(++n).padStart(8, '0')).slice(0, 11);
  return { id: 'yt-' + id, category: extra.sport === 'boxing' ? 'boxing' : 'combat', sport: 'mma', title, date, publisher: 'UFC',
    url: 'https://www.youtube.com/watch?v=' + id, thumbnail: `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`, verified: true,
    auAvailable: true, auVerification: 'youtube-api-region-restriction', auVerifiedAt: checked, isFinish: false, ...extra };
};
const videos = [
  yt('2026-11-24', 'Reakcja na nokaut #shorts', { publisher: 'KSW', isFinish: true }),
  yt('2026-11-23', 'Newest | A vs B | FULL FIGHT', { publisher: 'PFL' }),
  yt('2026-11-22', 'Older finish | C vs D', { isFinish: true, publisher: 'Cage Warriors' }),
  yt('2026-11-21', 'E vs F', { isFinish: true }),
  yt('2026-11-20', 'G vs H', { isFinish: true }),
  yt('2026-11-19', 'I vs J', { isFinish: true }),
  yt('2026-11-23', 'Boxing clip | K vs L', { sport: 'boxing', publisher: 'DAZN Boxing' }),
  yt('2026-11-23', 'Unchecked clip', { auVerifiedAt: '2026-11-01T00:00:00Z' }),
  { id: 'ufc-x', category: 'combat', sport: 'mma', sourceType: 'publisher-video-page', verified: true, isFinish: true, date: '2026-11-07',
    title: 'M stops N', url: 'https://www.ufc.com/video/161720', thumbnail: 'https://ufc.com/images/x.jpg', publisher: 'UFC' },
];
for (let i = 0; i < 20; i++) videos.push(yt('2026-11-1' + (i % 9), `Filler ${i} | P${i} vs Q${i} | HIGHLIGHTS`));
const data = { updatedAt: '2026-11-24T10:00:00Z', sources: ['YouTube public uploads from official rights holders'], videos };

const mma = F.pool(data, 'mma', now);
assert(!mma.some(F.isShort), 'shorts never in the pool');
assert(!mma.some(v => v.title === 'Unchecked clip'), 'AU check older than 48 hours is withheld');
assert(!mma.some(v => v.sport === 'boxing'));
assert(mma.some(v => v.id === 'ufc-x'), 'publisher clip page kept');
const top = F.pickTop(mma, now);
assert.strictEqual(top.feature.title, 'Older finish | C vs D', 'a finish from the last 7 days is preferred over a newer non-finish');
assert.deepStrictEqual(top.finishes.map(v => v.title), ['E vs F', 'G vs H', 'I vs J']);
const noFinish = F.pickTop(mma.filter(v => F.tagOf(v) !== 'finish'), now);
assert.strictEqual(noFinish.feature.title, 'Newest | A vs B | FULL FIGHT', 'otherwise the newest clip leads');
const stale = F.pickTop(F.pool(data, 'mma', now).filter(v => v.date < '2026-11-17' || F.tagOf(v) !== 'finish'), now);
assert.strictEqual(stale.feature.date, '2026-11-23', 'a finish older than a week does not lead');
assert.strictEqual(F.pool(data, 'all', now).filter(v => v.sport === 'boxing').length, 1, '"all" covers boxing and MMA');
assert.deepStrictEqual(F.filterList(mma, 'full', 'all').map(v => v.title), ['Newest | A vs B | FULL FIGHT']);
assert.deepStrictEqual(F.filterList(mma, 'all', 'pub:Cage Warriors').map(v => v.title), ['Older finish | C vs D']);
assert.strictEqual(F.publishers(mma, 5)[0], 'UFC');

// Live feed (owner, 6 Dec 2026): UFC first, by card, with its finish Shorts as tiles; every other promotion under "Other".
const ufcShort = (date, title, extra = {}) => yt(date, title, { isShort: true, ...extra });
const feedVideos = videos.concat([
  ufcShort('2026-11-23', 'CLEAN FINISH FOR BRENER #ufcsaudiarabia'),
  ufcShort('2026-11-23', 'Uran Satybaldiev with the finish! #ufcsaudiarabia'),
  ufcShort('2026-11-23', 'Hooker was losing it reacting to the KNOCKOUT #ufcsaudiarabia', { isFinish: true }),
  ufcShort('2026-11-23', 'Walkout vibes #ufcsaudiarabia'),
  yt('2026-11-23', 'Every Knockout & Submission From UFC Saudi Arabia | UFC Highlights', { isFinish: true }),
  yt('2026-11-20', 'Roman Kopylov vs Ateba Gautier | FULL FIGHT | UFC Saudi Arabia'),
  ufcShort('2026-11-16', 'this Pereira knockout with no commentary #ufc335', { isFinish: true }),
  ufcShort('2026-11-01', 'BEAUTIFUL KNEE KNOCKOUT #ufcqatar', { isFinish: true }),
]);
const feedData = { ...data, videos: feedVideos };
assert.deepStrictEqual(F.cardOf({ publisher: 'UFC', title: 'CLEAN FINISH FOR BRENER #ufcsaudiarabia' }), { key: 'ufcsaudiarabia', name: 'UFC Saudiarabia', named: false });
assert.strictEqual(F.cardOf({ publisher: 'UFC', title: 'Every Knockout & Submission From UFC Saudi Arabia | UFC Highlights' }).name, 'UFC Saudi Arabia');
assert.strictEqual(F.cardOf({ publisher: 'UFC', title: 'Sergei Pavlovich vs Tallison Teixeira | FULL FIGHT | UFC 335' }).key, 'ufc335');
assert.strictEqual(F.cardOf({ publisher: 'UFC', title: 'Alex Pereira vs Sean Strickland | FULL FIGHT' }), null, 'no card named, no card');
assert.strictEqual(F.cardOf({ publisher: 'PFL', title: 'A vs B | UFC 335' }), null, 'only UFC uploads make UFC cards');
assert.strictEqual(F.cardOf({ publisher: 'UFC on Paramount+', title: 'Mairon Santos head kick KO of Akbar Abdullaev | UFC Saudi Arabia' }).name, 'UFC Saudi Arabia', "UFC's broadcaster channel counts as UFC");
{
 const sat=[{ publisher: 'UFC', title: 'CLEAN FINISH FOR BRENER #ufcsaudiarabia', kind: 'KO / TKO', isFinish: true, date: '2026-12-05', url: 'https://www.youtube.com/watch?v=aaaaaaaaaaa' },
  { publisher: 'UFC on Paramount+', title: 'Mairon Santos head kick KO of Akbar Abdullaev | UFC Saudi Arabia', kind: 'KO / TKO', isFinish: true, pinned: true, date: '2026-12-05', url: 'https://www.youtube.com/watch?v=2YSGIg1bh8U' }];
 const card=F.ufcCards(sat, Date.parse('2026-12-07T00:00:00Z'))[0];
 assert.strictEqual(card && card.finishes[0].pinned, true, 'an owner-pinned finish leads its card');
}
const cards = F.ufcCards(F.pool(feedData, 'mma', now, { shorts: true }), now);
assert.deepStrictEqual(cards.map(c => c.name), ['UFC Saudi Arabia', 'UFC 335'], 'newest card first; the card title takes the full name; cards older than 14 days drop');
assert.deepStrictEqual(cards[0].finishes.map(v => v.title), ['CLEAN FINISH FOR BRENER #ufcsaudiarabia', 'Uran Satybaldiev with the finish! #ufcsaudiarabia'], 'reactions and non-finishes are not finish tiles');
assert.strictEqual(cards[0].reels.length, 1);
assert.deepStrictEqual(cards[0].full.map(v => v.title), ['Roman Kopylov vs Ateba Gautier | FULL FIGHT | UFC Saudi Arabia']);

const html = F.content(feedData, 'mma', now);
assert(!/7 NOVEMBER 2026|UFC VEGAS 124|Walker vs Cortes/i.test(html), 'stale hard-coded feature is gone');
assert(!/Fight film<\/h1>|class="eyebrow"/.test(html), 'no extra Fight film heading or kicker');
const about = html.match(/<details class="ff-about">[\s\S]*?<\/details>/);
assert(about, 'About this film panel exists');
assert(!/<details class="ff-about" open/.test(html), 'About is closed by default');
const outside = html.replace(about[0], '');
assert(!/AU playback|Australian|not verified|Publisher clip/i.test(outside), 'staff text only inside About');
assert(/AU playback/.test(about[0]) && /Updated:/.test(about[0]) && /Sources:/.test(about[0]));
assert(/<h2 class="ff-band-title" id="ff-band-h">UFC Saudi Arabia<\/h2>/.test(html), 'the band leads with the latest UFC card');
assert.strictEqual((html.match(/class="ff-card ff-c-tile"/g) || []).length, 2, 'one tile per finish Short');
assert(/data-ff-card="ufc335"/.test(html), 'a switch to the earlier card');
assert.strictEqual((html.match(/class="ff-card ff-c-big"/g) || []).length, 1, 'the card reel');
assert.strictEqual((html.match(/class="ff-card ff-c-mini"/g) || []).length, 1, 'the card full fight');
assert(!/reacting|Walkout/.test(html), 'Shorts that are not the finish never show');
assert(/More from UFC/.test(html) && /Other promotions/.test(html));
const other = html.slice(html.indexOf('id="ff-other-h"'));
assert(!/data-ff-chip="pub:UFC"/.test(other), 'UFC is not one of the other promotions');
assert(/data-ff-chip="pub:Cage Warriors"/.test(other) && /data-ff-type="finish"[^>]*>Finishes/.test(other));
assert.strictEqual((other.match(/class="ff-card ff-c-grid"/g) || []).length, 2, 'other promotions: the PFL and Cage Warriors clips (the KSW Short stays out)');
assert(!/#shorts|Reakcja/.test(html));
assert(/data-ff-play="vid00000003"/.test(html), 'YouTube clips play in the page');
assert(/aria-label="Play Older finish \| C vs D"/.test(html), 'original title kept in the label');
assert(/href="https:\/\/www\.youtube\.com\/watch\?v=vid00000003"[^>]*>Watch on YouTube/.test(html), 'visible Watch on YouTube link');
assert(/<a class="ff-thumb" href="https:\/\/www\.ufc\.com\/video\/161720" target="_blank"/.test(F.content({ ...data, videos: [videos[8]] }, 'mma', now)), 'publisher clips open on the publisher site');
// Twelve cards, then "More film", on a wall with enough other-promotion clips.
const many = { ...data, videos: Array.from({ length: 20 }, (_, i) => yt('2026-11-1' + (i % 9), `PFL ${i} | P${i} vs Q${i} | HIGHLIGHTS`, { publisher: 'PFL' })) };
const manyHtml = F.content(many, 'mma', now);
assert.strictEqual((manyHtml.match(/class="ff-card ff-c-grid"/g) || []).length, 12, 'first page is 12 cards');
assert(/data-ff-more/.test(manyHtml), 'More film button when more clips exist');
assert(/data-ff-chip="sport:boxing"/.test(F.content(data, 'all', now)), '"all" has a sport chip');
// Boxing: no lead promotion, so the band is its recent finishes, Shorts included, and the wall is all boxing film.
const box = { ...data, videos: [yt('2026-11-23', 'Frazer Clarke KNOCKS OUT Dan Garber in the 2nd round!', { sport: 'boxing', publisher: 'DAZN Boxing', isShort: true, isFinish: true }), videos[6]] };
const boxHtml = F.content(box, 'boxing', now);
assert(/Boxing finishes/.test(boxHtml) && (boxHtml.match(/ff-c-tile/g) || []).length === 1 && /All film/.test(boxHtml) && !/Other promotions/.test(boxHtml));
// Result rows (owner, 6 Dec 2026): the finish for a stoppage, else highlights or the full fight naming both; never unrelated.
const rv = (date, title, extra = {}) => yt(date, title, { sport: 'boxing', category: 'boxing', publisher: 'DAZN Boxing', ...extra });
const rlist = [
  rv('2026-11-23', 'Frazer Clarke KNOCKS OUT Dan Garber in the 2nd round!', { isShort: true, isFinish: true }),
  rv('2026-11-23', 'N3ON was HYPED watching David Benavidez knock out Cieslak!', { isShort: true, isFinish: true }),
  rv('2026-11-23', 'HIGHLIGHTS! | David Benavidez vs Michał Cieślak'),
  rv('2026-11-23', 'FULL CARD HIGHLIGHTS | David Benavidez vs. Michał Cieślak'),
  rv('2026-11-23', 'Tiah-Mai Ayton vs Tori-Ellis Willetts | FULL FIGHT'),
  rv('2026-10-01', 'HIGHLIGHTS | Old Name vs Other Name'),
];
const bout = (a, b, method, date = '2026-11-22') => ({ date, status: 'completed', winner: 0, method, fighters: [{ name: a }, { name: b }] });
let rc = F.clipForResult(bout('Frazer Clarke', 'Dan Garber', 'KO'), rlist);
assert.strictEqual(rc.kind, 'finish'); assert.strictEqual(rc.short, true);
rc = F.clipForResult(bout('David Benavidez', 'Michał Cieślak', 'TKO'), rlist);
assert.deepStrictEqual([rc.kind, rc.video.title], ['highlights', 'HIGHLIGHTS! | David Benavidez vs Michał Cieślak'], 'a reaction Short is not the finish; full-card reels are not this bout');
assert.strictEqual(F.clipForResult(bout('Tiah Mai Ayton', 'Tori-Ellis Willetts', 'unanimous decision'), rlist).kind, 'full');
assert.strictEqual(F.clipForResult(bout('Old Name', 'Other Name', 'KO', '2026-11-22'), rlist), null, 'outside the 14-day window');
assert.strictEqual(F.clipForResult(bout('Someone Else', 'Dan Garber', 'KO'), rlist), null, 'the finish must name the winner');
// Classic stoppages: four a day, rotating through the register; "More classics" moves on four.
assert.deepStrictEqual(F.classicPick([1, 2, 3, 4, 5, 6, 7, 8, 9], 0, 86400000 * 2), [9, 1, 2, 3]);
assert.deepStrictEqual(F.classicPick([1, 2, 3, 4, 5, 6, 7, 8, 9], 4, 86400000 * 2), [4, 5, 6, 7]);
assert.deepStrictEqual(F.classicPick([1, 2], 0, 0), [1, 2]);
assert.deepStrictEqual(F.classicPick([], 0, 0), []);
assert(/data-ff-classic/.test(html) && !/data-ff-classic/.test(F.content(data, 'boxing', now)), 'the strip is on MMA, not boxing');
// Analysis reuses the tile with the bout as its caption (owner, 6 Dec 2026).
const named = F.tile(videos[3], { name: 'E Winner', meta: 'Stopped F · round 2' });
assert(/class="ff-card ff-c-tile"/.test(named) && /ff-tile-name">E Winner</.test(named) && /ff-tile-meta">Stopped F · round 2</.test(named) && /data-ff-play="vid00000004"/.test(named));
// The player is the privacy-enhanced one and is only built on tap.
assert(src.includes("'https://www.youtube-nocookie.com/embed/'+id+'?autoplay=1"));
assert(src.includes("'autoplay; encrypted-media; picture-in-picture'") && src.includes("'allowfullscreen'"));
assert(!/<iframe/.test(html), 'no iframe until the reader taps');
console.log('fight film wall: ok');
