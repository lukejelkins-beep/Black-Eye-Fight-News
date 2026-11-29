import { readFileSync } from 'node:fs';

const sources = {
  WBA: 'https://www.wbaboxing.com/current-wba-champions',
  WBC: 'https://wbcboxing.com/en/ratings-en/',
  IBF: 'https://www.ibf-usba-boxing.com/champions/',
  WBO: 'https://wboboxing.com/male-champions/',
  Ring: 'https://www.ringmagazine.com/'
};
const ledger = JSON.parse(readFileSync('qa/boxing-editorial-review.json', 'utf8'));
const nextPolicy = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
const today = new Date().toISOString().slice(0, 10);
let due = false;
const label = input => String(input ?? '').replace(/[|\r\n]/g, ' ');
const sourceLine = readFileSync('assets/app-inline-1.js', 'utf8').split('\n', 1)[0];
const data = JSON.parse(sourceLine.replace(/^window\.COMBAT_DATA\s*=\s*/, '').replace(/;$/, ''));

console.log('# Weekly boxing editorial review\n\nOwner: site editor. Check confirmed title changes and roster changes after major cards as well.\n');
for (const [track, stamp] of Object.entries({
  Titleholders: ledger.titleholdersLastReviewedOn,
  Roster: ledger.rosterLastReviewedOn
})) {
  const current = /^\d{4}-\d{2}-\d{2}$/.test(stamp ?? '') && stamp >= nextPolicy && stamp <= today;
  console.log('- ' + track + (current ? ' reviewed ' + stamp : ' review due (last complete review: ' + (stamp || 'unrecorded') + ')'));
  due ||= !current;
}

console.log('\n## Published titleholders\n');
console.log('| Division | ' + Object.entries(sources).map(([org,url]) => '[' + org + '](' + url + ')').join(' | ') + ' |');
console.log('|---|---|---|---|---|---|');
for (const division of data.champions.boxing) {
  const cells = Object.keys(sources).map(org => (division.belts[org] || []).map(item =>
    [item.name, item.status].map(label).join(' ').trim()).join('<br>') || '—');
  console.log('| ' + label(division.division) + ' | ' + cells.join(' | ') + ' |');
}

console.log('\n## Published roster for review\n\n| Boxer | Category | Division | Record |\n|---|---|---|---|');
for (const fighter of data.fighters.filter(item => item.sport === 'Boxing')) {
  console.log('| ' + [fighter.name, fighter.category, fighter.division, fighter.record].map(label).join(' | ') + ' |');
}
if (due && !process.argv.includes('--report-only')) process.exitCode = 1;
