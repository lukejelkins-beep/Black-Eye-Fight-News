/* Mobile tabs. The sections menu was removed (owner, 1 Dec 2026); see assets/phone-nav.js. */
(() => {
 'use strict';
 const $=(selector,scope=document)=>scope.querySelector(selector);
 /* Icons come from assets/nav-icons.js, shared with the Sumo tab bar (owner, 1 Dec 2026). */
 const glyph=k=>window.BEFNNavIcons?window.BEFNNavIcons.svg(k):'';
 /* News is a tab (owner, 29 Nov 2026, after the MMA panel found it hard to reach on a phone): six tabs. */
 /* The first tab is the sport's Overview (the all-sports front page was retired, owner 2 Dec 2026). */
 /* Menu B (owner, 8 Dec 2026, from the MMA area review): five tabs, Fights · Watch · Fighters · Stats · News. Overview
    is gone (the site opens on Fights), Fight film is the Watch tab, and Fight Talk sits under News. */
 /* News comes first, in every sport (owner, 1 Jan 2027); the site still opens on Fights. */
 const items=[['news','News','news'],['fights','Fights','fights'],['watch','Watch','watch'],['fighters','Fighters','fighters'],['analysis','Stats','analysis']];
 const groupOf={home:'fights',calendar:'fights',results:'fights',predictions:'fights',highlights:'watch',champions:'fighters','hall-of-fame':'fighters',leaderboards:'analysis',social:'news'};
 /* Sumo News (index.html#news/sumo) shows Sumo's five tabs, the same as on the Sumo pages (assets/sumo-site-nav.js),
    with News current (owner, 3 Dec 2026); leaving it brings the sport's six tabs back. */
 const sumoItems=[['news','News','news','index.html#news/sumo'],['overview','Overview','home','sumo.html#home'],['fights','Fights','fights','sumo.html#basho'],['fighters','Fighters','fighters','sumo.html#rikishi'],['analysis','Analysis','analysis','sumo-stories.html']];
 const sumoNews=()=>/^#news\/sumo/.test(location.hash);
 function fill(dock){
   const sumo=sumoNews(),want=sumo?'sumo':'main';
   if(dock.dataset.shown===want)return;
   dock.dataset.shown=want;dock.classList.toggle('is-sumo',sumo);
   dock.setAttribute('aria-label',sumo?'Sumo sections':'Mobile quick navigation');
   dock.textContent='';
   (sumo?sumoItems:items.map(([k,l,i])=>[k,l,i,'#'+k])).forEach(([key,label,iconKey,href])=>{
     const a=document.createElement('a');a.href=href;a.dataset.key=key;
     a.innerHTML=glyph(iconKey)+'<span>'+label+'</span>';
     dock.append(a);
   });
 }
 function active(){
   const dock=document.querySelector('.befn-mobile-tabs');if(dock)fill(dock);
   const route=location.hash.slice(1).split('/')[0]||'fights';
   const key=groupOf[route]||route;
   document.querySelectorAll('.befn-mobile-tabs a').forEach(a=>{
     if(a.dataset.key===key)a.setAttribute('aria-current','page');
     else a.removeAttribute('aria-current');
   });
 }
 function init(){
   if(document.querySelector('.befn-mobile-tabs'))return;
   const rail=$('.navrail');if(!rail)return;
   /* The phone top bar (logo, sport tabs) is built by assets/phone-nav.js, which also puts Alerts
      and Install in the footer. */
   const dock=document.createElement('nav');dock.className='befn-mobile-tabs';
   fill(dock);
   document.body.append(dock);
   active();window.addEventListener('hashchange',active);
   document.addEventListener('befn:sport-change',active);
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});
 else init();
})();
