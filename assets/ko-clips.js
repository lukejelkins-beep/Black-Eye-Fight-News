/* UFC finish clips (owner, 6-7 Dec 2026). 177 silent MP4 clips with WebP stills, listed in data/ufc-ko-clips.json (rights and
 * method: docs/design/IMAGE-GUIDE.md, "UFC knockout clips"): 135 knockouts in assets/img/ufc-ko/ (100 from "BEST UFC KNOCKOUTS",
 * 35 vintage) and 42 submissions in assets/img/ufc-sub/ (finish: "sub", from "1 HOUR of the GREATEST SUBMISSIONS").
 *
 * Playback, the owner's words: "Or can it autoplay once then stop and play if tapped again". A clip plays once, silent,
 * when at least 60% of it is on screen, then goes back to its still; tapping plays it again. With prefers-reduced-motion
 * nothing plays by itself: the still shows with a play button.
 *
 * Mounting a clip anywhere (for example a Fight Film strip):
 *   BEFNKoClips.load().then(() => {
 *     const clip = BEFNKoClips.forBout({ winner: 'Dustin Poirier', loser: 'Conor McGregor', date: '2021-01-24' });
 *     if (clip) host.insertAdjacentHTML('beforeend', BEFNKoClips.html(clip));
 *   });
 * The figure wires itself as soon as it is in the page (a MutationObserver here), so there is nothing else to call.
 * Other lookups: BEFNKoClips.all() (both kinds), knockouts(), submissions(), forFighter(slugOrName) (the finishes they won,
 * newest first), techniques('ko'|'sub'). isSub(clip) tells the two apart.
 * html(clip, {caption:false}) drops the caption, {credit:false} the "Footage: UFC" line when a section credits it once.
 *
 * Placements: the fighter profile's Overview ("Knockouts" and "Submissions", into [data-befn-ko-slot], from fighter-profile-a.js)
 * and the UFC Analysis page ("Classic knockouts" and "Classic submissions" by technique, into [data-ko-techniques], from
 * fight-analysis.js). Fight Film's "Classic knockouts" strip uses knockouts() only. */
