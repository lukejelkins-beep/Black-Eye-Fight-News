/* One icon for every credential on a fighter profile (owner, 11 Dec 2026: "all credentials listed on fighter
   profiles need a fitting, cool, visual, effective icon").
   The icon names the sport or the honour; the words beside it still say what was won, so every icon is decorative
   (aria-hidden). 24 x 24 outline strokes like assets/nav-icons.js; size and colour come from the CSS around it
   (assets/credential-icons.css). Only two fills: a belt's real colour (BJJ and judo rank belts, like flags keep their
   real colours) and the rank bar on it. No emoji, no gold.
   Used by assets/fighter-credentials.js (chips, Honours, Credentials), assets/fighter-profile-a.js (boxing world
   titles) and assets/sumo.js (championships and special prizes). */
(function(root){
 'use strict';
 const P={
  // Wrestling: the singlet.
  wrestling:'<path d="M8.5 3v3.2c0 1.7-1.6 2.7-1.6 4.8v6.6L6 21h4.6l1.4-3 1.4 3H18l-.9-3.4V11c0-2.1-1.6-3.1-1.6-4.8V3"/><path d="M8.5 6.6c1.8 2.3 5.2 2.3 7 0"/>',
  // Brazilian jiu-jitsu: the rank belt, knotted, with its bar (filled in the belt's colour).
  bjj:'<path class="ci-belt" d="M2 9h20v4H2z"/><path class="ci-bar" d="M16.5 9h3v4h-3z"/><path class="ci-belt" d="M10 7.5h4v7h-4z"/><path d="m10.6 14.5-2.1 6.5M13.4 14.5l2.1 6.5"/>',
  // Submission grappling (ADCC and the like): two hands locked in a grip.
  grappling:'<path d="M2.5 14H9a3.5 3.5 0 0 0 0-7H6.5"/><path d="M21.5 10H15a3.5 3.5 0 0 0 0 7h2.5"/><path d="M2.5 10.5h3M21.5 13.5h-3"/>',
  // Judo: the judogi, crossed lapels and belt.
  judo:'<path d="M8 3 4 6.5l2.2 4L8 9.6V21h8V9.6l1.8.9 2.2-4L16 3z"/><path d="m8 3 4 7 4-7"/><path class="ci-belt" d="M8 14h8v2.5H8z"/>',
  // Sambo: the kurtka, with its shoulder wings and the belt running through them.
  sambo:'<path d="M8 4 4.5 7l1.8 3.4L8 9.8V20h8V9.8l1.7.6L19.5 7 16 4z"/><path d="m8 4 4 5 4-5"/><path d="M5.2 8.6 8 7.2M18.8 8.6 16 7.2"/><path d="M5.5 15h13M14 15l1.2 3.5"/>',
  // Kickboxing (and Sanda): the shin guard with its instep.
  kickboxing:'<path d="M9 3h5.5v9.5l3.8 3.3c1 .9.4 2.7-1 2.7H9.5A2.5 2.5 0 0 1 7 16V5a2 2 0 0 1 2-2z"/><path d="M7 8h7.5M7 12h7.5"/>',
  // Muay Thai: the mongkol headband and its tail.
  muaythai:'<ellipse cx="12" cy="9" rx="8.5" ry="4"/><path d="M5.2 11.4c3 2.3 10.6 2.3 13.6 0"/><path d="m12 13.3-1.6 7.7M12 13.3l1.9 7.4"/>',
  // Boxing: the glove.
  boxing:'<path d="M7 18v-2.6A5.5 5.5 0 0 1 5 11V8a5 5 0 0 1 5-5h2.5A5.5 5.5 0 0 1 18 8.5V13a5 5 0 0 1-2 4v1"/><path d="M5 11a2.5 2.5 0 0 0 5 0V9"/><rect x="6.5" y="18" width="10" height="3" rx="1"/>',
  // Amateur MMA: the open-finger glove.
  mma:'<path d="M6 10h12v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4z"/><path d="M7.5 10V6.5M10.5 10V5.5M13.5 10V5.5M16.5 10V6.5M6 13h12"/><path d="M7 19v2h10v-2"/>',
  // Professional MMA titles outside the UFC: the cage.
  cage:'<path d="M8.3 3h7.4L21 8.3v7.4L15.7 21H8.3L3 15.7V8.3z"/><path d="M12 3v18M3 12h18"/>',
  // Pankration: the laurel wreath of the ancient games.
  pankration:'<path d="M8.5 20.5C4.8 18.6 3.2 14.3 4.4 9.5"/><path d="M15.5 20.5c3.7-1.9 5.3-6.2 4.1-11"/><path d="M4.3 12.6c-1.6-.3-2.4-1.6-2.3-3 1.5.2 2.4 1.6 2.3 3zM5.3 16.4c-1.6.1-2.8-.9-3.1-2.3 1.5-.2 2.8.8 3.1 2.3zM5.2 9.4C4 8.3 4 6.8 4.8 5.7c1.1 1 1.2 2.6.4 3.7zM19.7 12.6c1.6-.3 2.4-1.6 2.3-3-1.5.2-2.4 1.6-2.3 3zM18.7 16.4c1.6.1 2.8-.9 3.1-2.3-1.5-.2-2.8.8-3.1 2.3zM18.8 9.4c1.2-1.1 1.2-2.6.4-3.7-1.1 1-1.2 2.6-.4 3.7z"/>',
  // Taekwondo: the kick target paddle.
  taekwondo:'<path d="M12 3c3.2 0 5.5 2.3 5.5 5.5S15.2 15 12 15s-5.5-3.3-5.5-6.5S8.8 3 12 3z"/><path d="M12 3v12M10.5 15h3v6h-3z"/>',
  // Karate and the other striking arts (kyokushin, kenpo, tang soo do, kudo, kung fu, hand-to-hand): the fist.
  karate:'<path d="M6 10V8.5a1.5 1.5 0 0 1 3 0V10M9 9.5v-2a1.5 1.5 0 0 1 3 0V10M12 9.5v-2a1.5 1.5 0 0 1 3 0V10"/><path d="M15 10V8.5a1.5 1.5 0 0 1 3 0V14a6 6 0 0 1-6 6h-1a5 5 0 0 1-5-5v-5"/><path d="M6 12h6.5a1.5 1.5 0 0 1 0 3H10"/>',
  // Athletics: the stopwatch.
  athletics:'<circle cx="12" cy="13.5" r="7"/><path d="M12 13.5V10M10 2.5h4M12 2.5v4M18 7l1.5-1.5"/>',
  // A world title in boxing: a championship belt in outline (not the UFC's belt picture, which stays the UFC's).
  title:'<path d="M2 9.5h3.5v5H2zM18.5 9.5H22v5h-3.5z"/><path d="M5.5 10.5H8M5.5 13.5H8M16 10.5h2.5M16 13.5h2.5"/><circle cx="12" cy="12" r="4.5"/><path d="m12 9.6.8 1.6 1.7.2-1.3 1.2.4 1.7-1.6-.9-1.6.9.4-1.7-1.3-1.2 1.7-.2z"/>',
  // Sumo: the Emperor's Cup (a top-division championship).
  trophy:'<path d="M7 3.5h10v5.5a5 5 0 0 1-10 0z"/><path d="M7 5.5H4.5a2.5 2.5 0 0 0 2.7 4.3M17 5.5h2.5a2.5 2.5 0 0 1-2.7 4.3"/><path d="M12 14v3.5M9 17.5h6V21H9z"/>',
  // Sumo special prizes: Outstanding Performance (the star), Fighting Spirit (the flame), Technique (the target).
  star:'<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  flame:'<path d="M12 21a6 6 0 0 0 6-6c0-3.6-2.6-5.6-3.6-9.5-1.5 2-2.1 3.7-2.1 5.3-1-.9-1.8-2.2-2-3.6C8.2 9.5 6 12 6 15a6 6 0 0 0 6 6z"/><path d="M12 21a2.5 2.5 0 0 1-2.5-2.5c0-1.6 1.3-2.4 2.5-4.2 1.2 1.8 2.5 2.6 2.5 4.2A2.5 2.5 0 0 1 12 21z"/>',
  target:'<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>',
  // Anything else: a medal on its ribbon.
  medal:'<path d="M8 3h8l-2.6 6.2h-2.8z"/><circle cx="12" cy="15" r="5.5"/>'
 };
 // The sport or credential kind -> icon. Kinds: the programme's discipline keys, "other:<sport>" cards, the older
 // source-linked kinds in fighter-insights.js, and sport names from official results.
 const KIND={wrestling:'wrestling',ncaa:'wrestling','wrestling (greco-roman)':'wrestling','greco-roman':'wrestling','freestyle wrestling':'wrestling',
  bjj:'bjj','brazilian jiu-jitsu':'bjj','jiu-jitsu':'bjj',
  grappling:'grappling',adcc:'grappling','submission grappling':'grappling',
  judo:'judo','olympic-judo':'judo',
  sambo:'sambo','combat sambo':'sambo',
  kickboxing:'kickboxing',wushu:'kickboxing',sanda:'kickboxing',sanshou:'kickboxing',
  'muay thai':'muaythai',muaythai:'muaythai',
  boxing:'boxing','golden-gloves':'boxing',olympics:'boxing',champion:'title',title:'title',
  mma:'mma','amateur mma':'mma','pro mma':'cage','professional mma':'cage',
  pankration:'pankration',taekwondo:'taekwondo','tae kwon do':'taekwondo',
  karate:'karate','kyokushin karate':'karate',kyokushin:'karate','kenpo karate':'karate',kenpo:'karate','tang soo do':'karate',
  kudo:'karate','kung fu':'karate','hand-to-hand combat':'karate',
  athletics:'athletics',
  yusho:'trophy',makuuchi:'trophy','shukun-sho':'star','kanto-sho':'flame','gino-sho':'target'};
 // label: the chip or card wording, so a kickboxing card that is all Muay Thai shows the mongkol.
 function keyFor(kind,label){
  const k=String(kind||'').toLowerCase().replace(/^other:/,'').trim();
  const l=String(label||'').toLowerCase();
  if(k==='kickboxing'||k==='muaythai'){
   if(/muay thai/.test(l)&&!/kickboxing|sanda/.test(l))return 'muaythai';
   return KIND[k];
  }
  if(KIND[k])return KIND[k];
  if(P[k])return k;
  // Free wording ("other:kyokushin karate", a body name): the first known sport it names.
  for(const [word,key] of Object.entries(KIND))if(word.length>3&&l.includes(word))return key;
  for(const [word,key] of Object.entries(KIND))if(word.length>3&&k.includes(word))return key;
  return 'medal';
 }
 // A rank belt's real colour, read from the wording ("BJJ black belt", "Judo brown belt"); the same colours
 // fighter-insights.js used for the older belt credentials. The bar on a black belt is the blood red.
 const BELT={white:'#ececec',blue:'#2875cf',purple:'#843fc8',brown:'#89512d',black:'#181a1e'};
 function beltOf(text){
  const m=/\b(white|blue|purple|brown|black)\s+belt\b/i.exec(String(text||''));
  return m?m[1].toLowerCase():'';
 }
 const svg=key=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" focusable="false" aria-hidden="true">'+(P[key]||P.medal)+'</svg>';
 // The medallion (owner's pick, 11 Dec 2026, "Medallions"): the icon struck on a coin, a solid rim and a dotted inner
 // ring. The face takes --ci-face (none by default); a claimed or reported line dashes the rim in CSS (.ci-rim).
 // Chips and the small badges on medal pictures keep the bare icon (svg above): a coin that small is only noise.
 const coin=key=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" focusable="false" aria-hidden="true">'+
  '<circle class="ci-rim" cx="12" cy="12" r="10.75" stroke-width="1.5" style="fill:var(--ci-face,none)"/>'+
  '<circle class="ci-dots" cx="12" cy="12" r="8.6" stroke-width=".9" stroke-dasharray=".1 1.9"/>'+
  '<g transform="translate(6.5 6.5) scale(.458)" stroke-width="3.8">'+(P[key]||P.medal)+'</g></svg>';
 // One icon. cls: extra classes for where it sits (a chip, a tile, a badge on a medal). tag: 'i' where the icon sits
 // inside a label span and must not read as a span of its own (the sumo career strip, whose labels are its spans).
 // coin: true for the medallion (Honours, Credentials, boxing titles, sumo).
 function iconHTML(kind,{label='',belt='',cls='',tag='span',coin:asCoin=false}={}){
  const key=keyFor(kind,label);
  const b=(key==='bjj'||key==='judo')?(belt||beltOf(label)):'';
  const style=b&&BELT[b]?' style="--ci-belt:'+BELT[b]+';--ci-bar:'+(b==='black'?'#b3001b':'#14181c')+'"':'';
  const t=tag==='i'?'i':'span';
  return '<'+t+' class="befn-ci'+(asCoin?' is-coin':'')+(cls?' '+cls:'')+'" data-ci="'+key+'"'+(b?' data-ci-belt="'+b+'"':'')+style+' aria-hidden="true">'+(asCoin?coin(key):svg(key))+'</'+t+'>';
 }
 const api=Object.freeze({paths:Object.freeze(P),keyFor,beltOf,svg,coin,iconHTML,BELT:Object.freeze(BELT)});
 root.BEFNCredIcons=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
