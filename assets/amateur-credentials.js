/* Official amateur and national-team results on UFC profiles (owner approved option A, 25 Nov 2026).
 * Data: data/ufc-amateur-credentials.json, built offline from verified research by scripts/build-amateur-credentials.mjs.
 * Since 30 Nov 2026 (owner: "move it to overview - remove repetition and make it clear") this file only loads the data
 * and draws one result row; assets/fighter-credentials.js puts the rows inside the matching discipline card of the
 * Credentials section and turns the badges into header chips, so no achievement is shown twice. */
(function(){
 'use strict';
 const DATA_URL='data/ufc-amateur-credentials.json?v=20261130-cr2';
 let data=null,loading=null;
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const safeURL=u=>/^https:\/\//i.test(u||'')?u:'';
 const slugOf=f=>f?.statsSlug||String(f?.name||'').normalize('NFKD').replace(/[̀-ͯ]/g,'').toLowerCase()
  .replace(/['’.]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
 const MEDALS={gold:'Gold',silver:'Silver',bronze:'Bronze'};
 // A url() inside a custom property is resolved against the stylesheet that reads it (the bundled assets/site.*.css),
 // so a page-relative path became /assets/assets/... and 404'd. Resolve it against the page instead.
 const maskURL=p=>typeof document!=='undefined'&&document.baseURI?new URL(p,document.baseURI).href:p;
 const BELTS=['white','blue','purple','brown','black'];

 function load(){
  if(data||loading)return loading||Promise.resolve(data);
  if(typeof fetch!=='function'){data={fighters:{}};return Promise.resolve(data);}
  loading=fetch(DATA_URL).then(r=>r.ok?r.json():null).then(d=>{data=d?.schema===1?d:{fighters:{}};return data})
   .catch(()=>{data={fighters:{}};return data});
  return loading;
 }
 // A profile slug (or a fighter) -> {badges, rows}, once loaded.
 const entryFor=x=>data?.fighters?.[typeof x==='string'?x:slugOf(x)]||null;

 // The place as a number with the medal in words: one credentials design.
 // Medals 1 to 3 are the medal pictures (owner, 30 Nov 2026, "Honours board": assets/img/honours/) and carry the light
 // sweep; any other place stays a flat number.
 function placeHTML(medal,place){
  const label=medal?MEDALS[medal]+' medal':(place?'Placed '+place:'Competed');
  if(MEDALS[medal])return '<span class="befn-cred-place is-medal is-'+medal+'" role="img" aria-label="'+esc(label)+'" style="--hon-mask:url('+maskURL('assets/img/honours/medal-'+medal+'.webp')+')">'+
   '<img src="assets/img/honours/medal-'+medal+'.webp" alt="" width="40" height="40" loading="lazy" decoding="async"></span>';
  return '<span class="befn-cred-place" role="img" aria-label="'+esc(label)+'">'+esc(place?String(place):'·')+'</span>';
 }
 // One result. sport: name the sport too, for a card that mixes them (Muay Thai and kickboxing, other sports).
 function rowHTML(r,{sport=false}={}){
  const belt=BELTS.includes(r.belt)?r.belt.charAt(0).toUpperCase()+r.belt.slice(1)+' belt':'';
  const detail=[r.year,sport?r.sport:'',belt,r.event,r.country].filter(Boolean).join(' · ');
  const url=safeURL(r.source?.url);
  return '<li class="befn-am-row">'+placeHTML(r.medal,r.place)+
   '<div class="befn-am-text"><b>'+esc(r.edition)+'</b><span>'+esc(detail)+'</span>'+
   (r.result?'<span class="befn-am-result">'+esc(r.result)+'</span>':'')+'</div>'+
   (url?'<a class="befn-am-source" href="'+esc(url)+'" target="_blank" rel="noopener" title="'+esc(r.source.name)+'">Source</a>':'')+'</li>';
 }
 window.BEFNAmateur={load,entryFor,rowHTML,placeHTML,slugOf};
})();