(function(root){
 const URL_='data/ufc-ko-clips.json?v=20261207-sub1';
 const fold=s=>String(s==null?'':s).normalize('NFKD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
 const key=s=>fold(s).replace(/-/g,'');
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
 const SAFE=/^assets\/img\/ufc-(ko|sub)\/[a-z0-9-]+\.(mp4|webp)$/;
 const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
 // Technique groups for the Analysis chips, in this order; anything else is "Other".
 const GROUPS=[['punches','Punches',['Punches']],['head-kick','Head kicks',['Head kick']],['knee','Knees',['Knee','Flying knee']],
  ['spinning','Spinning strikes',['Spinning strike']],['elbow','Elbows',['Elbow']],['other','Slams and body shots',['Slam','Body shot','Front kick']]];
 const SUB_GROUPS=[['rnc','Rear-naked chokes',['Rear-naked choke']],['guillotine','Guillotines',['Guillotine choke']],
  ['triangle','Triangles',['Triangle choke','Arm-triangle choke']],['choke','Other chokes',["D'Arce choke",'Anaconda choke','Von Flue choke','North-south choke']],
  ['arm','Armbars and kimuras',['Armbar','Triangle armbar','Kimura']],['leg','Leg locks and twisters',['Kneebar','Calf slicer','Twister','Suloev stretch']]];
 const isSub=c=>!!c&&c.finish==='sub';

 let reg=null,loading=null;
 function valid(d){return d&&d.schema===1&&Array.isArray(d.clips)?d.clips.filter(c=>c&&SAFE.test(c.video||'')&&SAFE.test(c.still||'')):null;}
 function use(d){reg=valid(d)||[];reg.sort((a,b)=>String(b.date).localeCompare(String(a.date)));return reg;}
 function load(){
  if(reg)return Promise.resolve(reg);
  if(loading)return loading;
  if(typeof fetch!=='function')return Promise.resolve([]);
  return loading=fetch(URL_).then(r=>r.ok?r.json():null).catch(()=>null).then(use);
 }
 const all=()=>reg||[];
 const knockouts=()=>all().filter(c=>!isSub(c));
 const submissions=()=>all().filter(isSub);
 function forFighter(who){
  const k=key(who);if(!k)return [];
  return all().filter(c=>key(c.winnerSlug)===k||key(c.winner)===k);
 }
 function forBout(b){
  if(!b)return null;
  const w=key(b.winner),l=key(b.loser);
  return all().find(c=>(key(c.winner)===w||key(c.winnerSlug)===w)&&(key(c.loser)===l||key(c.loserSlug)===l)&&(!b.date||c.date===b.date))||null;
 }
 const groupOf=(c,G)=>(G.find(g=>g[2].includes(c.technique))||G[G.length-1])[0];
 function techniques(kind){
  const sub=kind==='sub',G=sub?SUB_GROUPS:GROUPS,list=sub?submissions():knockouts();
  return G.map(([id,label])=>({id,label,clips:list.filter(c=>groupOf(c,G)===id)})).filter(g=>g.clips.length);
 }
 const surname=n=>{const p=String(n||'').trim().split(/\s+/);return p.length>1?p.slice(1).join(' '):p[0]||'';};
 const when=d=>{const m=/^(\d{4})-(\d\d)/.exec(d||'');return m?MONTHS[+m[2]-1]+' '+m[1]:'';};
 const eventShort=e=>{const s=String(e||'').trim(),p=s.split(':')[0].trim();return /^UFC \d+$/.test(p)?p:s;};
 function title(c){return c.winner+' def. '+c.loser;}
 function detail(c){return [c.method,c.round?'R'+c.round+(c.time?' '+c.time:''):'',eventShort(c.event),when(c.date)].filter(Boolean).join(' · ');}
 /* One clip as a <figure>. o.caption (default true), o.credit (default true), o.who: 'both' (default) or 'opponent'
    ("def. Conor McGregor", for a fighter's own profile). */
 function html(c,o){
  if(!c||!SAFE.test(c.video||'')||!SAFE.test(c.still||''))return '';
  o=o||{};
  const name=o.who==='opponent'?'def. '+c.loser:title(c);
  const what=isSub(c)?'submission':'knockout';
  return '<figure class="befn-ko" data-ko-clip="'+esc(c.id)+'">'+
   '<div class="befn-ko-media">'+
    '<video muted playsinline preload="none" disablepictureinpicture width="640" height="360" poster="'+esc(c.still)+'" src="'+esc(c.video)+'"'+
     ' aria-label="'+esc(title(c)+', '+c.method+(c.event?', '+eventShort(c.event):''))+'"></video>'+
    '<button type="button" class="befn-ko-play" data-ko-name="'+esc(title(c))+'" data-ko-what="'+what+'" aria-label="Play the '+what+': '+esc(title(c))+'"><i aria-hidden="true"></i></button>'+
   '</div>'+
   (o.caption===false?'':'<figcaption><b>'+esc(name)+'</b><small>'+esc(detail(c))+'</small>'+(o.credit===false?'':'<small class="befn-ko-credit">Footage: UFC</small>')+'</figcaption>')+
   '</figure>';
 }

 // ---------- player ----------
 const reduced=()=>!!(root.matchMedia&&root.matchMedia('(prefers-reduced-motion: reduce)').matches);
 function show(fig,playing){
  fig.classList.toggle('is-playing',playing);
  const b=fig.querySelector('.befn-ko-play');
  if(b)b.setAttribute('aria-label',(playing?'Stop':fig.dataset.koPlayed?'Replay':'Play')+' the '+(b.dataset.koWhat||'knockout')+': '+(b.dataset.koName||''));
 }
 function play(fig){
  const v=fig.querySelector('video');if(!v)return;
  fig.dataset.koPlayed='1';show(fig,true);
  const p=v.play();
  if(p&&p.catch)p.catch(()=>show(fig,false));
 }
 function stop(fig){
  const v=fig.querySelector('video');if(!v)return;
  v.pause();
  // load() puts the poster (the still) back rather than leaving the last frame.
  v.load();
  show(fig,false);
 }
 let seen=null;
 function wire(fig){
  if(fig.dataset.koWired)return;fig.dataset.koWired='1';
  const v=fig.querySelector('video');if(!v)return;
  v.addEventListener('ended',()=>stop(fig));
  v.addEventListener('error',()=>show(fig,false));
  fig.querySelector('.befn-ko-media').addEventListener('click',e=>{e.preventDefault();fig.classList.contains('is-playing')?stop(fig):play(fig);});
  if(reduced()||typeof IntersectionObserver==='undefined')return;
  seen=seen||new IntersectionObserver(entries=>{
   for(const e of entries){
    if(!e.isIntersecting||e.intersectionRatio<0.6)continue;
    seen.unobserve(e.target);
    if(!e.target.dataset.koPlayed&&!reduced())play(e.target);
   }
  },{threshold:[0.6]});
  seen.observe(fig);
 }
 function wireAll(scope){(scope||root.document).querySelectorAll('.befn-ko:not([data-ko-wired])').forEach(wire);}

 // ---------- placements ----------
 /* Fighter profile Overview: the knockouts and submissions this fighter won. Safe to call on every redraw. */
 function profileSec(list,one,many,label){
  if(!list.length)return '';
  return '<section class="befn-pa-sec befn-ko-sec" aria-label="'+label+'"><h3>'+(list.length===1?one:many)+
   ' <small>from the UFC\'s highlight reels</small></h3><div class="befn-ko-grid'+(list.length===1?' is-one':'')+'">'+
   list.map(c=>html(c,{who:'opponent',credit:false})).join('')+'</div><p class="befn-ko-foot">Footage: UFC</p></section>';
 }
 function decorateProfile(dialog){
  const slot=dialog&&dialog.querySelector('[data-befn-ko-slot]');
  const name=((dialog&&dialog.querySelector('.befn-pa-who h2'))||{}).textContent||'';
  if(!slot||!name.trim())return;
  if(!reg){load().then(()=>{if(dialog.open!==false)decorateProfile(dialog);});return;}
  const k=key(name);
  if(slot.dataset.koFor===k)return;
  slot.dataset.koFor=k;
  const list=forFighter(name);
  slot.innerHTML=profileSec(list.filter(c=>!isSub(c)),'Knockout','Knockouts','Knockouts')+profileSec(list.filter(isSub),'Submission','Submissions','Submissions');
 }
 /* UFC Analysis: "Classic knockouts" and "Classic submissions", each by technique. */
 const SHOW=4;
 const SETS={ko:['Classic knockouts','From the UFC\'s knockout reels, UFC 1 to today, by how they ended'],
  sub:['Classic submissions','From the UFC\'s submission reel, by the hold that ended it']};
 function techniquesHTML(active,more,kind){
  kind=kind==='sub'?'sub':'ko';
  const groups=techniques(kind);if(!groups.length)return '';
  const g=groups.find(x=>x.id===active)||groups[0];
  const list=more?g.clips:g.clips.slice(0,SHOW);
  return '<section class="sov-blk befn-ko-tech" aria-label="'+SETS[kind][0]+'">'+
   '<div class="sov-hd"><h2>'+SETS[kind][0]+'</h2></div><p class="sov-sub">'+SETS[kind][1]+'</p>'+
   '<div class="befn-ko-chips" role="group" aria-label="'+(kind==='sub'?'Submission hold':'Finishing technique')+'">'+groups.map(x=>'<button type="button" data-ko-tech="'+x.id+'" aria-pressed="'+(x.id===g.id)+'"'+
    (x.id===g.id?' class="is-on"':'')+'>'+esc(x.label)+' <span>'+x.clips.length+'</span></button>').join('')+'</div>'+
   '<div class="befn-ko-grid">'+list.map(c=>html(c,{credit:false})).join('')+'</div>'+
   (g.clips.length>SHOW&&!more?'<button type="button" class="befn-ko-more" data-ko-more="'+g.id+'">Show all '+g.clips.length+'</button>':'')+
   '<p class="befn-ko-foot">Footage: UFC</p></section>';
 }
 function fillTechniques(scope){
  const host=scope&&scope.querySelector('[data-ko-techniques]');
  if(!host||host.dataset.koFilled)return;
  host.dataset.koFilled='1';
  load().then(()=>{if(host.isConnected)host.innerHTML=['ko','sub'].map(k=>'<div data-ko-set="'+k+'">'+techniquesHTML(null,false,k)+'</div>').join('');});
 }
 if(root.document){
  root.document.addEventListener('click',e=>{
   const t=e.target.closest&&e.target.closest('[data-ko-tech],[data-ko-more]');
   if(!t)return;
   const host=t.closest('[data-ko-set]');if(!host)return;
   e.preventDefault();
   const id=t.getAttribute('data-ko-tech')||t.getAttribute('data-ko-more');
   host.innerHTML=techniquesHTML(id,!!t.getAttribute('data-ko-more'),host.getAttribute('data-ko-set'));
   const back=host.querySelector(t.hasAttribute('data-ko-more')?'.befn-ko-grid .befn-ko:nth-child('+(SHOW+1)+') .befn-ko-play':'[data-ko-tech="'+id+'"]');
   if(back)back.focus&&back.focus();
  });
  if(typeof MutationObserver!=='undefined')new MutationObserver(()=>wireAll()).observe(root.document.documentElement,{subtree:true,childList:true});
  if(root.document.readyState==='loading')root.document.addEventListener('DOMContentLoaded',()=>wireAll());else wireAll();
 }
 const api={load,all,knockouts,submissions,isSub,forFighter,forBout,techniques,html,detail,decorateProfile,fillTechniques,techniquesHTML,_use:use};
 root.BEFNKoClips=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
