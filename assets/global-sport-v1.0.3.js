/* BEFN sport areas (owner decision, 23 Nov 2026: sport first, then section).
   The sport is the area you are in: Boxing or MMA here, Sumo on its own pages. There is no all-sports
   page any more (owner, 2 Dec 2026: the front page is retired). Opening the site itself (no route, "#home",
   or the installed app's start address) shows the reader's last sport's Overview: Boxing or MMA here, or
   Sumo's Overview (sumo.html) when Sumo was the last sport (assets/sumo-site-nav.js records it); MMA on a
   first visit. This runs in <head>, so the choice is made before anything is drawn.
   Grappling is hidden from the navigation for now (owner: a separate project).
   This only selects local views; it does not change any data polling, workflows or endpoints.
   The sport is also kept in the address as ?sport=mma or ?sport=boxing (before the #), so a
   shared or reopened link shows the same sport (QA audit D02, 25 Nov 2026). Routes after the # are
   unchanged, and the browser keeps the query through every '#…' navigation. A link without ?sport
   falls back to the last sport. Old values ("all", from the retired front page) count as no choice. */
(() => {
 'use strict';
 const KEY='befn-selected-sport-v1.0.3';
 /* The reader's last sport (owner, 28 Nov 2026; MMA on a first visit): boxing, mma or sumo. */
 const LAST_KEY='befn-last-sport-v1';
 const allowed=new Set(['boxing','mma']);
 const NAMES={boxing:'Boxing',mma:'MMA'};
 const read=k=>{try{return localStorage.getItem(k)}catch(_){return null}};
 const savedLast=read(LAST_KEY),savedKey=read(KEY);
 const fromURL=(()=>{try{return new URLSearchParams(location.search).get('sport')}catch(_){return null}})();
 /* The site itself, rather than a section: no route, "#home" (old front-page links, the installed app). */
 const landing=!location.hash||location.hash==='#'||location.hash==='#home';
 /* A reader whose last sport is Sumo opens Sumo's Overview. Only when nothing asks for Boxing or MMA. */
 if(landing&&!allowed.has(fromURL)&&(fromURL==='sumo'||savedLast==='sumo')){
  /* Nothing of this page is shown while the browser moves on (a second at most, in case it does not). */
  try{location.replace('sumo.html#home');const r=document.documentElement;r.style.visibility='hidden';setTimeout(()=>{r.style.visibility=''},1500);}catch(_){}
 }
 let last=allowed.has(savedLast)?savedLast:allowed.has(savedKey)?savedKey:'mma';
 /* A sport in the address wins over the saved choice, and becomes the saved choice. */
 let value=allowed.has(fromURL)?fromURL:last;
 if(savedKey!==value){try{localStorage.setItem(KEY,value)}catch(_){}}
 function remember(v){if(!allowed.has(v))return;last=v;try{localStorage.setItem(LAST_KEY,v)}catch(_){}}
 /* Sumo's News tab is index.html#news/sumo: reading it keeps Sumo as the last sport. */
 if(!/^#news\/sumo/.test(location.hash))remember(value);
 function writeURL(){
  try{
   const url=new URL(location.href);
   url.searchParams.set('sport',value);
   const next=url.pathname+url.search+url.hash;
   if(next!==location.pathname+location.search+location.hash)history.replaceState(history.state,'',next);
  }catch(_){}
 }
 writeURL();
 try{document.documentElement.dataset.befnArea=value}catch(_){}
 function refreshUI(){
  if(!document.body)return;
  document.body.dataset.befnSport=value;
  document.documentElement.dataset.befnArea=value;
  document.querySelectorAll('.sh [data-area],[data-area-row] [data-area]').forEach(link=>{
   if(link.dataset.area===value)link.setAttribute('aria-current','true');
   else link.removeAttribute('aria-current');
  });
  document.querySelectorAll('[data-area-name]').forEach(el=>{el.textContent=NAMES[value]});
 }
 function set(next){
  if(!allowed.has(next)||next===value)return;
  value=next;
  try{localStorage.setItem(KEY,next)}catch(_){}
  remember(next);
  writeURL();
  refreshUI();
  document.dispatchEvent(new CustomEvent('befn:sport-change',{detail:{sport:value}}));
 }
 /* Choosing a sport enters that area at its Overview, or at the route a link names (the Overview's
    "Also this week" line opens the other sport's Fights page). */
 function enter(area,hash){
  const to=hash||'#home';
  const sameRoute=location.hash===to||(to==='#home'&&location.hash==='');
  if(area===value){if(!sameRoute)location.hash=to;return}
  if(!sameRoute)history.replaceState(null,'',to);
  set(area);
 }
 window.BEFNSport=Object.freeze({get:()=>value,last:()=>last,set,enter,options:[...allowed],name:v=>NAMES[v||value]});
 document.addEventListener('click',event=>{
  if(event.metaKey||event.ctrlKey||event.shiftKey)return;
  /* The logo opens the current sport's Overview: "#home" here, or Sumo's while reading Sumo news. */
  const home=event.target.closest?.('a[data-home]');
  if(home&&/^#news\/sumo/.test(location.hash)){event.preventDefault();location.href='sumo.html#home';return}
  const link=event.target.closest?.('[data-area]');
  if(link&&allowed.has(link.dataset.area)){
   const hash=/^#[a-z0-9/_-]+$/i.test(link.dataset.areaHash||'')?link.dataset.areaHash:'';
   event.preventDefault();enter(link.dataset.area,hash);return;
  }
  const btn=event.target.closest?.('button[data-sport-value]');
  if(btn){set(btn.dataset.sportValue)}
 });
 document.addEventListener('DOMContentLoaded',refreshUI);
 window.addEventListener('storage',event=>{
  if(event.key===KEY&&allowed.has(event.newValue)&&value!==event.newValue){
   value=event.newValue;writeURL();refreshUI();
   document.dispatchEvent(new CustomEvent('befn:sport-change',{detail:{sport:value}}));
  }
 });
})();
